import {
  AppointmentStatus,
  ArrivalStatus,
  Prisma,
} from '../../generated/prisma/client.js';
import { midnight } from '../scheduling/engine.js';

export function windows(date: string, end = date) {
  const start = midnight(date);
  const next = new Date(midnight(end) + 86400000);
  return {
    day: { gte: new Date(start), lt: next },
    tomorrow: { gte: next, lt: new Date(+next + 86400000) },
  };
}

type Counts = { status: string; _count: number }[];
function breakdown(statuses: string[], rows: Counts) {
  return Object.fromEntries(
    statuses.map((status) => [
      status,
      rows.find((row) => row.status === status)?._count ?? 0,
    ]),
  );
}
export function bookings(rows: Counts) {
  const statuses = breakdown(Object.values(AppointmentStatus), rows);
  const operational =
    statuses.PENDING +
    statuses.CONFIRMED +
    statuses.CHECKED_IN +
    statuses.IN_PROGRESS +
    statuses.COMPLETED;
  return {
    operational,
    statuses,
    scheduled: rows.reduce((sum, row) => sum + row._count, 0),
  };
}

export async function activity(
  tx: Prisma.TransactionClient,
  clinicId: string,
  date: string,
  end = date,
  doctorId?: string,
) {
  const { day, tomorrow } = windows(date, end);
  const appointments = async (start: typeof day) => {
    const rows = await tx.appointment.groupBy({
      by: ['status'],
      where: { clinicId, doctorId, start },
      _count: true,
    });
    return bookings(rows);
  };
  const arrivals = await tx.walkInArrival.groupBy({
    by: ['status'],
    where: { clinicId, doctorId, arrivedAt: day },
    _count: true,
  });
  const totals = {
    appointments: await appointments(day),
    tomorrow: await appointments(tomorrow),
    arrivals: breakdown(Object.values(ArrivalStatus), arrivals),
    ...(await visitTotals(tx, clinicId, day, doctorId)),
    signedAppointments: await tx.encounter.count({
      where: {
        clinicId,
        doctorId,
        status: 'SIGNED',
        appointmentId: { not: null },
        signedAt: day,
      },
    }),
    signedWalkIns: await tx.encounter.count({
      where: {
        clinicId,
        doctorId,
        status: 'SIGNED',
        arrivalId: { not: null },
        signedAt: day,
      },
    }),
    ...(doctorId
      ? {
          procedures: await tx.dentalProcedure.count({
            where: {
              clinicId,
              status: 'COMPLETED',
              completedAt: day,
              encounter: {
                author: { memberships: { some: { clinicId, id: doctorId } } },
              },
            },
          }),
        }
      : {}),
  };
  const empty =
    !Object.values(totals.appointments.statuses).some(Boolean) &&
    !Object.values(totals.arrivals).some(Boolean) &&
    !Object.values(totals).some((v) => typeof v === 'number' && v > 0);
  const events = await tx.appointmentEvent.groupBy({
    by: ['action'],
    where: {
      clinicId,
      occurredAt: day,
      action: { in: ['APPOINTMENT_COMPLETED', 'APPOINTMENT_CANCELLED'] },
      ...(doctorId ? { appointment: { doctorId } } : {}),
    },
    _count: true,
  });
  const completedEvents =
    events.find((r) => r.action === 'APPOINTMENT_COMPLETED')?._count ?? 0;
  const cancelledEvents =
    events.find((r) => r.action === 'APPOINTMENT_CANCELLED')?._count ?? 0;
  return {
    ...totals,
    completedEvents,
    cancelledEvents,
    arrivalCount: arrivals.reduce((n, row) => n + row._count, 0),
    empty: empty && !completedEvents && !cancelledEvents,
  };
}

type Tx = Prisma.TransactionClient;
type Range = { gte: Date; lt: Date };

// A signing, an addendum and a procedure are never independent visits.
function visits(clinic: string, doctor?: string) {
  return Prisma.sql`WITH visits AS (
 SELECT e.patient_id,e.doctor_id,e.appointment_id,coalesce(a.done,w.completed_at) AS done
 FROM encounters e
 LEFT JOIN LATERAL (SELECT min(occurred_at) done FROM appointment_events
 WHERE clinic_id=e.clinic_id AND appointment_id=e.appointment_id AND action='APPOINTMENT_COMPLETED') a ON true
 LEFT JOIN walk_in_arrivals w ON w.clinic_id=e.clinic_id AND w.id=e.arrival_id AND w.status='COMPLETED'
 WHERE e.clinic_id=${clinic}::uuid AND e.status='SIGNED' AND e.signed_at IS NOT NULL
 ${doctor ? Prisma.sql`AND e.doctor_id=${doctor}::uuid` : Prisma.empty}
 )`;
}

async function visitTotals(
  tx: Tx,
  clinic: string,
  day: Range,
  doctor?: string,
) {
  const [result] = await tx.$queryRaw<
    { completedAppointments: number; completedWalkIns: number }[]
  >`
 ${visits(clinic, doctor)}
 SELECT count(appointment_id)::int "completedAppointments",
 count(*) FILTER(WHERE appointment_id IS NULL)::int "completedWalkIns"
 FROM visits WHERE done>=${day.gte} AND done<${day.lt}`;
  if (doctor) return result;
  const [patients] = await tx.$queryRaw<
    { uniquePatients: number; returningPatients: number }[]
  >`
 ${visits(clinic)}
 SELECT count(*)::int "uniquePatients",count(*) FILTER(WHERE first_visit<last_visit)::int "returningPatients"
 FROM (SELECT patient_id,min(done) first_visit,max(done) last_visit FROM visits
 WHERE done<${day.lt} GROUP BY patient_id HAVING max(done)>=${day.gte}) p`;
  return {
    ...result,
    ...patients,
    newPatients: await tx.patient.count({
      where: { clinicId: clinic, createdAt: day },
    }),
  };
}

export type Filter = {
  clinic: string;
  day: Range;
  page: number;
  doctor?: string;
  service?: string;
  weekly: boolean;
};
export async function doctors(tx: Tx, f: Filter) {
  const { clinic, doctor, day } = f;
  const rows = await tx.$queryRaw<
    {
      name: string;
      id: string;
      visits: number;
      procedures: number;
      assigned: number;
      served: number;
    }[]
  >`
 ${visits(clinic, doctor)}, activity AS (
 SELECT doctor_id,patient_id,1 visit,0 procedure_count,0 assigned FROM visits WHERE done>=${day.gte} AND done<${day.lt}
 UNION ALL SELECT m.id,null,0,1,0 FROM dental_procedures p JOIN clinic_memberships m
 ON m.user_id=p.author_id AND m.clinic_id=p.clinic_id WHERE p.clinic_id=${clinic}::uuid
 AND p.status='COMPLETED' AND p.completed_at>=${day.gte} AND p.completed_at<${day.lt}
 UNION ALL SELECT doctor_id,null,0,0,1 FROM appointments WHERE clinic_id=${clinic}::uuid AND start>=${day.gte} AND start<${day.lt})
 SELECT m.id,coalesce(u.display_name,'Bác sĩ') name,sum(visit)::int visits,sum(procedure_count)::int procedures,
 sum(assigned)::int assigned,count(distinct patient_id)::int served
 FROM activity a JOIN clinic_memberships m ON m.id=a.doctor_id AND m.clinic_id=${clinic}::uuid
 JOIN users u ON u.id=m.user_id ${doctor ? Prisma.sql`WHERE m.id=${doctor}::uuid` : Prisma.empty}
 GROUP BY m.id,u.display_name ORDER BY name,m.id LIMIT 26 OFFSET ${(f.page - 1) * 25}`;
  return { items: rows.slice(0, 25), more: rows.length > 25 };
}

export async function trends(
  tx: Tx,
  f: Filter,
  kind: 'personal' | 'clinic' | 'doctors' | 'services',
) {
  const { clinic, doctor, service, day } = f;
  const patients = kind === 'clinic';
  const clinical = kind === 'personal' || kind === 'doctors';
  const source =
    kind === 'services'
      ? Prisma.sql`
 SELECT completed_at at_time,'procedures' metric FROM dental_procedures WHERE clinic_id=${clinic}::uuid AND status='COMPLETED'
 AND completed_at>=${day.gte} AND completed_at<${day.lt}
 ${service ? Prisma.sql`AND service_id=${service}::uuid` : Prisma.empty}`
      : Prisma.sql`
 SELECT start at_time,'scheduled' metric FROM appointments WHERE clinic_id=${clinic}::uuid
 AND start>=${day.gte} AND start<${day.lt} ${doctor ? Prisma.sql`AND doctor_id=${doctor}::uuid` : Prisma.empty}
 UNION ALL SELECT done,'visits' FROM visits WHERE done>=${day.gte} AND done<${day.lt}
 ${patients ? Prisma.sql`UNION ALL SELECT created_at,'registrations' FROM patients WHERE clinic_id=${clinic}::uuid AND created_at>=${day.gte} AND created_at<${day.lt}` : Prisma.empty}
 ${
   clinical
     ? Prisma.sql`UNION ALL SELECT p.completed_at,'procedures' FROM dental_procedures p JOIN clinic_memberships m
 ON m.user_id=p.author_id AND m.clinic_id=p.clinic_id WHERE p.clinic_id=${clinic}::uuid AND p.status='COMPLETED'
 AND p.completed_at>=${day.gte} AND p.completed_at<${day.lt} ${doctor ? Prisma.sql`AND m.id=${doctor}::uuid` : Prisma.empty}`
     : Prisma.empty
 }`;
  const rows = await tx.$queryRaw<
    { bucket: string; metric: string; count: number }[]
  >`
 ${visits(clinic, doctor)},events AS (${source})
 SELECT to_char(date_trunc(${f.weekly ? 'week' : 'day'}::text,at_time AT TIME ZONE 'Asia/Ho_Chi_Minh'),'YYYY-MM-DD') bucket,
 metric,count(*)::int count FROM events GROUP BY 1,2 ORDER BY 1,2`;
  return rows;
}
