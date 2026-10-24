import { Injectable } from "@nestjs/common"
import { and, arrayContains, desc, eq, getTableColumns, isNull, sql } from "drizzle-orm"
import {
  INLINE_MIME_TYPES,
  MAX_THUMB_BYTES,
  type CreatePatientFileInput,
  type FileUrl,
  type ListPatientFilesInput,
  type PatientFile,
  type PatientFileUpload,
  type UpdatePatientFileInput,
} from "@clinic/contracts"
import { patientFiles, patients, users } from "@clinic/db"
import type { ClinicScopedActor } from "../common/actor.js"
import { badRequest, notFound } from "../common/errors.js"
import { AuditService } from "../audit/audit.service.js"
import { DbService, type Tx } from "../db/db.service.js"
import { today } from "../finance/finance.service.js"
import { StorageService } from "./storage.service.js"

type Row = typeof patientFiles.$inferSelect & { uploadedByName: string | null }

/** Calendar day in Istanbul for a timestamp (taken_at is stored at local noon). */
const localDay = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(d)
const noon = (day: string) => new Date(`${day}T12:00:00+03:00`)

/**
 * Patient files (K-035): X-rays, intraoral photos, scans, signed consent
 * forms. The row is created first ("pending") with a fresh storage key; the
 * browser uploads straight to storage with the signed URL and then confirms,
 * which checks the object really is there and not larger than declared.
 * File names and notes are patient data: they never go into audit meta.
 */
@Injectable()
export class FilesService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  list(actor: ClinicScopedActor, patientId: string, query: ListPatientFilesInput) {
    return this.db.tx(actor, async (tx) => {
      await this.assertPatient(tx, patientId)
      const rows = await this.rows(
        tx,
        and(
          eq(patientFiles.patientId, patientId),
          eq(patientFiles.status, "ready"),
          isNull(patientFiles.deletedAt),
          query.kind ? eq(patientFiles.kind, query.kind) : undefined,
          query.tooth ? arrayContains(patientFiles.teeth, [query.tooth]) : undefined,
        ),
      )
      return Promise.all(rows.map((r) => this.toFile(r)))
    })
  }

  create(
    actor: ClinicScopedActor,
    patientId: string,
    input: CreatePatientFileInput,
  ): Promise<PatientFileUpload> {
    // A preview is only made for images the browser can draw.
    if (input.thumbnail && !INLINE_MIME_TYPES.has(input.mimeType)) {
      throw badRequest("THUMBNAIL_NOT_IMAGE")
    }
    return this.db.tx(actor, async (tx) => {
      await this.assertPatient(tx, patientId)
      const [{ id }] = (await tx.execute(sql`select uuidv7() as id`)).rows as [{ id: string }]
      const base = `clinics/${actor.clinicId}/patients/${patientId}/${id}`
      await tx.insert(patientFiles).values({
        id,
        clinicId: actor.clinicId,
        patientId,
        kind: input.kind,
        title: input.title || null,
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        teeth: input.teeth,
        takenAt: noon(input.takenOn ?? today()),
        notes: input.notes || null,
        s3Key: base,
        thumbKey: input.thumbnail ? `${base}-thumb` : null,
        uploadedBy: actor.userId,
      })
      const row = (await this.rows(tx, eq(patientFiles.id, id)))[0]!
      return {
        file: await this.toFile(row, false),
        upload: await this.storage.signUpload(base, input.mimeType, input.sizeBytes),
        thumbUpload: input.thumbnail
          ? await this.storage.signUpload(`${base}-thumb`, "image/jpeg", MAX_THUMB_BYTES)
          : null,
      }
    })
  }

  /** The browser finished the upload: check the object, then show the file. */
  complete(actor: ClinicScopedActor, id: string): Promise<PatientFile> {
    return this.db.tx(actor, async (tx) => {
      const row = await this.get(tx, id)
      if (row.status === "ready") return this.toFile(row)
      const object = await this.storage.head(row.s3Key)
      if (!object) throw badRequest("UPLOAD_MISSING")
      // Exactly the declared size: a cut-off upload must not pass as a file.
      if (object.size !== row.sizeBytes) {
        await this.storage.remove(row.s3Key)
        throw badRequest("UPLOAD_SIZE_MISMATCH")
      }
      // A missing preview is not an error: the list shows an icon instead.
      const thumb = row.thumbKey ? await this.storage.head(row.thumbKey) : null
      await tx
        .update(patientFiles)
        .set({
          status: "ready",
          sizeBytes: object.size,
          thumbKey: thumb && thumb.size <= MAX_THUMB_BYTES ? row.thumbKey : null,
        })
        .where(eq(patientFiles.id, id))
      await this.audit.record(tx, actor, {
        action: "patient_file.create",
        entityType: "patient_file",
        entityId: id,
        patientId: row.patientId,
        meta: { kind: row.kind, sizeBytes: object.size, mimeType: row.mimeType },
      })
      return this.toFile((await this.rows(tx, eq(patientFiles.id, id)))[0]!)
    })
  }

  update(actor: ClinicScopedActor, id: string, input: UpdatePatientFileInput) {
    return this.db.tx(actor, async (tx) => {
      const row = await this.get(tx, id)
      const { takenOn, ...rest } = input
      await tx
        .update(patientFiles)
        .set({
          ...rest,
          ...(takenOn !== undefined ? { takenAt: takenOn ? noon(takenOn) : null } : {}),
        })
        .where(eq(patientFiles.id, id))
      await this.audit.record(tx, actor, {
        action: "patient_file.update",
        entityType: "patient_file",
        entityId: id,
        patientId: row.patientId,
        meta: { fields: Object.keys(input) },
      })
      return this.toFile((await this.rows(tx, eq(patientFiles.id, id)))[0]!)
    })
  }

  /** Hidden from the clinic; the object stays for the retention period (KVKK.md). */
  remove(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const row = await this.get(tx, id)
      if (row.status === "pending") {
        // Never shown: nothing to keep.
        await tx.delete(patientFiles).where(eq(patientFiles.id, id))
        await this.storage.remove(row.s3Key).catch(() => undefined)
        return
      }
      await tx.update(patientFiles).set({ deletedAt: new Date() }).where(eq(patientFiles.id, id))
      await this.audit.record(tx, actor, {
        action: "patient_file.delete",
        entityType: "patient_file",
        entityId: id,
        patientId: row.patientId,
        meta: { kind: row.kind },
      })
    })
  }

  /** A short-lived link to the file itself; opening it is recorded (patient data view). */
  url(actor: ClinicScopedActor, id: string, download: boolean): Promise<FileUrl> {
    return this.db.tx(actor, async (tx) => {
      const row = await this.get(tx, id)
      if (row.status !== "ready") throw notFound()
      await this.audit.record(tx, actor, {
        action: download ? "patient_file.download" : "patient_file.view",
        entityType: "patient_file",
        entityId: id,
        patientId: row.patientId,
      })
      const inline = !download && INLINE_MIME_TYPES.has(row.mimeType)
      return this.storage.signView(
        row.s3Key,
        { name: row.fileName, type: row.mimeType, download: !inline },
        15 * 60,
      )
    })
  }

  /**
   * The bytes of an uploaded file of this patient, for a server-side reader
   * (lab document → AI, K-052). Null when it is not there; larger than
   * `limit.bytes` throws `limit.code`. The caller records what it does with it.
   */
  content(
    actor: ClinicScopedActor,
    id: string,
    patientId: string,
    limit: { bytes: number; code: string },
  ) {
    return this.db.tx(actor, async (tx) => {
      const row = await this.get(tx, id).catch(() => null)
      if (row?.patientId !== patientId || row.status !== "ready") return null
      if (row.sizeBytes > limit.bytes) throw badRequest(limit.code)
      return { mimeType: row.mimeType, data: await this.storage.bytes(row.s3Key) }
    })
  }

  // --- helpers ----------------------------------------------------------------

  private async assertPatient(tx: Tx, patientId: string) {
    const [p] = await tx
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.id, patientId), isNull(patients.deletedAt)))
    if (!p) throw notFound()
  }

  private async get(tx: Tx, id: string): Promise<Row> {
    const [row] = await this.rows(tx, and(eq(patientFiles.id, id), isNull(patientFiles.deletedAt)))
    if (!row) throw notFound()
    return row
  }

  private rows(tx: Tx, where: ReturnType<typeof and>) {
    return tx
      .select({ ...getTableColumns(patientFiles), uploadedByName: users.fullName })
      .from(patientFiles)
      .leftJoin(users, eq(users.id, patientFiles.uploadedBy))
      .where(where)
      .orderBy(desc(patientFiles.takenAt), desc(patientFiles.createdAt))
  }

  private async toFile(r: Row, withThumb = true): Promise<PatientFile> {
    return {
      id: r.id,
      patientId: r.patientId,
      kind: r.kind,
      title: r.title || r.fileName,
      fileName: r.fileName,
      mimeType: r.mimeType,
      sizeBytes: r.sizeBytes,
      teeth: r.teeth,
      takenOn: r.takenAt ? localDay(r.takenAt) : null,
      notes: r.notes,
      status: r.status,
      thumbUrl:
        withThumb && r.thumbKey && r.status === "ready"
          ? (
              await this.storage.signView(r.thumbKey, {
                name: "onizleme.jpg",
                type: "image/jpeg",
                download: false,
              })
            ).url
          : null,
      uploadedByName: r.uploadedByName,
      createdAt: r.createdAt.toISOString(),
    }
  }
}
