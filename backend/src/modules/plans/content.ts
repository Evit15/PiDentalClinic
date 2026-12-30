import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { validateDraft, type Draft } from './dto.js';
import { requireState, compatible, units, progress } from './rules.js';
export type Tx = Prisma.TransactionClient;
export type Owner = {
  clinicId: string;
  doctorId: string;
  authorId: string;
  patientId: string;
};
export const details = {
  revisions: {
    orderBy: { number: 'desc' },
    include: {
      decision: true,
      phases: {
        orderBy: { position: 'asc' },
        include: {
          items: {
            orderBy: { position: 'asc' },
            include: {
              teeth: {
                orderBy: { tooth: 'asc' },
                select: { tooth: true, surfaces: true },
              },
              diagnoses: {
                orderBy: [{ encounterId: 'asc' }, { position: 'asc' }],
                select: { encounterId: true, position: true },
              },
              execution: {
                include: {
                  links: {
                    orderBy: [{ createdAt: 'asc' }, { procedureId: 'asc' }],
                    include: {
                      procedure: {
                        select: {
                          encounterId: true,
                          completedAt: true,
                          serviceName: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  consultation: { select: { author: { select: { displayName: true } } } },
  events: { orderBy: { version: 'desc' } },
} satisfies Prisma.TreatmentPlanInclude;
export type Plan = Prisma.TreatmentPlanGetPayload<{ include: typeof details }>;
export type Revision = Plan['revisions'][number];
export function items(r?: Revision) {
  return r?.phases.flatMap((f) => f.items) ?? [];
}
export function view(p: Plan) {
  const active = p.revisions.find((r) => r.status === 'ACCEPTED');
  return {
    ...p,
    effectiveRevisionId: active?.id ?? null,
    progress: progress(items(active)),
    revisions: p.revisions.map((r) => ({
      ...r,
      phases: r.phases.map((f) => ({
        ...f,
        progress: r === active ? progress(f.items) : null,
      })),
    })),
  };
}
export function preserve(active: Revision | undefined, draft: Draft) {
  const next = draft.phases.flatMap((f) => f.items);
  for (const old of items(active)) {
    const i = next.find((x) => x.logicalId === old.logicalId);
    if (old.execution.status !== 'PLANNED') {
      requireState(i && compatible(old, i) && i.quantity >= units(old));
      if (['COMPLETED', 'CANCELLED'].includes(old.execution.status))
        requireState(i.quantity === old.quantity);
    }
  }
}
export function clone(r: Revision): Draft {
  return {
    title: r.title,
    rationale: r.rationale,
    phases: r.phases.map((f) => ({
      name: f.name,
      description: f.description ?? undefined,
      instructions: f.instructions ?? undefined,
      items: f.items.map((i) => ({
        logicalId: i.logicalId,
        serviceId: i.serviceId,
        quantity: i.quantity,
        priority: i.priority,
        rationale: i.rationale,
        targetDate: i.targetDate?.toISOString().slice(0, 10),
        teeth: i.teeth,
        diagnoses: i.diagnoses,
      })),
    })),
  };
}
export async function save(
  tx: Tx,
  owner: Owner,
  planId: string,
  revisionId: string,
  d: Draft,
  source?: Revision,
  active?: Revision,
) {
  validateDraft(d);
  preserve(active, d);
  const previous = items(source);
  const used = new Set<string>();
  const ids = previous.map((i) => i.id);
  if (source?.id === revisionId) {
    await tx.planDiagnosis.deleteMany({ where: { itemId: { in: ids } } });
    await tx.planTooth.deleteMany({ where: { itemId: { in: ids } } });
    await tx.planItem.deleteMany({ where: { id: { in: ids } } });
    await tx.planPhase.deleteMany({ where: { revisionId } });
    await tx.planRevision.update({
      where: { id: revisionId },
      data: { title: d.title, rationale: d.rationale },
    });
  }
  const order: string[][] = [];
  for (const [position, f] of d.phases.entries()) {
    const phase = await tx.planPhase.create({
      data: {
        revisionId,
        position,
        name: f.name,
        description: f.description,
        instructions: f.instructions,
      },
    });
    const group: string[] = [];
    order.push(group);
    for (const [index, i] of f.items.entries()) {
      const old = previous.find((x) => x.logicalId === i.logicalId);
      if (i.logicalId && (!old || used.has(i.logicalId)))
        throw new BadRequestException();
      if (old) used.add(old.logicalId);
      const snapshot =
        old?.serviceId === i.serviceId
          ? old
          : await tx.service.findFirst({
              where: {
                id: i.serviceId,
                clinicId: owner.clinicId,
                status: 'ACTIVE',
                category: { status: 'ACTIVE' },
              },
              select: { serviceCode: true, name: true },
            });
      if (!snapshot) throw new BadRequestException();
      if (
        i.diagnoses.length &&
        (await tx.diagnosis.count({
          where: {
            encounter: owner,
            OR: i.diagnoses.map(({ encounterId, position }) => ({
              encounterId,
              position,
            })),
          },
        })) !== i.diagnoses.length
      )
        throw new BadRequestException();
      const logicalId =
        old?.logicalId ??
        (await tx.planExecution.create({ data: { planId } })).id;
      group.push(logicalId);
      await tx.planItem.create({
        data: {
          phaseId: phase.id,
          logicalId,
          position: index,
          serviceId: i.serviceId,
          serviceCode: snapshot.serviceCode,
          serviceName:
            'name' in snapshot ? snapshot.name : snapshot.serviceName,
          rationale: i.rationale,
          priority: i.priority,
          quantity: i.quantity,
          targetDate: i.targetDate ? new Date(i.targetDate) : null,
          teeth: {
            create: i.teeth.map((t) => ({
              tooth: t.tooth,
              surfaces: t.surfaces,
            })),
          },
          diagnoses: {
            create: i.diagnoses.map(({ encounterId, position }) => ({
              encounterId,
              position,
            })),
          },
        },
      });
    }
  }
  return order;
}
