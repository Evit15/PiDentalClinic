import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { BadRequestException } from '@nestjs/common';
import { Gender, PatientStatus } from '../../generated/prisma/client.js';

export function fold(name: string) {
  return name
    .normalize('NFD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .trim()
    .replace(/\s+/g, ' ');
}
export function phoneDigits(phone: string) {
  return phone.replace(/\D/g, '').replace(/^84(?=\d{9,10}$)/, '0');
}
export function checkPhone(phone?: string | null) {
  if (phone == null) return;
  if (
    !/^\+?[0-9][0-9 .()-]*$/.test(phone) ||
    !/^\d{7,15}$/.test(phone.replace(/\D/g, ''))
  )
    throw new BadRequestException();
}
export function day(value?: string | null) {
  if (value == null) return value;
  const date = new Date(value + 'T00:00:00Z');
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date());
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value.startsWith('0000') ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value ||
    value > today
  )
    throw new BadRequestException();
  return date;
}

export class Fields {
  @ApiProperty() @IsString() @MaxLength(150) @Matches(/\S/) fullName!: string;
  @ApiPropertyOptional({ type: String, format: 'date', nullable: true })
  @IsOptional()
  @IsString()
  dateOfBirth?: string | null;
  @ApiPropertyOptional({ enum: Gender, nullable: true })
  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phoneNumber?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  emergencyContactName?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  emergencyContactPhone?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  administrativeNotes?: string | null;
}
export class Registration extends Fields {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() confirmDuplicates?: boolean;
}
export class Revision {
  @ApiProperty() @IsInt() @Min(1) @Max(2147483647) version!: number;
}
export class Edit extends PartialType(Fields) {
  @ApiProperty() @IsInt() @Min(1) @Max(2147483647) version!: number;
}
export class Page {
  @ApiPropertyOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page = 1;
  @ApiPropertyOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize = 20;
}
export class Search extends Page {
  @ApiPropertyOptional() @IsString() @MaxLength(150) search = '';
  @ApiPropertyOptional({ enum: PatientStatus })
  @IsEnum(PatientStatus)
  status: PatientStatus = 'ACTIVE';
  @ApiPropertyOptional({ enum: ['name', 'created'] })
  @IsIn(['name', 'created'])
  sort = 'created';
}
export function validate(fields: Partial<Fields>) {
  if (
    fields.fullName !== undefined &&
    (!fields.fullName || !fold(fields.fullName))
  )
    throw new BadRequestException();
  checkPhone(fields.phoneNumber);
  checkPhone(fields.emergencyContactPhone);
  day(fields.dateOfBirth);
}
