import {
  ApiProperty as Field,
  ApiPropertyOptional as Optional,
} from '@nestjs/swagger';
import {
  IsIn,
  IsUUID,
  Matches,
  IsInt,
  Min,
  Max,
  Length,
  ValidateIf,
  IsDateString,
  Equals,
} from 'class-validator';
import { requireValid } from './money.js';
const optional = () => ValidateIf((_, v) => v !== undefined);
export class Page {
  @Optional() @optional() @Matches(/^(0|[1-9]\d{0,4})$/) page?: string;
}
export class Search extends Page {
  @Optional() @optional() @IsUUID() patientId?: string;
  @Optional() @optional() @Length(1, 80) search?: string;
  @Optional()
  @optional()
  @IsIn(['DRAFT', 'ISSUED', 'CANCELLED'])
  status?: string;
  @Optional()
  @optional()
  @Matches(/^\d{4}-\d\d-\d\d$/)
  @IsDateString({ strict: true })
  date?: string;
}
const commands = {
  CREATE: 'patientId',
  REPLACE: 'invoiceId version',
  PROCEDURE: 'procedureId',
  MANUAL_SERVICE: 'serviceId quantity confirmed',
  QUANTITY: 'itemId quantity',
  REMOVE: 'itemId',
  DISCOUNT: 'discountKind value reason',
  REFRESH: 'itemId reason',
  OVERRIDE: 'itemId value reason',
  ISSUE: 'confirmed',
  CANCEL: 'confirmed reason',
  LINK: 'planId',
  UNLINK: '',
};
export class Command {
  @Field() @IsUUID() requestId!: string;
  @Field({ enum: Object.keys(commands) })
  @IsIn(Object.keys(commands))
  kind!: keyof typeof commands;
  @Optional() @optional() @IsUUID() patientId?: string;
  @Optional() @optional() @IsUUID() invoiceId?: string;
  @Optional() @optional() @IsUUID() procedureId?: string;
  @Optional() @optional() @IsUUID() planId?: string;
  @Optional() @optional() @IsUUID() itemId?: string;
  @Optional() @optional() @IsUUID() serviceId?: string;
  @Optional() @optional() @IsInt() @Min(1) @Max(2147483646) version?: number;
  @Optional() @optional() @IsInt() @Min(1) @Max(999999) quantity?: number;
  @Optional() @optional() @IsIn(['NONE', 'FIXED', 'BPS']) discountKind?: string;
  @Optional() @optional() @Matches(/^(0|[1-9]\d{0,17})$/) value?: string;
  @Optional()
  @optional()
  @Length(1, 300)
  @Matches(/^[^\x00-\x1f]+$/)
  reason?: string;
  @Optional() @optional() @Equals(true) confirmed?: boolean;
}
export function validateCommand(b: Command) {
  const keys = [
    'requestId',
    'kind',
    ...commands[b.kind].split(' ').filter(Boolean),
  ];
  if (!['CREATE', 'REPLACE'].includes(b.kind))
    keys.push('invoiceId', 'version');
  if (b.kind === 'DISCOUNT' && b.itemId) keys.push('itemId');
  requireValid(
    keys.every((k) => b[k as keyof Command] !== undefined) &&
      Object.entries(b).every(([k, v]) => v === undefined || keys.includes(k)),
  );
  if (b.reason !== undefined) requireValid(b.reason.trim());
}
