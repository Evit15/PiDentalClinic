import {
  ApiProperty as Field,
  ApiPropertyOptional as Optional,
} from '@nestjs/swagger';
import {
  IsBoolean,
  Equals,
  IsEnum,
  IsIn,
  IsOptional,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { Relationship, LinkStatus } from '../../generated/prisma/client.js';
import { Page } from '../patients/dto.js';

export class Filters extends Page {
  @Optional({ enum: LinkStatus })
  @IsOptional()
  @IsEnum(LinkStatus)
  status?: LinkStatus;
}
export class Submission {
  @Field() @Matches(/^[a-zA-Z0-9_-]{1,64}$/) clinicCode!: string;
  @Field() @Matches(/^[\p{L}\p{M} .'-]{2,150}$/u) fullName!: string;
  @Field() @Matches(/^\d{4}-\d\d-\d\d$/) birthDate!: string;
  @Field() @Matches(/^\+?[0-9 .()-]+$/) @MaxLength(30) phone!: string;
  @Optional() @IsOptional() @Matches(/^\d{12}$/) cccd?: string;
  @Field({ enum: Relationship })
  @IsEnum(Relationship)
  relationship!: Relationship;
  @Optional()
  @IsOptional()
  @IsIn(['SHARED_PHONE', 'NO_CHILD_ID'])
  note?: string;
  @Field() @Equals(true) acknowledged!: boolean;
}
export class Question {
  @Field() @IsIn(['IDENTITY', 'AUTHORITY']) question!: string;
}
export class Answer {
  @Field() @IsIn(['WILL_PRESENT', 'UNAVAILABLE']) answer!: string;
}
export class Rejection {
  @Field() @IsIn(['INSUFFICIENT_EVIDENCE', 'NO_AUTHORITY']) reason!: string;
}
export class Withdrawal {
  @Field()
  @IsIn(['CONSENT_WITHDRAWN', 'AUTHORITY_ENDED', 'CORRECTION'])
  reason!: string;
}
export const bases: Record<Relationship, string> = {
  SELF: 'IDENTITY',
  PARENT: 'PARENTAL_AUTHORITY',
  LEGAL_GUARDIAN: 'GUARDIANSHIP',
  SPOUSE: 'CONSENT',
  OTHER_AUTHORIZED_PERSON: 'CONSENT',
};
export class Approval {
  @Optional() @IsOptional() @IsBoolean() appointments?: boolean;
  @Optional() @IsOptional() @IsBoolean() manageAppointments?: boolean;
  @Field() @IsUUID() patientId!: string;
  @Field() @Equals('IN_PERSON') method!: string;
  @Field() @Equals('VERIFIED') identity!: string;
  @Field() @Equals('VERIFIED') patientMatch!: string;
  @Field() @Equals('VERIFIED') relationshipCheck!: string;
  @Field() @IsIn(['VERIFIED', 'NOT_APPLICABLE']) consent!: string;
  @Field() @IsIn(['VERIFIED', 'NOT_APPLICABLE']) authority!: string;
  @Field({ enum: Relationship })
  @IsEnum(Relationship)
  relationship!: Relationship;
  @Field() @IsIn(Object.values(bases)) basis!: string;
  @Optional() @IsOptional() @Matches(/^\d{12}$/) cccd?: string;
}

export function validEvidence(d: Approval) {
  const consent = d.basis === 'CONSENT';
  const authority = ['PARENTAL_AUTHORITY', 'GUARDIANSHIP'].includes(d.basis);
  return (
    d.method === 'IN_PERSON' &&
    d.identity === 'VERIFIED' &&
    d.patientMatch === 'VERIFIED' &&
    d.relationshipCheck === 'VERIFIED' &&
    d.basis === bases[d.relationship] &&
    d.consent === (consent ? 'VERIFIED' : 'NOT_APPLICABLE') &&
    d.authority === (authority ? 'VERIFIED' : 'NOT_APPLICABLE')
  );
}
