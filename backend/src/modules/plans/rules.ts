import { ConflictException } from '@nestjs/common';
export function requireState(ok: unknown): asserts ok {
  if (!ok) throw new ConflictException();
}
type Scope = {
  serviceId: string;
  teeth: { tooth: number; surfaces: string[] }[];
};
export function compatible(a: Scope, b: Scope) {
  return (
    a.serviceId === b.serviceId &&
    a.teeth.length === b.teeth.length &&
    a.teeth.every((t) =>
      b.teeth.some(
        (u) =>
          u.tooth === t.tooth &&
          t.surfaces.length === u.surfaces.length &&
          t.surfaces.every((s) => u.surfaces.includes(s)),
      ),
    )
  );
}
type Work = {
  quantity: number;
  execution: { status: string; links: { units: number }[] };
};
export function units(i: Work) {
  return i.execution.links.reduce((n, l) => n + l.units, 0);
}
export function progress(items: Work[]) {
  const counts = {
    PLANNED: 0,
    IN_PROGRESS: 0,
    DEFERRED: 0,
    CANCELLED: 0,
    COMPLETED: 0,
  };
  let plannedQuantity = 0,
    completedQuantity = 0;
  for (const i of items) {
    counts[i.execution.status as keyof typeof counts]++;
    plannedQuantity += i.quantity;
    completedQuantity += units(i);
  }
  const actionable = items.length - counts.CANCELLED;
  return {
    ...counts,
    total: items.length,
    actionable,
    plannedQuantity,
    completedQuantity,
    ratio: actionable ? counts.COMPLETED / actionable : null,
    canComplete: actionable > 0 && counts.COMPLETED === actionable,
  };
}
export function transition(status: string, action: string) {
  const allowed: Record<string, Record<string, string>> = {
    PLANNED: {
      START: 'IN_PROGRESS',
      DEFER: 'DEFERRED',
      CANCEL_ITEM: 'CANCELLED',
    },
    DEFERRED: { RESUME: 'IN_PROGRESS', CANCEL_ITEM: 'CANCELLED' },
    IN_PROGRESS: {
      LINK: 'IN_PROGRESS',
      UNLINK: 'IN_PROGRESS',
      DEFER: 'DEFERRED',
      COMPLETE_ITEM: 'COMPLETED',
      CANCEL_ITEM: 'CANCELLED',
    },
  };
  const next = allowed[status]?.[action];
  requireState(next);
  return next;
}
