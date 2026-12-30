import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Prisma, ProcedureStatus } from '../../generated/prisma/client.js';
import { ProcedureChange, validateTooth } from './dto.js';

type Tx = Prisma.TransactionClient;
export const procedureQuery = {
  orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  include: {
    teeth: {
      orderBy: { tooth: 'asc' },
      select: { tooth: true, surfaces: true },
    },
    diagnoses: { orderBy: { position: 'asc' }, select: { position: true } },
    events: {
      orderBy: [{ version: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      select: {
        action: true,
        changes: true,
        createdAt: true,
        status: true,
        version: true,
        serviceCode: true,
        serviceName: true,
        additionId: true,
      },
    },
  },
} satisfies Prisma.Encounter$proceduresArgs;
type Procedure = Prisma.DentalProcedureGetPayload<{
  include: typeof procedureQuery.include;
}>;
type Parent = {
  id: string;
  authorId: string;
  clinicId: string;
  status: string;
  version: number;
  dentition: string;
  procedures: Procedure[];
  diagnoses: { position: number }[];
};
export function procedureView(p: Procedure) {
  const { clinicId, encounterId, diagnoses, ...data } = p;
  void clinicId;
  return {
    ...data,
    diagnosisIds: diagnoses.map((d) => encounterId + ':' + d.position),
  };
}
export function event(
  p: Pick<
    Procedure,
    'id' | 'encounterId' | 'version' | 'status' | 'serviceName' | 'serviceCode'
  >,
  action: string,
  changes: string[],
) {
  return {
    procedureId: p.id,
    encounterId: p.encounterId,
    version: p.version,
    status: p.status,
    serviceName: p.serviceName,
    serviceCode: p.serviceCode,
    action,
    changes,
  };
}
export function transition(
  action: string,
  old?: ProcedureStatus,
): ProcedureStatus {
  if (!old && action === 'CREATE') return 'DRAFT';
  if (!old && action === 'RECORD') return 'COMPLETED';
  if (old && old !== 'CANCELLED' && action === 'EDIT') return old;
  if (old === 'DRAFT' && action === 'START') return 'IN_PROGRESS';
  if (old === 'DRAFT' || old === 'IN_PROGRESS') {
    if (action === 'COMPLETE') return 'COMPLETED';
    if (action === 'CANCEL') return 'CANCELLED';
  }
  throw new ConflictException();
}

export async function mutate(tx: Tx, parent: Parent, b: ProcedureChange) {
  const { action, submissionId } = b;
  const { id: encounterId, clinicId, authorId } = parent;
  const fingerprint = createHash('sha256')
    .update(JSON.stringify(b))
    .digest('hex');
  const receipt = await tx.procedureEvent.findUnique({
    where: { encounterId_submissionId: { encounterId, submissionId } },
  });
  if (receipt) {
    if (receipt.fingerprint !== fingerprint) throw new ConflictException();
    return 'READ';
  }
  if (parent.status !== 'DRAFT' || parent.version !== b.encounterVersion)
    throw new ConflictException();
  const creating = ['CREATE', 'RECORD'].includes(action);
  const p = parent.procedures.find((row) => row.id === b.procedureId);
  if (!creating && !p) throw new NotFoundException();
  if (
    (creating && (b.procedureId || b.version)) ||
    (!creating && p?.version !== b.version)
  )
    throw new ConflictException();
  const status = transition(action, p?.status);
  const writing = creating || action === 'EDIT';
  if (
    (writing && (!b.serviceId || !b.teeth || !b.diagnosisIds)) ||
    (!writing &&
      [
        b.serviceId,
        b.teeth,
        b.diagnosisIds,
        b.clinicalNotes,
        b.outcomeNotes,
      ].some((v) => v != null)) ||
    (action === 'CANCEL'
      ? !b.cancellationReason
      : !!(b.cancellationReason || b.explanation)) ||
    (b.startedAt && (status === 'DRAFT' || status === 'CANCELLED')) ||
    (b.completedAt && status !== 'COMPLETED')
  )
    throw new BadRequestException();
  const now = new Date();
  const completedAt = b.completedAt
    ? new Date(b.completedAt)
    : (p?.completedAt ?? (status === 'COMPLETED' ? now : null));
  const startedAt = b.startedAt
    ? new Date(b.startedAt)
    : (p?.startedAt ?? completedAt ?? (status === 'IN_PROGRESS' ? now : null));
  for (const t of [startedAt, completedAt])
    if (t && (!Number.isFinite(+t) || t > now || t.getUTCFullYear() < 1))
      throw new BadRequestException();
  if (startedAt && completedAt && startedAt > completedAt)
    throw new BadRequestException();

  const snapshot = async () => {
    if (p && (!b.serviceId || p.serviceId === b.serviceId))
      return {
        serviceId: p.serviceId,
        serviceCode: p.serviceCode,
        serviceName: p.serviceName,
      };
    if (p && p.status !== 'DRAFT') throw new ConflictException();
    const s = await tx.service.findFirst({
      where: {
        id: b.serviceId,
        clinicId,
        status: 'ACTIVE',
        category: { status: 'ACTIVE' },
      },
      select: { id: true, serviceCode: true, name: true },
    });
    if (!s) throw new BadRequestException();
    return { serviceId: s.id, serviceCode: s.serviceCode, serviceName: s.name };
  };
  const service = await snapshot();
  const teeth = b.teeth ?? [];
  if (
    writing &&
    p &&
    (await tx.planAllocation.findUnique({ where: { procedureId: p.id } }))
  ) {
    const canonical = (rows: { tooth: number; surfaces: string[] }[]) =>
      rows
        .map((t) => [t.tooth, ...[...t.surfaces].sort()].join(':'))
        .sort()
        .join(',');
    if (canonical(teeth) !== canonical(p.teeth)) throw new ConflictException();
  }
  if (new Set(teeth.map((t) => t.tooth)).size !== teeth.length)
    throw new BadRequestException();
  for (const t of teeth) validateTooth(parent.dentition, t.tooth, t.surfaces);
  const links = (b.diagnosisIds ?? []).map((id) => {
    const d = parent.diagnoses.find(
      (d) => id === encounterId + ':' + d.position,
    );
    if (!d) throw new BadRequestException();
    return { encounterId, position: d.position };
  });
  const data = {
    ...service,
    status,
    startedAt,
    completedAt,
    ...(writing
      ? {
          clinicalNotes: b.clinicalNotes ?? null,
          outcomeNotes: b.outcomeNotes ?? null,
        }
      : {}),
    ...(action === 'CANCEL'
      ? {
          cancelledAt: now,
          cancellationReason: b.cancellationReason,
          explanation: b.explanation,
        }
      : {}),
  };
  const saved = p
    ? await tx.dentalProcedure.update({
        where: { id: p.id, encounterId, version: p.version },
        data: { ...data, version: { increment: 1 } },
      })
    : await tx.dentalProcedure.create({
        data: { ...data, clinicId, encounterId, authorId },
      });
  const procedureId = saved.id;
  const changes = Object.keys(data).filter(
    (key) =>
      !p ||
      JSON.stringify(p[key as keyof Procedure]) !==
        JSON.stringify(data[key as keyof typeof data]),
  );
  if (writing) {
    if (!p || JSON.stringify(p.teeth) !== JSON.stringify(teeth))
      changes.push('teeth');
    if (
      !p ||
      JSON.stringify(p.diagnoses.map((d) => d.position)) !==
        JSON.stringify(links.map((d) => d.position))
    )
      changes.push('diagnoses');
    await tx.procedureTooth.deleteMany({ where: { procedureId } });
    await tx.procedureDiagnosis.deleteMany({
      where: { encounterId, procedureId },
    });
    if (teeth.length)
      await tx.procedureTooth.createMany({
        data: teeth.map((t) => ({ ...t, procedureId })),
      });
    if (links.length)
      await tx.procedureDiagnosis.createMany({
        data: links.map((d) => ({ ...d, procedureId })),
      });
  }
  await tx.procedureEvent.create({
    data: { ...event(saved, action, changes), submissionId, fingerprint },
  });
  await tx.encounter.update({
    where: {
      id: encounterId,
      clinicId,
      authorId,
      version: b.encounterVersion,
      status: 'DRAFT',
    },
    data: { version: { increment: 1 } },
  });
  return 'PROCEDURE_' + action;
}
