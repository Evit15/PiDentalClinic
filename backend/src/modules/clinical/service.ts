import { history, type HistoryQuery } from './history.js';
import { procedureQuery, procedureView, mutate, event } from './procedures.js';
import { ProcedureChange, validateTooth } from './dto.js';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Database } from '../../database/database.js';
import { allowed, type Context } from '../roles/service.js';
import {
  OpenVisit,
  Examination,
  Sign,
  Append,
  validateExam,
  type ClinicalView,
} from './dto.js';

const orderBy = { position: 'asc' } as const;
const include = {
  procedures: procedureQuery,
  author: { select: { displayName: true } },
  allergies: { orderBy, select: { substance: true, reaction: true } },
  findings: {
    orderBy,
    select: {
      tooth: true,
      kind: true,
      surface: true,
      grade: true,
      notes: true,
    },
  },
  diagnoses: {
    orderBy,
    select: {
      position: true,
      description: true,
      tooth: true,
      code: true,
      uncertain: true,
      notes: true,
    },
  },
  addenda: {
    orderBy: { sequence: 'asc' },
    select: {
      id: true,
      authorId: true,
      sequence: true,
      createdAt: true,
      reason: true,
      content: true,
    },
  },
} as const;
const numbered = <T>(rows: T[]) =>
  rows.map((row, position) => ({ ...row, position }));

@Injectable()
export class ClinicalService {
  constructor(private db: Database) {}
  history(c: Context, id: string, q: HistoryQuery) {
    if (!this.db.client) throw new ServiceUnavailableException();
    return this.db.client.$transaction((tx) => history(tx, c, id, q));
  }
  visit(
    c: Context,
    id?: string,
    input?: OpenVisit | Examination | Sign | Append | ProcedureChange,
  ): Promise<ClinicalView> {
    if (!this.db.client) throw new ServiceUnavailableException();
    const { clinicId, actorId: authorId } = c;
    return this.db.client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM clinics WHERE id=${clinicId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT r.id FROM clinic_roles r JOIN clinic_memberships m ON m.id=r.member_id JOIN users u ON u.id=m.user_id WHERE m.clinic_id=${clinicId}::uuid AND u.id=${authorId}::uuid AND r.role='DOCTOR' FOR SHARE`;
      const doctorId = await allowed(tx, c, ['DOCTOR']);
      const owner = { clinicId, doctorId, authorId };
      let action = 'READ',
        additionId: string | undefined;
      if (input instanceof OpenVisit) {
        const where = { id: input.sourceId, clinicId, doctorId };
        const scheduled = input.source === 'APPOINTMENT';
        const source = scheduled
          ? await tx.appointment.findFirst({ where })
          : await tx.walkInArrival.findFirst({ where });
        if (!source) throw new NotFoundException();
        const link = scheduled
          ? { appointmentId: source.id }
          : { arrivalId: source.id };
        id = (await tx.encounter.findFirst({ where: { ...owner, ...link } }))
          ?.id;
        if (!id) {
          if (source.status !== 'IN_PROGRESS') throw new ConflictException();
          const patientId = source.patientId;
          const last = await tx.encounter.findFirst({
            where: { patientId, clinicId, status: 'SIGNED' },
            orderBy: [{ signedAt: 'desc' }, { id: 'desc' }],
            select: {
              conditions: true,
              history: true,
              medication: true,
              precautions: true,
              historyNotes: true,
              allergyStatus: true,
              allergies: include.allergies,
            },
          });
          const { allergies = [], ...history } = last ?? {};
          id = (
            await tx.encounter.create({
              data: {
                ...owner,
                ...link,
                patientId,
                ...history,
                allergies: { create: numbered(allergies) },
              },
            })
          ).id;
          action = 'CREATE';
        }
      }
      if (!id) throw new NotFoundException();
      const where = { id, ...owner };
      const current = await tx.encounter.findFirst({ where, include });
      if (!current) throw new NotFoundException();
      if (input instanceof ProcedureChange) {
        action = await mutate(tx, current, input);
      } else if (input instanceof Examination) {
        if (current.status !== 'DRAFT' || input.version !== current.version)
          throw new ConflictException();
        validateExam(input);
        const { findings, diagnoses, allergies } = input;
        // A linked diagnosis keeps its encounter-local primary key across saves.
        const linked = new Set(
          current.procedures.flatMap((p) => p.diagnoses.map((d) => d.position)),
        );
        for (const link of await tx.planDiagnosis.findMany({
          where: { encounterId: id },
          select: { position: true },
        }))
          linked.add(link.position);
        for (const p of current.procedures)
          for (const t of p.teeth)
            validateTooth(input.dentition, t.tooth, t.surfaces);
        for (const pos of linked)
          if (diagnoses[pos]?.position !== pos) throw new ConflictException();
        const diagnosisRows = diagnoses.map((d, position) => ({
          position,
          description: d.description,
          uncertain: d.uncertain,
          code: d.code ?? null,
          notes: d.notes ?? null,
          tooth: d.tooth ?? null,
        }));
        await tx.encounter.update({
          where,
          data: {
            conditions: input.conditions ?? null,
            history: input.history ?? null,
            medication: input.medication ?? null,
            precautions: input.precautions ?? null,
            historyNotes: input.historyNotes ?? null,
            complaint: input.complaint ?? null,
            illness: input.illness ?? null,
            extraoral: input.extraoral ?? null,
            intraoral: input.intraoral ?? null,
            dental: input.dental ?? null,
            periodontal: input.periodontal ?? null,
            assessment: input.assessment ?? null,
            recommendations: input.recommendations ?? null,
            followUp: input.followUp ?? null,
            notes: input.notes ?? null,
            allergyStatus: input.allergyStatus ?? null,
            allergyConfirmed: input.allergyConfirmed ?? null,
            dentition: input.dentition ?? null,
            version: { increment: 1 },
            findings: { deleteMany: {}, create: numbered(findings) },
            diagnoses: {
              deleteMany: { position: { gte: diagnoses.length } },
              upsert: diagnosisRows.map(({ position, ...data }) => ({
                where: {
                  encounterId_position: { encounterId: current.id, position },
                },
                create: { position, ...data },
                update: data,
              })),
            },
            allergies: { deleteMany: {}, create: numbered(allergies) },
          },
        });
        action = 'SAVE';
      } else if (input instanceof Append) {
        if (
          current.status !== 'SIGNED' ||
          input.version !== current.version ||
          input.sequence !== current.addenda.length + 1
        )
          throw new ConflictException();
        additionId = (
          await tx.addendum.create({
            data: {
              clinicId,
              authorId,
              encounterId: id,
              sequence: input.sequence,
              reason: input.reason,
              content: input.content,
            },
          })
        ).id;
        if (input.procedureId) {
          const p = current.procedures.find((p) => p.id === input.procedureId);
          if (!p) throw new NotFoundException();
          await tx.procedureEvent.create({
            data: { ...event(p, 'APPEND', ['addendum']), additionId },
          });
        }
        action = 'APPEND';
      } else if (input instanceof Sign) {
        if (current.status === 'SIGNED') {
          if (input.version !== current.version - 1)
            throw new ConflictException();
        } else {
          if (
            current.procedures.some(
              (p) => p.status === 'DRAFT' || p.status === 'IN_PROGRESS',
            )
          )
            throw new ConflictException();
          if (input.version !== current.version) throw new ConflictException();
          if (
            !current.complaint ||
            !current.assessment ||
            !current.diagnoses.length ||
            !current.allergyConfirmed ||
            !current.allergyStatus ||
            (current.allergyStatus === 'KNOWN' && !current.allergies.length)
          )
            throw new BadRequestException();
          await tx.encounter.update({
            where,
            data: {
              status: 'SIGNED',
              signedAt: new Date(),
              version: { increment: 1 },
            },
          });
          action = 'SIGN';
        }
      }
      const record =
        action === 'READ'
          ? current
          : await tx.encounter.findFirstOrThrow({ where, include });
      await tx.clinicalEvent.create({
        data: {
          clinicId,
          authorId,
          encounterId: id,
          version: record.version,
          action,
          additionId,
        },
      });
      return {
        procedures: record.procedures.map(procedureView),
        performingDoctor: record.author.displayName || 'Bác sĩ',
        id: record.id,
        authorId: record.authorId,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        signedAt: record.signedAt,
        version: record.version,
        status: record.status,
        dentition: record.dentition,
        allergyConfirmed: record.allergyConfirmed,
        addenda: record.addenda,
        conditions: record.conditions ?? undefined,
        history: record.history ?? undefined,
        medication: record.medication ?? undefined,
        precautions: record.precautions ?? undefined,
        historyNotes: record.historyNotes ?? undefined,
        complaint: record.complaint ?? undefined,
        illness: record.illness ?? undefined,
        extraoral: record.extraoral ?? undefined,
        intraoral: record.intraoral ?? undefined,
        dental: record.dental ?? undefined,
        periodontal: record.periodontal ?? undefined,
        assessment: record.assessment ?? undefined,
        recommendations: record.recommendations ?? undefined,
        followUp: record.followUp ?? undefined,
        notes: record.notes ?? undefined,
        allergyStatus: record.allergyStatus ?? undefined,
        allergies: record.allergies.map((a) => ({
          ...a,
          reaction: a.reaction ?? undefined,
        })),
        findings: record.findings.map((f) => ({
          ...f,
          grade: f.grade ?? undefined,
          surface: f.surface ?? undefined,
          notes: f.notes ?? undefined,
        })),
        diagnoses: record.diagnoses.map((d) => ({
          ...d,
          tooth: d.tooth ?? undefined,
          code: d.code ?? undefined,
          notes: d.notes ?? undefined,
        })),
      };
    });
  }
}
