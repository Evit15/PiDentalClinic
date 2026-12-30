import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Database } from '../../database/database.js';
import { allowed, type Context } from '../roles/service.js';
import { ChangePlan, CreatePlan } from './dto.js';
import {
  clone,
  details,
  items,
  preserve,
  save,
  view,
  type Plan,
  type Owner,
  type Tx,
} from './content.js';
import {
  compatible,
  progress,
  requireState,
  transition,
  units,
} from './rules.js';
import type { Prisma } from '../../generated/prisma/client.js';

@Injectable()
export class PlanService {
  constructor(private db: Database) {}
  run(
    c: Context,
    consultationId: string,
    id?: string,
    b?: ChangePlan | CreatePlan,
    page = 0,
  ) {
    const { clinicId, actorId: authorId } = c;
    if (!this.db.client) throw new ServiceUnavailableException();
    return this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM clinics WHERE id=${clinicId}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT r.id FROM clinic_roles r JOIN clinic_memberships m ON m.id=r.member_id JOIN users u ON u.id=m.user_id WHERE m.clinic_id=${clinicId}::uuid AND u.id=${authorId}::uuid AND r.role='DOCTOR' FOR SHARE`;
        const doctorId = await allowed(tx, c, ['DOCTOR']);
        const anchor = await tx.encounter.findFirst({
          where: { id: consultationId, clinicId, doctorId, authorId },
          select: {
            patientId: true,
            appointment: { select: { status: true } },
            arrival: { select: { status: true } },
          },
        });
        if (!anchor) throw new NotFoundException();
        const owner = {
          clinicId,
          doctorId,
          authorId,
          patientId: anchor.patientId,
        };
        const ongoing =
          (anchor.appointment ?? anchor.arrival)?.status === 'IN_PROGRESS';
        if (b instanceof CreatePlan) {
          requireState(ongoing);
          if (
            b.originId &&
            !(await tx.encounter.findFirst({
              where: { ...owner, id: b.originId },
            }))
          )
            throw new BadRequestException();
          requireState(
            !(await tx.treatmentPlan.findFirst({
              where: { authorId, requestId: b.requestId },
            })),
          );
          const plan = await tx.treatmentPlan.create({
            data: {
              ...owner,
              consultationId,
              originId: b.originId,
              requestId: b.requestId,
            },
          });
          id = plan.id;
          const r = await tx.planRevision.create({
            data: {
              planId: id,
              number: 1,
              title: b.title,
              rationale: b.rationale,
            },
          });
          const order = await save(tx, owner, id, r.id, b);
          await tx.planEvent.create({
            data: {
              planId: id,
              revisionId: r.id,
              actorId: authorId,
              version: 1,
              action: 'CREATE',
              changes: { consultationId, order },
            },
          });
        }
        if (!id) {
          const plans = await tx.treatmentPlan.findMany({
            where: owner,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 11,
            skip: page * 10,
            include: {
              consultation: details.consultation,
              revisions: {
                orderBy: { number: 'desc' },
                where: { status: { notIn: ['SUPERSEDED'] } },
                select: {
                  status: true,
                  title: true,
                  number: true,
                  phases: {
                    select: {
                      items: {
                        select: {
                          quantity: true,
                          execution: {
                            select: {
                              status: true,
                              links: { select: { units: true } },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          });
          return {
            ongoing,
            more: plans.length > 10,
            plans: plans.slice(0, 10).map((p) => {
              const active = p.revisions.find((r) => r.status === 'ACCEPTED');
              const current = active ?? p.revisions[0];
              return {
                id: p.id,
                title: current.title,
                doctor: p.consultation.author.displayName,
                status: p.status,
                createdAt: p.createdAt,
                updatedAt: p.updatedAt,
                effective: active?.number,
                pending: p.revisions.find((r) =>
                  ['DRAFT', 'PROPOSED'].includes(r.status),
                )?.status,
                progress: progress(
                  active?.phases.flatMap((f) => f.items) ?? [],
                ),
              };
            }),
          };
        }
        const load = async () => {
          const plan = await tx.treatmentPlan.findFirst({
            where: { ...owner, id },
            include: details,
          });
          if (!plan) throw new NotFoundException();
          return plan;
        };
        let p = await load();
        if (b instanceof ChangePlan) {
          await change(tx, owner, p, b);
          p = await load();
        }
        return view(p);
      },
      { timeout: 30000 },
    );
  }
  async options(c: Context, consultationId: string) {
    if (!this.db.client) throw new ServiceUnavailableException();
    return this.db.client.$transaction(async (tx) => {
      const { clinicId, actorId: authorId } = c;
      await tx.$queryRaw`SELECT id FROM clinics WHERE id=${clinicId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT r.id FROM clinic_roles r JOIN clinic_memberships m ON m.id=r.member_id JOIN users u ON u.id=m.user_id WHERE m.clinic_id=${clinicId}::uuid AND u.id=${authorId}::uuid AND r.role='DOCTOR' FOR SHARE`;
      const doctorId = await allowed(tx, c, ['DOCTOR']);
      const own = { clinicId, doctorId, authorId };
      const anchor = await tx.encounter.findFirst({
        where: { ...own, id: consultationId },
      });
      if (!anchor) throw new NotFoundException();
      return {
        encounters: await tx.encounter.findMany({
          where: { ...own, patientId: anchor.patientId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            createdAt: true,
            diagnoses: {
              orderBy: { position: 'asc' },
              select: { description: true, position: true },
            },
            procedures: {
              where: { status: 'COMPLETED', allocation: null },
              orderBy: { id: 'asc' },
              select: {
                id: true,
                serviceId: true,
                serviceName: true,
                completedAt: true,
                teeth: { select: { tooth: true, surfaces: true } },
              },
            },
          },
        }),
      };
    });
  }
}

async function change(tx: Tx, owner: Owner, p: Plan, b: ChangePlan) {
  const { action, reason, logicalId, procedureId, method, note } = b;
  const planId = p.id,
    actorId = owner.authorId,
    version = p.version + 1;
  requireState(
    b.version === p.version &&
      !['DECLINED', 'CANCELLED', 'COMPLETED'].includes(p.status),
  );
  const active = p.revisions.find((r) => r.status === 'ACCEPTED');
  const latest = p.revisions[0];
  const pending = ['DRAFT', 'PROPOSED'].includes(latest.status)
    ? latest
    : undefined;
  const r = p.revisions.find((r) => r.id === b.revisionId);
  requireState(r);
  let revisionId = r.id,
    status = p.status;
  const changes: Prisma.InputJsonObject &
    Record<string, Prisma.InputJsonValue> = {};
  const decision = ['ACCEPT', 'DECLINE'].includes(action);
  const allocation = ['LINK', 'UNLINK'].includes(action);
  const execution =
    ['START', 'DEFER', 'RESUME', 'CANCEL_ITEM', 'COMPLETE_ITEM'].includes(
      action,
    ) || allocation;
  const needsReason = [
    'REVISE',
    'DECLINE',
    'DEFER',
    'CANCEL_ITEM',
    'CANCEL',
    'UNLINK',
    'WITHDRAW',
  ].includes(action);
  if (
    !!b.draft !== (action === 'SAVE') ||
    !!logicalId !== execution ||
    !!procedureId !== allocation ||
    !!method !== decision ||
    (!decision && note) ||
    (needsReason && !reason) ||
    (!needsReason && !decision && reason) ||
    (b.units != null) !== (action === 'LINK')
  )
    throw new BadRequestException();
  if (reason) changes.reason = reason;
  if (action === 'SAVE') {
    requireState(r === pending && r.status === 'DRAFT' && b.draft);
    changes.order = await save(tx, owner, planId, r.id, b.draft, r, active);
    changes.previousOrder = r.phases.map((f) =>
      f.items.map((i) => i.logicalId),
    );
    changes.changedFields = ['title', 'rationale', 'phases'].filter(
      (key) =>
        JSON.stringify(Reflect.get(clone(r), key)) !==
        JSON.stringify(Reflect.get(b.draft!, key)),
    );
  } else if (action === 'WITHDRAW') {
    requireState(active && r === pending);
    await tx.planRevision.update({
      where: { id: r.id },
      data: { status: 'CANCELLED' },
    });
  } else if (action === 'REVISE') {
    requireState(!pending || pending.status === 'PROPOSED');
    requireState(r === (active ?? pending));
    if (pending) {
      await tx.planRevision.update({
        where: { id: pending.id },
        data: { status: 'SUPERSEDED', supersededAt: new Date() },
      });
      changes.superseded = pending.id;
    }
    const next = await tx.planRevision.create({
      data: {
        planId,
        number: latest.number + 1,
        reason,
        title: r.title,
        rationale: r.rationale,
      },
    });
    revisionId = next.id;
    changes.order = await save(tx, owner, planId, next.id, clone(r), r, active);
  } else if (action === 'PROPOSE') {
    requireState(
      r === pending &&
        r.status === 'DRAFT' &&
        r.phases.length &&
        r.phases.every((f) => f.items.length),
    );
    preserve(active, clone(r));
    await tx.planRevision.update({
      where: { id: r.id },
      data: { status: 'PROPOSED', proposedAt: new Date() },
    });
    if (!active) status = 'PROPOSED';
  } else if (decision) {
    requireState(r === pending && r.status === 'PROPOSED' && method);
    const outcome = action === 'ACCEPT' ? 'ACCEPTED' : 'DECLINED';
    await tx.planDecision.create({
      data: { revisionId: r.id, actorId, outcome, method, reason, note },
    });
    if (action === 'ACCEPT') {
      preserve(active, clone(r));
      if (active) {
        await tx.planRevision.update({
          where: { id: active.id },
          data: { status: 'SUPERSEDED', supersededAt: new Date() },
        });
        changes.superseded = active.id;
      }
      changes.activated = r.id;
    }
    await tx.planRevision.update({
      where: { id: r.id },
      data: { status: outcome },
    });
    if (!active) status = outcome;
  } else if (action === 'CANCEL') {
    requireState(r === (active ?? pending));
    if (pending)
      await tx.planRevision.update({
        where: { id: pending.id },
        data: { status: 'CANCELLED' },
      });
    const cancelled = items(active)
      .filter((i) => !['COMPLETED', 'CANCELLED'].includes(i.execution.status))
      .map((i) => i.logicalId);
    await tx.planExecution.updateMany({
      where: { planId, id: { in: cancelled } },
      data: { status: 'CANCELLED', version: { increment: 1 } },
    });
    changes.cancelled = cancelled;
    status = 'CANCELLED';
  } else if (action === 'COMPLETE') {
    requireState(
      r === active &&
        !pending &&
        status === 'IN_PROGRESS' &&
        progress(items(active)).canComplete,
    );
    status = 'COMPLETED';
  } else {
    requireState(r === active && logicalId);
    const i = items(active).find((x) => x.logicalId === logicalId);
    requireState(i);
    const next = transition(i.execution.status, action);
    if (action === 'COMPLETE_ITEM') requireState(units(i) === i.quantity);
    if (action === 'LINK') {
      requireState(
        procedureId && b.units != null && units(i) + b.units <= i.quantity,
      );
      const proc = await tx.dentalProcedure.findFirst({
        where: {
          id: procedureId,
          encounter: owner,
          status: 'COMPLETED',
          allocation: null,
        },
        include: { teeth: true },
      });
      requireState(proc && compatible(i, proc));
      await tx.planAllocation.create({
        data: { procedureId, logicalId, units: b.units },
      });
      changes.procedureId = procedureId;
      changes.units = b.units;
    } else if (action === 'UNLINK') {
      const link = i.execution.links.find((l) => l.procedureId === procedureId);
      requireState(link);
      await tx.planAllocation.delete({
        where: { procedureId: link.procedureId },
      });
      changes.procedureId = link.procedureId;
      changes.units = link.units;
    }
    await tx.planExecution.update({
      where: { id: logicalId },
      data: { status: next, version: { increment: 1 } },
    });
    changes.status = next;
    changes.itemVersion = i.execution.version + 1;
    if (next === 'IN_PROGRESS') status = 'IN_PROGRESS';
  }
  await tx.treatmentPlan.update({
    where: { id: planId, version: p.version },
    data: { status, version },
  });
  await tx.planEvent.create({
    data: { planId, revisionId, actorId, version, action, logicalId, changes },
  });
}
