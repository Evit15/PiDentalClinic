import {
  ApiProperty as Field,
  ApiPropertyOptional as Optional,
  PartialType,
  IntersectionType,
} from '@nestjs/swagger';
import {
  Equals,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { Page, Revision } from '../patients/dto.js';

export class CatalogQuery extends Page {
  @Optional() @IsString() @MaxLength(150) search = '';
  @Optional({ enum: ['ACTIVE', 'ARCHIVED'] })
  @IsIn(['ACTIVE', 'ARCHIVED'])
  status: 'ACTIVE' | 'ARCHIVED' = 'ACTIVE';
}
export class ServiceQuery extends CatalogQuery {
  @Optional() @IsOptional() @IsUUID() categoryId?: string;
}
class Details {
  @Field() @Matches(/\S/u) @MaxLength(150) name!: string;
  @Optional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;
}
export class CategoryFields extends Details {
  @Optional()
  @ValidateIf((_, v) => v !== undefined)
  @IsInt()
  @Min(0)
  @Max(999999)
  sortOrder?: number;
}
export class ServiceFields extends Details {
  @Field() @IsUUID() categoryId!: string;
  @Field({ description: 'Whole VND as a decimal string, 0 to 999999999999' })
  @Matches(/^(0|[1-9]\d{0,11})$/)
  currentPrice!: string;
  @Optional({ enum: ['VND'] })
  @ValidateIf((_, v) => v !== undefined)
  @Equals('VND')
  currency?: string;
  @Optional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1440)
  estimatedDurationMinutes?: number | null;
}
export class NewService extends ServiceFields {
  @Optional({ description: 'Stable UUID across retries of one submission' })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  submissionId?: string;
}
export class CategoryEdit extends IntersectionType(
  Revision,
  PartialType(CategoryFields, { skipNullProperties: false }),
) {}
export class ServiceEdit extends IntersectionType(
  Revision,
  PartialType(ServiceFields, { skipNullProperties: false }),
) {}
