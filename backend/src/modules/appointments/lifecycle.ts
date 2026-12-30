import type {
  Appointment,
  AppointmentStatus,
} from '../../generated/prisma/client.js';
import { localDay } from './policy.js';

export const transitions = {
  CONFIRM: ['CONFIRMED', 'PENDING'],
  REJECT: ['REJECTED', 'PENDING'],
  CANCEL: ['CANCELLED', 'PENDING', 'CONFIRMED'],
  RESCHEDULE: ['PENDING', 'PENDING', 'CONFIRMED'],
  CHECK_IN: ['CHECKED_IN', 'CONFIRMED'],
  START: ['IN_PROGRESS', 'CHECKED_IN'],
  COMPLETE: ['COMPLETED', 'IN_PROGRESS'],
  MARK_NO_SHOW: ['NO_SHOW', 'CONFIRMED'],
} satisfies Record<string, AppointmentStatus[]>;
export type Action = keyof typeof transitions;
export const actions = Object.keys(transitions) as Action[];
export const cutoffMinutes = 120;
export function violation(
  a: Pick<Appointment, 'start' | 'end' | 'status'>,
  action: Action,
  now: Date,
  personal: boolean,
) {
  const [, ...from]: AppointmentStatus[] = transitions[action];
  if (!from.includes(a.status)) return 'INVALID_APPOINTMENT_TRANSITION';
  if (personal && +a.start - +now < cutoffMinutes * 60000)
    return action === 'CANCEL'
      ? 'CANCELLATION_CUTOFF_EXCEEDED'
      : 'RESCHEDULE_CUTOFF_EXCEEDED';
  if (action === 'CONFIRM' && now >= a.end) return 'APPOINTMENT_EXPIRED';
  if (action === 'CHECK_IN' && localDay(now) !== localDay(a.start))
    return 'CHECK_IN_DATE_INVALID';
  if (action === 'MARK_NO_SHOW' && now < a.end) return 'NO_SHOW_NOT_ELIGIBLE';
  return null;
}
