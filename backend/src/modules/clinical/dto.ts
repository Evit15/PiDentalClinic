import { BadRequestException, applyDecorators } from '@nestjs/common';
import { ApiProperty as Api } from '@nestjs/swagger';
import { Type, Transform } from 'class-transformer';
import {
  IsObject,
  ArrayMaxSize,
  Equals,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Min,
  ValidateNested,
} from 'class-validator';

function note(required = false, max = 1500) {
  return applyDecorators(
    Api({ type: String, required, maxLength: max }),
    Transform(({ value }) =>
      typeof value === 'string' ? value.trim() || null : value,
    ),
    ...(required ? [] : [IsOptional()]),
    IsString(),
    Length(1, max),
  );
}
function rows(
  cls: typeof AllergyRow | typeof FindingRow | typeof DiagnosisRow,
  n: number,
) {
  return applyDecorators(
    Api({ type: [cls], maxItems: n }),
    IsArray(),
    IsObject({ each: true }),
    ArrayMaxSize(n),
    ValidateNested({ each: true }),
    Type(() => cls),
  );
}
export class OpenVisit {
  @Api() @IsUUID() sourceId!: string;
  @Api({ enum: ['APPOINTMENT', 'WALK_IN'] })
  @IsIn(['APPOINTMENT', 'WALK_IN'])
  source!: string;
}
export class Sign {
  @Api() @IsInt() @Min(1) version!: number;
  @Api() @Equals(true) confirm!: boolean;
}
export class Append extends Sign {
  @Api() @IsInt() @Min(1) sequence!: number;
  @note(true, 300) reason!: string;
  @note(true) content!: string;
}
export class AllergyRow {
  @note(true, 120) substance!: string;
  @note(false, 300) reaction?: string;
}
const kinds = [
  'NOT_ASSESSED',
  'SOUND',
  'CARIES',
  'MISSING',
  'RESTORATION_PRESENT',
  'CROWN_PRESENT',
  'ROOT_CANAL_TREATED',
  'IMPLANT_PRESENT',
  'FRACTURE',
  'MOBILITY',
  'IMPACTED',
  'OTHER',
];
const surfaces = [
  'MESIAL',
  'DISTAL',
  'OCCLUSAL',
  'INCISAL',
  'BUCCAL',
  'LINGUAL',
];
export class FindingRow {
  @Api() @IsInt() tooth!: number;
  @Api({ enum: kinds }) @IsIn(kinds) kind!: string;
  @Api({ required: false, enum: surfaces })
  @IsOptional()
  @IsIn(surfaces)
  surface?: string;
  @note(false, 40) grade?: string;
  @note(false, 300) notes?: string;
}
export class DiagnosisRow {
  @note(true, 300) description!: string;
  @Api({ required: false }) @IsOptional() @IsInt() tooth?: number;
  @note(false, 40) code?: string;
  @note(false, 300) notes?: string;
  @Api() @IsBoolean() uncertain!: boolean;
}
export class Examination {
  @Api() @IsInt() @Min(1) version!: number;
  @Api() @IsIn(['PERMANENT', 'PRIMARY', 'MIXED']) dentition!: string;
  @Api({ required: false })
  @IsOptional()
  @IsIn(['UNKNOWN', 'NONE', 'KNOWN'])
  allergyStatus?: string;
  @Api() @IsBoolean() allergyConfirmed!: boolean;
  @note() conditions?: string;
  @note() history?: string;
  @note() medication?: string;
  @note() precautions?: string;
  @note() historyNotes?: string;
  @note() complaint?: string;
  @note() illness?: string;
  @note() extraoral?: string;
  @note() intraoral?: string;
  @note() dental?: string;
  @note() periodontal?: string;
  @note() assessment?: string;
  @note() recommendations?: string;
  @note() followUp?: string;
  @note() notes?: string;
  @rows(AllergyRow, 12) allergies!: AllergyRow[];
  @rows(FindingRow, 104) findings!: FindingRow[];
  @rows(DiagnosisRow, 16) diagnoses!: DiagnosisRow[];
}
class AdditionView {
  @Api() id!: string;
  @Api() authorId!: string;
  @Api() createdAt!: Date;
  @Api() sequence!: number;
  @Api() reason!: string;
  @Api() content!: string;
}
export class ClinicalView extends Examination {
  @Api() id!: string;
  @Api() authorId!: string;
  @Api() createdAt!: Date;
  @Api() updatedAt!: Date;
  @Api({ type: Date, nullable: true }) signedAt!: Date | null;
  @Api() status!: string;
  @Api({ type: [AdditionView] }) addenda!: AdditionView[];
}
export function validateExam(b: Examination) {
  const invalid = () => {
    throw new BadRequestException();
  };
  if (
    (b.allergyConfirmed && !b.allergyStatus) ||
    (b.allergies.length && b.allergyStatus !== 'KNOWN')
  )
    invalid();
  const tooth = (n: number) => {
    const q = Math.floor(n / 10),
      i = n % 10;
    if (
      q < 1 ||
      q > 8 ||
      i < 1 ||
      i > (q > 4 ? 5 : 8) ||
      b.dentition === (q > 4 ? 'PERMANENT' : 'PRIMARY')
    )
      invalid();
  };
  for (const d of b.diagnoses) if (d.tooth != null) tooth(d.tooth);
  const seen = new Map<number, FindingRow[]>();
  for (const f of b.findings) {
    tooth(f.tooth);
    const others = seen.get(f.tooth) ?? [];
    const exclusive = ['MISSING', 'NOT_ASSESSED', 'SOUND'];
    if (
      (exclusive.includes(f.kind) && f.surface) ||
      (f.surface === 'INCISAL' && f.tooth % 10 > 3) ||
      (f.surface === 'OCCLUSAL' && f.tooth % 10 <= 3) ||
      others.some(
        (o) =>
          exclusive.includes(o.kind) ||
          exclusive.includes(f.kind) ||
          (o.kind === f.kind && o.surface === f.surface) ||
          ([o.kind, f.kind].includes('IMPLANT_PRESENT') &&
            [o.kind, f.kind].some((k) =>
              ['CARIES', 'ROOT_CANAL_TREATED', 'IMPACTED'].includes(k),
            )),
      )
    )
      invalid();
    seen.set(f.tooth, [...others, f]);
  }
}
