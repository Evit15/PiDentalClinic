import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  ApiProperty as Api,
  ApiPropertyOptional as Optional,
} from '@nestjs/swagger';
import {
  IsOptional,
  IsIn,
  IsUUID,
  Matches,
  IsDateString,
  IsString,
  Length,
} from 'class-validator';
import { AllergyRow, validateTooth, surfaces } from './dto.js';
import { allowed, type Context } from '../roles/service.js';
import type { Tx } from '../plans/content.js';

const categories = [
  'VISIT',
  'SIGNED',
  'ADDENDUM',
  'DIAGNOSIS',
  'FINDING',
  'PROCEDURE',
  'PLAN',
  'REVISION',
  'PROPOSE',
  'ACCEPT',
  'DECLINE',
  'PROGRESS',
  'COMPLETE',
  'CANCEL',
  'WITHDRAW',
];
const procedures = ['DRAFT', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
const plans = [...procedures, 'PROPOSED', 'ACCEPTED', 'DECLINED'];
const day = /^[1-9]\d{3}-\d\d-\d\d$/;
export class HistoryQuery {
  @Optional()
  @IsOptional()
  @Matches(day)
  @IsDateString({ strict: true })
  from?: string;
  @Optional()
  @IsOptional()
  @Matches(day)
  @IsDateString({ strict: true })
  through?: string;
  @Optional({ enum: categories }) @IsOptional() @IsIn(categories) kind?: string;
  @Optional() @IsOptional() @Matches(/^[1-8][1-8]$/) tooth?: string;
  @Optional({ enum: surfaces }) @IsOptional() @IsIn(surfaces) surface?: string;
  @Optional() @IsOptional() @IsUUID() service?: string;
  @Optional()
  @IsOptional()
  @IsString()
  @Length(1, 80)
  @Matches(/^[^\x00-\x1f]+$/)
  search?: string;
  @Optional() @IsOptional() @IsIn(['SIGNED', 'DRAFT']) encounter?: string;
  @Optional() @IsOptional() @IsIn(['medical']) snapshots?: string;
  @Optional() @IsOptional() @IsIn(procedures) procedure?: string;
  @Optional() @IsOptional() @IsIn(plans) plan?: string;
  @Optional() @IsOptional() @Matches(/^([1-9]|[1-4]\d|50)$/) limit?: string;
  @Optional()
  @IsOptional()
  @Matches(
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z\|[A-Z_]+:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}:\d{1,10}$/,
  )
  cursor?: string;
}
class MedicalSnapshot {
  @Api({ type: String, nullable: true }) allergyStatus!: string | null;
  @Api() allergyConfirmed!: boolean;
  @Api({ type: [AllergyRow] }) allergies!: AllergyRow[];
  @Api({ type: String, nullable: true }) conditions!: string | null;
  @Api({ type: String, nullable: true }) history!: string | null;
  @Api({ type: String, nullable: true }) medication!: string | null;
  @Api({ type: String, nullable: true }) precautions!: string | null;
  @Api({ type: String, nullable: true }) historyNotes!: string | null;
}
class Entry {
  @Optional({ type: MedicalSnapshot }) snapshot?: MedicalSnapshot;
  @Api() key!: string;
  @Api() kind!: string;
  @Api() at!: Date;
  @Api() recorded!: Date;
  @Api() source!: string;
  @Api() entityId!: string;
  @Api({ type: [String] }) relatedPlans!: string[];
  @Api({ type: String, nullable: true }) serviceId!: string | null;
  @Api({ type: String, nullable: true }) revisionId!: string | null;
  @Api({ type: String, nullable: true }) action!: string | null;
  @Api() description!: string;
  @Api() status!: string;
  @Api() domain!: string;
  @Api() targets!: string;
  @Api({ nullable: true, type: String }) encounter!: string | null;
}
export class HistoryPage {
  @Api() patient!: string;
  @Api() doctor!: string;
  @Api() visits!: number;
  @Api() completed!: number;
  @Api() latestVisit!: string;
  @Api({ type: Date, nullable: true }) lastSigned!: Date | null;
  @Api({ type: [Entry] }) entries!: Entry[];
  @Optional() next?: string;
}
export function validateHistory(q: HistoryQuery) {
  if (q.tooth)
    validateTooth('MIXED', Number(q.tooth), q.surface ? [q.surface] : []);
  const [at, key] = q.cursor?.split('|') ?? [];
  if (
    (q.snapshots && q.kind !== 'VISIT') ||
    (q.from && q.through && q.from > q.through) ||
    (q.search && !q.search.trim()) ||
    (at &&
      (!Number.isFinite(Date.parse(at)) ||
        new Date(at).toISOString() !== at ||
        !categories.includes(key.split(':')[0])))
  )
    throw new BadRequestException();
  return { at, key };
}

// All branches start from independently scoped roots. Only fixed SQL is used.
// Date limits are inclusive clinic days. The ordering key uses millisecond precision.
export const timelineSql = `
WITH visits AS (
 SELECT id, author_id, clinic_id, created_at, signed_at, appointment_id, status
 FROM encounters WHERE clinic_id=$1::uuid AND doctor_id=$2::uuid AND author_id=$3::uuid AND patient_id=$4::uuid
), owned AS (
 SELECT id, author_id, status FROM treatment_plans WHERE clinic_id=$1::uuid AND doctor_id=$2::uuid AND author_id=$3::uuid AND patient_id=$4::uuid
), events(kind,id,n,at,recorded,source,description,status,domain,targets,encounter,service) AS (
 SELECT 'VISIT',id,0,created_at,created_at,id,case when appointment_id is null then 'WALK_IN' else 'APPOINTMENT' end,status::text,'visit','',status::text,null::uuid FROM visits
 WHERE $8::uuid IS NULL OR EXISTS (
   SELECT 1 FROM dental_procedures dp
   WHERE dp.encounter_id=visits.id AND dp.author_id=visits.author_id
     AND dp.clinic_id=visits.clinic_id AND dp.service_id=$8)

 UNION ALL
 SELECT 'SIGNED',id,0,signed_at,signed_at,id,'',status::text,'visit','',status::text,null FROM visits WHERE signed_at IS NOT NULL

 UNION ALL
 SELECT 'ADDENDUM',a.id,0,a.created_at,a.created_at,v.id,a.reason,v.status::text,'visit','',v.status::text,null
 FROM visits v JOIN addenda a ON a.encounter_id=v.id AND a.author_id=v.author_id AND a.clinic_id=v.clinic_id

 UNION ALL
 SELECT 'DIAGNOSIS',v.id,d.position,v.created_at,v.created_at,v.id,concat_ws(' ',case when d.uncertain then '?' end,d.code,d.description),v.status::text,'visit',coalesce(d.tooth::text,''),v.status::text,null
 FROM visits v JOIN diagnoses d ON d.encounter_id=v.id WHERE ($6::int IS NULL OR d.tooth=$6) AND $7::text IS NULL

 UNION ALL
 SELECT 'FINDING',v.id,f.position,v.created_at,v.created_at,v.id,f.kind,v.status::text,'visit',concat_ws(' ',f.tooth,f.surface),v.status::text,null
 FROM visits v JOIN findings f ON f.encounter_id=v.id
 WHERE ($6 IS NULL OR f.tooth=$6) AND ($7 IS NULL OR f.surface=$7)

 UNION ALL
 SELECT 'PROCEDURE',p.id,0,coalesce(p.completed_at,p.cancelled_at,p.started_at,p.created_at),p.created_at,v.id,concat_ws(' ',p.service_code_snapshot,p.service_name_snapshot),p.status::text,'procedure',coalesce(t.names,''),v.status::text,p.service_id

 FROM visits v JOIN dental_procedures p ON p.encounter_id=v.id AND p.clinic_id=v.clinic_id AND p.author_id=v.author_id
 CROSS JOIN LATERAL (SELECT string_agg(concat_ws(' ',tooth,array_to_string(surfaces,' ')),', ' order by tooth) names,bool_or(($6 IS NULL OR tooth=$6) AND ($7 IS NULL OR $7=ANY(surfaces))) hit FROM procedure_teeth WHERE procedure_id=p.id) t
 WHERE ($6 IS NULL AND $7 IS NULL OR t.hit)

 UNION ALL
 SELECT CASE e.action WHEN 'CREATE' THEN 'PLAN' WHEN 'REVISE' THEN 'REVISION' WHEN 'ACCEPT' THEN 'ACCEPT'
 WHEN 'DECLINE' THEN 'DECLINE' WHEN 'PROPOSE' THEN 'PROPOSE'
 WHEN 'COMPLETE' THEN 'COMPLETE' WHEN 'CANCEL' THEN 'CANCEL' WHEN 'WITHDRAW' THEN 'WITHDRAW' ELSE 'PROGRESS' END,p.id,e.version,CASE e.action WHEN 'PROPOSE' THEN r.proposed_at
 WHEN 'CREATE' THEN r.created_at WHEN 'REVISE' THEN r.created_at
 ELSE coalesce(d.created_at,e.created_at) END,e.created_at,p.id,concat('#',r.number,' · ',r.title),p.status,'plan',coalesce(t.names,''),null,null::uuid
 FROM owned p JOIN plan_events e ON e.plan_id=p.id AND e.actor_id=p.author_id
 JOIN plan_revisions r ON r.id=e.revision_id AND r.plan_id=p.id
 LEFT JOIN plan_decisions d ON d.revision_id=r.id AND e.action IN ('ACCEPT','DECLINE') AND d.actor_id=p.author_id
 CROSS JOIN LATERAL (SELECT string_agg(distinct concat_ws(' ',i.service_code,i.service_name,b.tooth,array_to_string(b.surfaces,' ')),', ') names
 FROM plan_phases f JOIN plan_items i ON i.phase_id=f.id LEFT JOIN plan_teeth b ON b.item_id=i.id
 WHERE f.revision_id=r.id AND (e.logical_id IS NULL OR i.logical_id=e.logical_id) AND ($6 IS NULL OR b.tooth=$6) AND ($7 IS NULL OR $7=ANY(b.surfaces)) AND ($8::uuid IS NULL OR i.service_id=$8)) t
 WHERE e.action <> 'SAVE' AND (($6 IS NULL AND $7 IS NULL AND $8 IS NULL) OR t.names IS NOT NULL)
), feed AS (SELECT concat(kind,':',id,':',n) COLLATE "C" AS key,* FROM events)
, page AS (
SELECT *
FROM feed WHERE ($5::text IS NULL OR kind=$5)
 AND ($6 IS NULL AND $7 IS NULL OR kind IN ('DIAGNOSIS','FINDING','PROCEDURE') OR domain='plan')
 AND ($8 IS NULL OR service=$8 OR domain='plan' OR kind='VISIT' AND $5='VISIT')
 AND ($9::text IS NULL OR encounter=$9)
 AND ($10::text IS NULL OR domain='procedure' AND status=$10)
 AND ($11::text IS NULL OR domain='plan' AND status=$11)
 AND ($12::text IS NULL OR strpos(lower(concat_ws(' ',description,targets)),lower($12))>0)
 AND ($13::date IS NULL OR at >= $13::date AT TIME ZONE 'Asia/Ho_Chi_Minh')
 AND ($14::date IS NULL OR at < ($14::date+1) AT TIME ZONE 'Asia/Ho_Chi_Minh')
 AND ($15::timestamptz IS NULL OR (at,key)<($15::timestamptz,$16::text))
 ORDER BY at DESC,key DESC LIMIT $17::int)
SELECT key,kind,at,recorded,source,left(description,240) description,status,domain,
       left(targets,500) targets,encounter,page.id AS "entityId",service AS "serviceId",
       pe.revision_id AS "revisionId",pe.action,
       CASE WHEN kind='PROCEDURE' THEN ARRAY(
         SELECT p.id FROM plan_allocations a
         JOIN plan_executions x ON x.id=a.logical_id
         JOIN owned p ON p.id=x.plan_id
         WHERE a.procedure_id=page.id
       ) WHEN kind='DIAGNOSIS' THEN ARRAY(
         SELECT DISTINCT p.id FROM plan_diagnoses d
         JOIN plan_items i ON i.id=d.item_id
         JOIN plan_phases f ON f.id=i.phase_id
         JOIN plan_revisions r ON r.id=f.revision_id
         JOIN owned p ON p.id=r.plan_id
         WHERE d.encounter_id=page.id AND d.position=page.n
         ORDER BY p.id LIMIT 10
       ) ELSE ARRAY[]::uuid[] END AS "relatedPlans"
FROM page LEFT JOIN plan_events pe ON page.domain='plan' AND pe.plan_id=page.id AND pe.version=page.n
ORDER BY at DESC,key DESC`;

export async function history(
  tx: Tx,
  c: Context,
  id: string,
  q: HistoryQuery,
): Promise<HistoryPage> {
  const { at, key } = validateHistory(q);
  const { clinicId, actorId: authorId } = c;
  await tx.$queryRaw`SELECT r.id FROM clinic_roles r JOIN clinic_memberships m ON m.id=r.member_id JOIN users u ON u.id=m.user_id WHERE m.clinic_id=${clinicId}::uuid AND u.id=${authorId}::uuid AND r.role='DOCTOR' FOR SHARE`;
  const doctorId = await allowed(tx, c, ['DOCTOR']);
  const anchor = await tx.encounter.findFirst({
    where: { clinicId, doctorId, authorId, id },
    select: {
      patientId: true,
      author: { select: { displayName: true } },
    },
  });
  if (!anchor) throw new NotFoundException();
  const patient = await tx.patient.findFirst({
    where: { clinicId, id: anchor.patientId },
    select: { fullName: true, patientCode: true },
  });
  if (!patient) throw new NotFoundException();
  const owner = { clinicId, doctorId, authorId, patientId: anchor.patientId };
  const latest = await tx.encounter.findFirstOrThrow({
    where: owner,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true },
  });
  const signed = await tx.encounter.findFirst({
    where: { ...owner, status: 'SIGNED' },
    orderBy: [{ signedAt: 'desc' }, { id: 'desc' }],
    select: { signedAt: true },
  });
  const limit = Number(q.limit ?? 15);
  const entries = await tx.$queryRawUnsafe<Entry[]>(
    timelineSql,
    ...[
      clinicId,
      doctorId,
      authorId,
      anchor.patientId,
      q.kind,
      q.tooth ? Number(q.tooth) : null,
      q.surface,
      q.service,
      q.encounter,
      q.procedure,
      q.plan,
      q.search?.trim(),
      q.from,
      q.through,
      at,
      key,
      limit + 1,
    ].map((x) => x ?? null),
  );
  const visible = entries.slice(0, limit);
  if (q.snapshots && visible.length) {
    const visits = await tx.encounter.findMany({
      where: { ...owner, id: { in: visible.map((row) => row.source) } },
      select: {
        id: true,
        allergyStatus: true,
        allergyConfirmed: true,
        conditions: true,
        history: true,
        medication: true,
        precautions: true,
        historyNotes: true,
        allergies: {
          orderBy: { position: 'asc' },
          select: { substance: true, reaction: true },
        },
      },
    });
    const byId = new Map(visible.map((row) => [row.source, row]));
    for (const { id, allergies, ...data } of visits) {
      const row = byId.get(id);
      if (row)
        row.snapshot = {
          ...data,
          allergies: allergies.map((a) => ({
            substance: a.substance,
            reaction: a.reaction ?? undefined,
          })),
        };
    }
  }
  const last = entries[limit - 1];
  return {
    patient: patient.fullName + ' · ' + patient.patientCode,
    doctor: anchor.author.displayName || 'Bác sĩ',
    latestVisit: latest.id,
    lastSigned: signed?.signedAt ?? null,
    visits: await tx.encounter.count({ where: owner }),
    completed: await tx.dentalProcedure.count({
      where: { clinicId, authorId, encounter: owner, status: 'COMPLETED' },
    }),
    entries: visible,
    next:
      entries.length > limit
        ? last.at.toISOString() + '|' + last.key
        : undefined,
  };
}
