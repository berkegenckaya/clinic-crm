import { Injectable } from "@nestjs/common"
import { and, asc, desc, eq, inArray, isNull, ne, sql, type SQL } from "drizzle-orm"
import {
  DEFAULT_LAB_PANELS,
  labCode,
  type LabExtraction,
  type LabPanel,
  type LabPanelInput,
  type LabParam,
  type LabResult,
  type LabResultInput,
  type LabValue,
  type UpdateLabResultInput,
} from "@clinic/contracts"
import {
  animalProfiles,
  clinicalVisits,
  clinics,
  labPanels,
  labResults,
  memberships,
  patientFiles,
  patients,
  treatmentCatalog,
  treatmentPlanItems,
  users,
} from "@clinic/db"
import type { ClinicScopedActor } from "../common/actor.js"
import { badRequest, notFound } from "../common/errors.js"
import { isForeignKeyViolation } from "../common/pg-error.js"
import { AssistantService, type LabReading } from "../assistant/assistant.service.js"
import { AuditService } from "../audit/audit.service.js"
import { ClinicalService } from "../clinical/clinical.service.js"
import { DbService, type Tx } from "../db/db.service.js"
import { FilesService } from "../files/files.service.js"
import { today } from "../finance/finance.service.js"

/** Documents the model reads: PDFs and the photo formats it accepts. */
const READABLE_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"])
const READ_LIMIT = { bytes: 10 * 1024 * 1024, code: "LAB_FILE_TOO_LARGE" }

const invalidPanel = (e: unknown) => {
  if (isForeignKeyViolation(e, "lab_panels_catalog_fk")) throw badRequest("INVALID_CATALOG_ITEM")
  throw e
}
const invalidDoctor = (e: unknown) => {
  if (isForeignKeyViolation(e, "lab_results_doctor_fk")) throw badRequest("INVALID_DOCTOR")
  throw e
}

const blank = (v: string | null | undefined) => (v === undefined ? undefined : v || null)

const finite = (n: number | null) => (n !== null && Number.isFinite(n) ? n : null)
const clip = (s: string | null, max: number) => (s ? s.trim().slice(0, max) || null : null)

/**
 * Matches what the model read to the clinic's panels: a known code takes the
 * panel's name, and its unit and range when the document printed none.
 * Unknown codes stay as read; lines without a value are dropped.
 */
export function matchReading(
  reading: LabReading,
  panels: { id: string; name: string; params: LabParam[] }[],
  day: string,
): LabExtraction {
  const panel = panels.find((p) => p.id === reading.panelId) ?? null
  const known = new Map<string, LabParam>()
  for (const p of panel ? [panel] : panels)
    for (const param of p.params)
      if (!known.has(labCode(param.code))) known.set(labCode(param.code), param)
  const seen = new Set<string>()
  const values: LabValue[] = []
  for (const v of reading.values) {
    const code = clip(v.code, 20)
    const value = finite(v.value)
    const text = clip(v.text, 60)
    if (!code || (value === null && !text) || seen.has(labCode(code))) continue
    seen.add(labCode(code))
    const param = known.get(labCode(code))
    const printed = finite(v.refLow) !== null || finite(v.refHigh) !== null
    values.push({
      code: param?.code ?? code,
      name: param?.name ?? clip(v.name, 80) ?? code,
      unit: clip(v.unit, 20) ?? param?.unit ?? null,
      refLow: printed ? finite(v.refLow) : (param?.refLow ?? null),
      refHigh: printed ? finite(v.refHigh) : (param?.refHigh ?? null),
      value,
      text: value === null ? text : null,
    })
    if (values.length === 100) break
  }
  const takenOn =
    reading.takenOn && /^\d{4}-\d{2}-\d{2}$/.test(reading.takenOn) && reading.takenOn <= day
      ? reading.takenOn
      : null
  return {
    panelId: panel?.id ?? null,
    panelName: panel?.name ?? clip(reading.panelName, 120),
    takenOn,
    lab: clip(reading.lab, 120),
    values,
  }
}

/**
 * Lab results of veterinary patients (V3b, K-052). Panels are clinic
 * templates with reference ranges; a result keeps its own copy of the values
 * and limits, so editing a panel never rewrites history. A lab's document is
 * a patient file the AI can read into the form; nothing is saved until the
 * vet checks it.
 */
@Injectable()
export class LabsService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly clinical: ClinicalService,
    private readonly files: FilesService,
    private readonly assistant: AssistantService,
  ) {}

  // --- panels -------------------------------------------------------------------

  /** The clinic's panels; the defaults are copied in on first use. */
  panels(actor: ClinicScopedActor, includeInactive = false): Promise<LabPanel[]> {
    return this.db.tx(actor, async (tx) => {
      const [any] = await tx.select({ id: labPanels.id }).from(labPanels).limit(1)
      if (!any) await this.seed(tx, actor.clinicId)
      return this.panelRows(tx, includeInactive ? undefined : eq(labPanels.isActive, true))
    })
  }

  createPanel(actor: ClinicScopedActor, input: LabPanelInput) {
    return this.db.tx(actor, async (tx) => {
      const [last] = await tx
        .select({ max: sql<number>`coalesce(max(${labPanels.sortOrder}), 0)::int` })
        .from(labPanels)
      const [p] = await tx
        .insert(labPanels)
        .values({ ...this.panelValues(input), clinicId: actor.clinicId, sortOrder: last!.max + 10 })
        .returning({ id: labPanels.id })
        .catch(invalidPanel)
      await this.audit.record(tx, actor, {
        action: "lab_panel.create",
        entityType: "lab_panel",
        entityId: p!.id,
      })
      return (await this.panelRows(tx, eq(labPanels.id, p!.id)))[0]!
    })
  }

  updatePanel(actor: ClinicScopedActor, id: string, input: LabPanelInput) {
    return this.db.tx(actor, async (tx) => {
      const [p] = await tx
        .update(labPanels)
        .set(this.panelValues(input))
        .where(eq(labPanels.id, id))
        .returning({ id: labPanels.id })
        .catch(invalidPanel)
      if (!p) throw notFound()
      await this.audit.record(tx, actor, {
        action: "lab_panel.update",
        entityType: "lab_panel",
        entityId: id,
      })
      return (await this.panelRows(tx, eq(labPanels.id, id)))[0]!
    })
  }

  /** Results keep their panel name and values (panel_id set null). */
  removePanel(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const [p] = await tx
        .delete(labPanels)
        .where(eq(labPanels.id, id))
        .returning({ id: labPanels.id })
      if (!p) throw notFound()
      await this.audit.record(tx, actor, {
        action: "lab_panel.delete",
        entityType: "lab_panel",
        entityId: id,
      })
    })
  }

  // --- results ------------------------------------------------------------------

  list(actor: ClinicScopedActor, patientId: string): Promise<LabResult[]> {
    return this.db.tx(actor, async (tx) => {
      await this.patient(tx, patientId)
      return this.resultRows(tx, eq(labResults.patientId, patientId))
    })
  }

  /** With `charge`, the panel's service is added as performed. */
  create(actor: ClinicScopedActor, patientId: string, input: LabResultInput) {
    return this.db.tx(actor, async (tx) => {
      await this.patient(tx, patientId)
      await this.checkLinks(tx, patientId, input)
      const day = today(await this.timeZone(tx, actor))
      const takenOn = input.takenOn ?? day
      if (takenOn > day) throw badRequest("INVALID_DATE")
      const doctorId = input.doctorId ?? actor.membershipId
      const catalogId =
        input.charge && input.panelId ? await this.panelCatalogId(tx, input.panelId) : null
      const fee = catalogId
        ? await this.clinical.addServiceIn(tx, actor, patientId, { catalogId, doctorId })
        : null
      const [r] = await tx
        .insert(labResults)
        .values({
          clinicId: actor.clinicId,
          patientId,
          visitId: input.visitId ?? null,
          panelId: input.panelId ?? null,
          panelName: input.panelName,
          takenOn,
          doctorId,
          lab: input.lab || null,
          values: input.values,
          fileId: input.fileId ?? null,
          notes: input.notes || null,
          planItemId: fee?.id ?? null,
          createdBy: actor.userId,
        })
        .returning({ id: labResults.id })
        .catch(invalidDoctor)
      await this.audit.record(tx, actor, {
        action: "lab_result.create",
        entityType: "lab_result",
        entityId: r!.id,
        patientId,
        meta: { values: input.values.length, charged: !!fee, file: !!input.fileId },
      })
      return (await this.resultRows(tx, eq(labResults.id, r!.id)))[0]!
    })
  }

  update(actor: ClinicScopedActor, id: string, input: UpdateLabResultInput) {
    return this.db.tx(actor, async (tx) => {
      const current = await this.result(tx, id)
      await this.checkLinks(tx, current.patientId, input)
      if (input.takenOn && input.takenOn > today(await this.timeZone(tx, actor)))
        throw badRequest("INVALID_DATE")
      await tx
        .update(labResults)
        .set({
          visitId: input.visitId,
          panelId: input.panelId,
          panelName: input.panelName,
          takenOn: input.takenOn,
          doctorId: input.doctorId,
          lab: blank(input.lab),
          values: input.values,
          fileId: input.fileId,
          notes: blank(input.notes),
        })
        .where(eq(labResults.id, id))
        .catch(invalidDoctor)
      await this.audit.record(tx, actor, {
        action: "lab_result.update",
        entityType: "lab_result",
        entityId: id,
        patientId: current.patientId,
        meta: { fields: Object.keys(input) },
      })
      return (await this.resultRows(tx, eq(labResults.id, id)))[0]!
    })
  }

  /** A result entered by mistake: its fee is cancelled; the document stays in Files. */
  remove(actor: ClinicScopedActor, id: string) {
    return this.db.tx(actor, async (tx) => {
      const r = await this.result(tx, id)
      const cancelled = r.planItemId ? await this.cancelFee(tx, actor, r.planItemId) : false
      await tx.delete(labResults).where(eq(labResults.id, id))
      await this.audit.record(tx, actor, {
        action: "lab_result.delete",
        entityType: "lab_result",
        entityId: id,
        patientId: r.patientId,
        meta: { cancelledCharge: cancelled },
      })
    })
  }

  /** Reads an uploaded lab document with the AI into values for the form (K-052). */
  async extract(
    actor: ClinicScopedActor,
    patientId: string,
    fileId: string,
  ): Promise<LabExtraction> {
    const { species, day } = await this.db.tx(actor, async (tx) => {
      await this.patient(tx, patientId)
      const [a] = await tx
        .select({ species: animalProfiles.species })
        .from(animalProfiles)
        .where(eq(animalProfiles.patientId, patientId))
      return { species: a?.species ?? null, day: today(await this.timeZone(tx, actor)) }
    })
    const file = await this.files.content(actor, fileId, patientId, READ_LIMIT)
    if (!file) throw badRequest("INVALID_FILE")
    if (!READABLE_TYPES.has(file.mimeType)) throw badRequest("LAB_FILE_UNSUPPORTED")
    const panels = (await this.panels(actor)).filter(
      (p) => !p.species.length || (species && p.species.includes(species)),
    )
    const reading = await this.assistant.readLabDocument(actor, {
      patientId,
      fileId,
      document: { data: file.data, mediaType: file.mimeType },
      panels: panels.map((p) => ({ id: p.id, name: p.name, codes: p.params.map((x) => x.code) })),
    })
    return matchReading(reading, panels, day)
  }

  // --- helpers ------------------------------------------------------------------

  private panelValues(input: LabPanelInput) {
    return {
      name: input.name,
      species: input.species,
      catalogId: input.catalogId,
      isActive: input.isActive,
      params: input.params,
    }
  }

  private async seed(tx: Tx, clinicId: string) {
    const catalog = await tx
      .select({ id: treatmentCatalog.id, name: treatmentCatalog.name })
      .from(treatmentCatalog)
      .where(
        inArray(
          treatmentCatalog.name,
          DEFAULT_LAB_PANELS.flatMap((p) => (p.catalogName ? [p.catalogName] : [])),
        ),
      )
    await tx.insert(labPanels).values(
      DEFAULT_LAB_PANELS.map(({ catalogName, ...p }, i) => ({
        ...p,
        clinicId,
        catalogId: catalog.find((c) => c.name === catalogName)?.id ?? null,
        sortOrder: (i + 1) * 10,
      })),
    )
  }

  private async panelRows(tx: Tx, where?: SQL): Promise<LabPanel[]> {
    return tx
      .select({
        id: labPanels.id,
        name: labPanels.name,
        species: labPanels.species,
        catalogId: labPanels.catalogId,
        catalogName: treatmentCatalog.name,
        price: treatmentCatalog.price,
        isActive: labPanels.isActive,
        params: labPanels.params,
      })
      .from(labPanels)
      .leftJoin(
        treatmentCatalog,
        and(
          eq(treatmentCatalog.clinicId, labPanels.clinicId),
          eq(treatmentCatalog.id, labPanels.catalogId),
        ),
      )
      .where(where)
      .orderBy(asc(labPanels.sortOrder), asc(labPanels.name))
  }

  /** Visit, panel and file must belong to this clinic (RLS) and this animal. */
  private async checkLinks(tx: Tx, patientId: string, input: UpdateLabResultInput) {
    if (input.visitId) {
      const [v] = await tx
        .select({ patientId: clinicalVisits.patientId })
        .from(clinicalVisits)
        .where(eq(clinicalVisits.id, input.visitId))
      if (v?.patientId !== patientId) throw badRequest("INVALID_VISIT")
    }
    if (input.panelId) {
      const [p] = await tx
        .select({ id: labPanels.id })
        .from(labPanels)
        .where(eq(labPanels.id, input.panelId))
      if (!p) throw badRequest("INVALID_LAB_PANEL")
    }
    if (input.fileId) {
      const [f] = await tx
        .select({ patientId: patientFiles.patientId })
        .from(patientFiles)
        .where(
          and(
            eq(patientFiles.id, input.fileId),
            eq(patientFiles.status, "ready"),
            isNull(patientFiles.deletedAt),
          ),
        )
      if (f?.patientId !== patientId) throw badRequest("INVALID_FILE")
    }
  }

  /** The panel's service when active; otherwise nothing is charged. */
  private async panelCatalogId(tx: Tx, panelId: string) {
    const [c] = await tx
      .select({ id: treatmentCatalog.id })
      .from(labPanels)
      .innerJoin(
        treatmentCatalog,
        and(
          eq(treatmentCatalog.clinicId, labPanels.clinicId),
          eq(treatmentCatalog.id, labPanels.catalogId),
          eq(treatmentCatalog.isActive, true),
        ),
      )
      .where(eq(labPanels.id, panelId))
    return c?.id ?? null
  }

  private async cancelFee(tx: Tx, actor: ClinicScopedActor, planItemId: string) {
    const [item] = await tx
      .select({ status: treatmentPlanItems.status })
      .from(treatmentPlanItems)
      .where(eq(treatmentPlanItems.id, planItemId))
    if (item?.status !== "done") return false
    await this.clinical.updateItemIn(tx, actor, planItemId, { status: "cancelled" })
    return true
  }

  private async resultRows(tx: Tx, where: SQL): Promise<LabResult[]> {
    const rows = await tx
      .select({
        id: labResults.id,
        patientId: labResults.patientId,
        visitId: labResults.visitId,
        panelId: labResults.panelId,
        panelName: labResults.panelName,
        takenOn: labResults.takenOn,
        doctorId: labResults.doctorId,
        doctorName: users.fullName,
        lab: labResults.lab,
        values: labResults.values,
        fileId: patientFiles.id,
        fileName: patientFiles.fileName,
        fileMime: patientFiles.mimeType,
        notes: labResults.notes,
        feeId: treatmentPlanItems.id,
        feeName: treatmentPlanItems.name,
        feePrice: treatmentPlanItems.price,
        feeDiscount: treatmentPlanItems.discount,
        createdAt: labResults.createdAt,
      })
      .from(labResults)
      .leftJoin(
        patientFiles,
        and(eq(patientFiles.id, labResults.fileId), isNull(patientFiles.deletedAt)),
      )
      .leftJoin(
        treatmentPlanItems,
        and(
          eq(treatmentPlanItems.id, labResults.planItemId),
          ne(treatmentPlanItems.status, "cancelled"),
        ),
      )
      .leftJoin(
        memberships,
        and(eq(memberships.clinicId, labResults.clinicId), eq(memberships.id, labResults.doctorId)),
      )
      .leftJoin(users, eq(users.id, memberships.userId))
      .where(where)
      .orderBy(desc(labResults.takenOn), desc(labResults.id))
    return rows.map(
      ({ fileId, fileName, fileMime, feeId, feeName, feePrice, feeDiscount, createdAt, ...r }) => ({
        ...r,
        file: fileId ? { id: fileId, fileName: fileName!, mimeType: fileMime! } : null,
        fee: feeId ? { id: feeId, name: feeName!, price: feePrice! - (feeDiscount ?? 0) } : null,
        createdAt: createdAt.toISOString(),
      }),
    )
  }

  private async result(tx: Tx, id: string) {
    const [r] = await tx.select().from(labResults).where(eq(labResults.id, id))
    if (!r) throw notFound()
    return r
  }

  private async patient(tx: Tx, id: string) {
    const [p] = await tx
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.id, id), isNull(patients.deletedAt)))
    if (!p) throw notFound()
  }

  private async timeZone(tx: Tx, actor: ClinicScopedActor) {
    const [c] = await tx
      .select({ tz: clinics.timezone })
      .from(clinics)
      .where(eq(clinics.id, actor.clinicId))
    return c!.tz
  }
}
