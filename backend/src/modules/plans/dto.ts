import { applyDecorators, BadRequestException } from '@nestjs/common';
import { ApiProperty as Api } from '@nestjs/swagger';
import { Type, Transform } from 'class-transformer';
import {
  IsArray,
  IsObject,
  ArrayMaxSize,
  ArrayUnique,
  IsOptional,
  IsInt,
  Min,
  Max,
  IsIn,
  IsUUID,
  ValidateNested,
  IsString,
  Length,
  Matches,
  IsDateString,
} from 'class-validator';
import { ProcedureTooth, validateTooth } from '../clinical/dto.js';

function text(max: number, required = true) {
  return applyDecorators(
    Api({ type: String, required, maxLength: max }),
    Transform(({ value }) =>
      typeof value === 'string' ? value.trim() : value,
    ),
    ...(required ? [] : [IsOptional()]),
    IsString(),
    Length(1, max),
  );
}
function list(cls: new () => object, max: number) {
  return applyDecorators(
    Api({ type: [cls], maxItems: max }),
    IsArray(),
    IsObject({ each: true }),
    ArrayMaxSize(max),
    ValidateNested({ each: true }),
    Type(() => cls),
  );
}
class DiagnosisRef {
  @Api() @IsUUID() encounterId!: string;
  @Api() @IsInt() @Min(0) @Max(999) position!: number;
}
export class ItemInput {
  @Api({ required: false }) @IsOptional() @IsUUID() logicalId?: string;
  @Api() @IsUUID() serviceId!: string;
  @text(1000) rationale!: string;
  @Api() @IsIn(['LOW', 'NORMAL', 'HIGH']) priority!: string;
  @Api() @IsInt() @Min(1) @Max(999) quantity!: number;
  @Api({ required: false })
  @IsOptional()
  @Matches(/^\d{4}-\d\d-\d\d$/)
  @IsDateString({ strict: true })
  targetDate?: string;
  @list(ProcedureTooth, 52)
  @ArrayUnique((t: ProcedureTooth) => t?.tooth)
  teeth!: ProcedureTooth[];
  @list(DiagnosisRef, 50)
  @ArrayUnique((d: DiagnosisRef) => d?.encounterId + ':' + d?.position)
  diagnoses!: DiagnosisRef[];
}
class PhaseInput {
  @text(120) name!: string;
  @text(500, false) description?: string;
  @text(500, false) instructions?: string;
  @list(ItemInput, 50) items!: ItemInput[];
}
export class Draft {
  @text(150) title!: string;
  @text(1500) rationale!: string;
  @list(PhaseInput, 30) phases!: PhaseInput[];
}
export class CreatePlan extends Draft {
  @Api() @IsUUID() requestId!: string;
  @Api({ required: false }) @IsOptional() @IsUUID() originId?: string;
}
const actions = [
  'SAVE',
  'PROPOSE',
  'REVISE',
  'WITHDRAW',
  'ACCEPT',
  'DECLINE',
  'START',
  'DEFER',
  'RESUME',
  'CANCEL_ITEM',
  'LINK',
  'UNLINK',
  'COMPLETE_ITEM',
  'COMPLETE',
  'CANCEL',
];
export class ChangePlan {
  @Api() @IsInt() @Min(1) @Max(2147483646) version!: number;
  @Api() @IsUUID() revisionId!: string;
  @Api({ enum: actions }) @IsIn(actions) action!: string;
  @Api({ required: false, type: Draft })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => Draft)
  draft?: Draft;
  @Api({ required: false }) @IsOptional() @IsUUID() logicalId?: string;
  @Api({ required: false }) @IsOptional() @IsUUID() procedureId?: string;
  @Api({ required: false })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999)
  units?: number;
  @Api({ required: false })
  @IsOptional()
  @IsIn(['IN_PERSON', 'PHONE'])
  method?: string;
  @text(300, false) reason?: string;
  @text(500, false) note?: string;
}
export function validateDraft(d: Draft) {
  const items = d.phases.flatMap((f) => f.items);
  if (items.length > 100) throw new BadRequestException();
  for (const i of items)
    for (const t of i.teeth) validateTooth('MIXED', t.tooth, t.surfaces);
}
