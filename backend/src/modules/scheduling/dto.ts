import { ApiProperty as Field } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsIn,
  Min,
  Max,
  IsArray,
  ArrayMaxSize,
  ValidateNested,
  IsObject,
  IsString,
  IsEnum,
} from 'class-validator';
import { Revision } from '../patients/dto.js';
import { ExceptionKind } from '../../generated/prisma/client.js';
export class Span {
  @Field() @IsInt() @Min(0) @Max(1439) startMinute!: number;
  @Field() @IsInt() @Min(1) @Max(1440) endMinute!: number;
}
export class Shift extends Span {
  @Field() @IsInt() @Min(1) @Max(7) weekday!: number;
}
export class Week extends Revision {
  @Field({ type: [Shift] })
  @IsArray()
  @ArrayMaxSize(112)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => Shift)
  intervals!: Shift[];
}
export class Change extends Revision {
  @Field({ enum: ExceptionKind }) @IsEnum(ExceptionKind) kind!: ExceptionKind;
  @Field({ type: [Span] })
  @IsArray()
  @ArrayMaxSize(16)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => Span)
  intervals!: Span[];
}
export class Settings extends Revision {
  @Field({ enum: [5, 10, 15, 20, 30, 60] })
  @IsIn([5, 10, 15, 20, 30, 60])
  slotIntervalMinutes!: number;
}
class Day {
  @Field({ format: 'date' }) @IsString() date!: string;
}
export class Range extends Day {
  @Field({ default: 7 }) @Type(() => Number) @IsInt() @Min(1) @Max(31) days = 7;
}
export class Preview extends Day {
  @Field()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1440)
  durationMinutes!: number;
}
