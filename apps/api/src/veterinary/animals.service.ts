import { Injectable } from "@nestjs/common"
import { and, eq, isNull } from "drizzle-orm"
import type { CreateAnimalInput, UpdateAnimalInput } from "@clinic/contracts"
import { animalProfiles, clients, patients } from "@clinic/db"
import type { ClinicScopedActor } from "../common/actor.js"
import { badRequest, conflict, notFound } from "../common/errors.js"
import { isUniqueViolation } from "../common/pg-error.js"
import { DbService, type Tx } from "../db/db.service.js"
import { PatientsService } from "../patients/patients.service.js"
import { ClientsService } from "./clients.service.js"

const profileColumns = {
  species: animalProfiles.species,
  breed: animalProfiles.breed,
  color: animalProfiles.color,
  neutered: animalProfiles.neutered,
  microchipNo: animalProfiles.microchipNo,
  alerts: animalProfiles.alerts,
  deceasedAt: animalProfiles.deceasedAt,
}

const microchipTaken = (e: unknown) => {
  if (isUniqueViolation(e, "animal_profiles_clinic_id_microchip_no_key"))
    throw conflict("MICROCHIP_EXISTS")
  throw e
}

/**
 * Veterinary patients (K-045): a `patients` row (name, birth date, sex, the
 * owner's surname and phone) plus its animal profile.
 */
@Injectable()
export class AnimalsService {
  constructor(
    private readonly db: DbService,
    private readonly patients: PatientsService,
    private readonly clients: ClientsService,
  ) {}

  /** New animal with an existing owner or a new one, in one transaction. */
  create(actor: ClinicScopedActor, input: CreateAnimalInput) {
    return this.db.tx(actor, async (tx) => {
      const owner = input.clientId
        ? await this.owner(tx, input.clientId)
        : await this.clients.insertIn(tx, actor, input.client!)
      const patient = await this.patients.insert(tx, actor, {
        firstName: input.name,
        lastName: owner.lastName ?? owner.firstName,
        phone: owner.phoneE164 ?? undefined,
        birthDate: input.birthDate,
        gender: input.gender,
        notes: input.notes,
        clientId: owner.id,
      })
      await tx
        .insert(animalProfiles)
        .values({
          patientId: patient.id,
          clinicId: actor.clinicId,
          species: input.species,
          breed: input.breed || null,
          color: input.color || null,
          neutered: input.neutered,
          microchipNo: input.microchipNo || null,
          alerts: input.alerts,
        })
        .catch(microchipTaken)
      return patient
    })
  }

  /** Profile and owner; both null for a patient registered without them (import, assistant). */
  get(actor: ClinicScopedActor, patientId: string) {
    return this.db.tx(actor, async (tx) => {
      const [row] = await tx
        .select({
          clientId: patients.clientId,
          profile: profileColumns,
          owner: {
            id: clients.id,
            fileNo: clients.fileNo,
            kind: clients.kind,
            firstName: clients.firstName,
            lastName: clients.lastName,
            phoneE164: clients.phoneE164,
          },
        })
        .from(patients)
        .leftJoin(animalProfiles, eq(animalProfiles.patientId, patients.id))
        .leftJoin(
          clients,
          and(
            eq(clients.clinicId, patients.clinicId),
            eq(clients.id, patients.clientId),
            isNull(clients.deletedAt),
          ),
        )
        .where(and(eq(patients.id, patientId), isNull(patients.deletedAt)))
      if (!row) throw notFound()
      return { profile: row.profile, owner: row.owner }
    })
  }

  /**
   * Patient fields go through PatientsService (optimistic lock, audit), the
   * rest to the profile, created here when the patient had none.
   */
  update(actor: ClinicScopedActor, patientId: string, input: UpdateAnimalInput) {
    return this.db.tx(actor, async (tx) => {
      const { name, version, clientId, birthDate, gender, notes, deceased, ...profile } = input
      // Moving to another owner takes their surname and phone too.
      const owner = clientId ? await this.owner(tx, clientId) : null
      const patient = await this.patients.updateIn(tx, actor, patientId, {
        version,
        firstName: name,
        birthDate,
        gender,
        notes,
        ...(owner
          ? {
              clientId: owner.id,
              lastName: owner.lastName ?? owner.firstName,
              phone: owner.phoneE164,
            }
          : {}),
      })
      const values = {
        ...profile,
        breed: profile.breed === undefined ? undefined : profile.breed || null,
        color: profile.color === undefined ? undefined : profile.color || null,
        microchipNo: profile.microchipNo === undefined ? undefined : profile.microchipNo || null,
        deceasedAt: deceased === undefined ? undefined : deceased ? new Date() : null,
      }
      if (Object.values(values).every((v) => v === undefined)) return patient
      const [updated] = await tx
        .update(animalProfiles)
        .set(values)
        .where(eq(animalProfiles.patientId, patientId))
        .returning({ patientId: animalProfiles.patientId })
        .catch(microchipTaken)
      if (!updated) {
        if (!profile.species) throw badRequest("SPECIES_REQUIRED")
        await tx
          .insert(animalProfiles)
          .values({ ...values, species: profile.species, patientId, clinicId: actor.clinicId })
          .catch(microchipTaken)
      }
      return patient
    })
  }

  private async owner(tx: Tx, clientId: string) {
    try {
      return await this.clients.row(tx, clientId)
    } catch {
      throw badRequest("INVALID_CLIENT")
    }
  }
}
