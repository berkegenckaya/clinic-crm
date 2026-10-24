import { sql } from "drizzle-orm"

/**
 * Everything that is due, as rows `(id, source, name, next_due_on, patient_id,
 * package_name)`: open next dates of shots (K-046) and the first open item per
 * type of each active package (K-050). While a package still owes a type, the
 * shot's own date stays out so the owner is reminded once. Used by the
 * "Aşılar" list and the messaging audience; RLS applies to both tables.
 */
export const openDuesSql = sql`(
  (select v.id, 'vaccination'::text as source, v.name, v.next_due_on, v.patient_id,
          null::text as package_name
   from app.vaccinations v
   where v.next_due_on is not null and v.superseded_by is null
     and not exists (select 1 from app.patient_package_items pi
       join app.patient_packages pp on pp.id = pi.package_id and pp.status = 'active'
       where pi.patient_id = v.patient_id and pi.vaccine_type_id = v.vaccine_type_id
         and pi.vaccination_id is null))
  union all
  (select distinct on (pi.package_id, pi.vaccine_type_id) pi.id, 'package', pi.name, pi.due_on,
          pi.patient_id, pp.name
   from app.patient_package_items pi
   join app.patient_packages pp on pp.id = pi.package_id and pp.status = 'active'
   where pi.vaccination_id is null
   order by pi.package_id, pi.vaccine_type_id, pi.position)
)`
