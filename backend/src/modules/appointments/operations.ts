import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Prisma, ArrivalStatus } from '../../generated/prisma/client.js';
import { allowed, type Context } from '../roles/service.js';
import { eligible } from '../scheduling/service.js';
import type { Change, AssignmentChange } from './dto.js';
import { BookingError } from './errors.js';
type Tx = Prisma.TransactionClient;
export async function scope(tx: Tx, c: Context) {
  const memberId = await allowed(tx, c, ['ADMIN', 'RECEPTIONIST', 'DOCTOR']);
  const roles = await tx.assignment.findMany({
    where: { clinicId: c.clinicId, memberId, status: 'ACTIVE' },
    select: { role: true },
  });
  return {
    memberId,
    desk: roles.some((r) => r.role === 'ADMIN' || r.role === 'RECEPTIONIST'),
    doctor: roles.some((r) => r.role === 'DOCTOR'),
  };
}
// Call only after acquiring the shared clinic row lock in READ COMMITTED.
// Completion releases both exclusions by changing the source status at commit.
export async function guard(
  tx: Tx,
  clinicId: string,
  patientId: string,
  doctorId?: string,
) {
  const busy = doctorId !== undefined;
  const where = {
    clinicId,
    OR: busy ? [{ patientId }, { doctorId }] : [{ patientId }],
  };
  const select = { patientId: true };
  const booking = await tx.appointment.findFirst({
    where: {
      ...where,
      status: { in: busy ? ['IN_PROGRESS'] : ['CHECKED_IN', 'IN_PROGRESS'] },
    },
    select,
  });
  const conflict =
    booking ??
    (await tx.walkInArrival.findFirst({
      where: {
        ...where,
        status: {
          in: busy ? ['IN_PROGRESS'] : ['WAITING', 'ASSIGNED', 'IN_PROGRESS'],
        },
      },
      select,
    }));
  if (!busy && !booking && conflict)
    throw new BookingError('ARRIVAL_ALREADY_WAITING');
  if (conflict)
    throw new BookingError(
      conflict.patientId === patientId
        ? 'PATIENT_ALREADY_ARRIVED'
        : 'DOCTOR_BUSY',
    );
}
export const rules = {
  assign: ['WAITING', 'ASSIGNED', 'WALK_IN_ASSIGNED'],
  reassign: ['ASSIGNED', 'ASSIGNED', 'WALK_IN_REASSIGNED'],
  unassign: ['ASSIGNED', 'WAITING', 'WALK_IN_UNASSIGNED'],
  start: ['ASSIGNED', 'IN_PROGRESS', 'WALK_IN_STARTED'],
  complete: ['IN_PROGRESS', 'COMPLETED', 'WALK_IN_COMPLETED'],
  void: ['WAITING', 'VOIDED', 'WALK_IN_VOIDED'],
} as const;
export type Operation = keyof typeof rules;
export function accepts(status: ArrivalStatus, op: Operation) {
  return status === rules[op][0] || (op === 'void' && status === 'ASSIGNED');
}
export function permitted(op: Operation, desk: boolean, own: boolean) {
  return op === 'start' || op === 'complete' ? own : desk;
}
export async function operate(
  tx: Tx,
  c: Context,
  arrivalId: string,
  op: Exclude<Operation, 'void'>,
  b: Change | AssignmentChange,
  clock: () => Date,
) {
  const { clinicId, actorId } = c;
  const target = 'doctorId' in b ? b.doctorId.toLowerCase() : null;
  await tx.$queryRaw`SELECT id FROM clinics WHERE id=${clinicId}::uuid FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM clinic_roles WHERE clinic_id=${clinicId}::uuid AND role='DOCTOR' AND member_id IN (SELECT doctor_id FROM walk_in_arrivals WHERE id=${arrivalId}::uuid AND clinic_id=${clinicId}::uuid UNION SELECT ${target}::uuid) ORDER BY member_id FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM users WHERE id=${actorId}::uuid OR id IN (SELECT user_id FROM clinic_memberships WHERE clinic_id=${clinicId}::uuid AND id=${target}::uuid) ORDER BY id FOR SHARE`;
  const { desk, memberId, doctor } = await scope(tx, c);
  const a = await tx.walkInArrival.findFirst({
    where: { clinicId, id: arrivalId },
    include: { patient: { select: { status: true } } },
  });
  if (!a || (!desk && a.doctorId !== memberId)) throw new NotFoundException();
  if (!permitted(op, desk, doctor && memberId === a.doctorId))
    throw new ForbiddenException();
  const [, status, action] = rules[op];
  const key = {
    clinicId,
    arrivalId,
    actorId,
    action,
    submissionId: b.submissionId,
  };
  const saved = await tx.walkInEvent.findFirst({ where: key });
  if (saved) {
    if (saved.expected !== b.version || (target && target !== saved.doctorId))
      throw new BookingError('IDEMPOTENCY_KEY_CONFLICT');
    return { id: arrivalId };
  }
  if (a.version !== b.version)
    throw new BookingError('ARRIVAL_VERSION_CONFLICT');
  if (
    op === 'complete' &&
    (await tx.encounter.findFirst({
      where: { arrivalId, status: 'DRAFT' },
      select: { id: true },
    }))
  )
    throw new BookingError('CLINICAL_SIGNATURE_REQUIRED');
  if (!accepts(a.status, op))
    throw new BookingError('INVALID_ARRIVAL_TRANSITION');
  if ((target || op === 'start') && a.patient.status !== 'ACTIVE')
    throw new BookingError('PATIENT_INACTIVE');
  if (
    target &&
    !(await tx.membership.findFirst({
      where: { clinicId, id: target, ...eligible },
      select: { id: true },
    }))
  )
    throw new BookingError('DOCTOR_NOT_AVAILABLE');
  if (op === 'start') await guard(tx, clinicId, a.patientId, memberId);
  const doctorId = op === 'unassign' ? null : (target ?? a.doctorId);
  const changed = status !== a.status || doctorId !== a.doctorId;
  const occurredAt = clock();
  if (changed)
    await tx.walkInArrival.update({
      where: { id: arrivalId },
      data: {
        doctorId,
        status,
        version: { increment: 1 },
        startedAt: op === 'start' ? occurredAt : undefined,
        completedAt: op === 'complete' ? occurredAt : undefined,
      },
    });
  await tx.walkInEvent.create({
    data: {
      ...key,
      changed,
      context:
        op === 'start' || op === 'complete' ? 'DOCTOR' : 'STAFF_ASSISTED',
      expected: b.version,
      previous: a.status,
      status,
      oldDoctorId: a.doctorId,
      doctorId,
      occurredAt,
    },
  });
  return { id: arrivalId };
}
