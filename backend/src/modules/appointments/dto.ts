import {
  ApiProperty as Field,
  ApiPropertyOptional as Optional,
} from '@nestjs/swagger';
import {
  IsUUID,
  IsEnum,
  IsOptional,
  IsIn,
  Matches,
  IsInt,
  Min,
  IsISO8601,
  MaxLength,
} from 'class-validator';
import { AppointmentStatus } from '../../generated/prisma/client.js';
import { Page } from '../patients/dto.js';
export class Patient {
  @Field() @IsUUID() patientId!: string;
}
export class Choices extends Page {
  @Field() @IsUUID() patientId!: string;
  @Optional()
  @IsOptional()
  @Matches(/^.{0,100}$/u)
  @MaxLength(100)
  search?: string;
}
export class Selection extends Patient {
  @Field() @IsUUID() serviceId!: string;
  @Field() @IsUUID() doctorId!: string;
}
export class Availability extends Selection {
  @Field() @Matches(/^20\d\d-\d\d-\d\d$/) date!: string;
}
export class Booking extends Selection {
  @Field() @IsUUID('4') submissionId!: string;
  @Field()
  @IsISO8601({ strict: true })
  @Matches(/^20\d\d-\d\d-\d\dT\d\d:\d\d:00(?:\.000)?Z$/)
  start!: string;
  @Field() @IsInt() @Min(1) serviceVersion!: number;
}
export class Filters extends Page {
  @Optional() @IsOptional() @IsUUID() patientId?: string;
  @Optional() @IsOptional() @IsUUID() doctorId?: string;
  @Optional({ enum: AppointmentStatus })
  @IsOptional()
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;
  @Optional() @IsOptional() @IsIn(['past', 'upcoming']) period?: string;
  @Optional() @IsOptional() @Matches(/^20\d\d-\d\d-\d\d$/) from?: string;
  @Optional() @IsOptional() @Matches(/^20\d\d-\d\d-\d\d$/) to?: string;
}

export class AppointmentInterval {
  @Field() start!: Date;
  @Field() end!: Date;
}
export class AppointmentAvailability {
  @Field({ type: [AppointmentInterval] }) slots!: AppointmentInterval[];
  @Field() serviceVersion!: number;
}
class BookingClinic {
  @Field() name!: string;
}
class BookingPatient {
  @Field() fullName!: string;
  @Field() patientCode!: string;
}
class PatientChoice extends BookingPatient {
  @Field() id!: string;
  @Field() clinic!: string;
}
class DoctorChoiceForBooking {
  @Field() id!: string;
  @Field() name!: string;
}
class ServiceChoiceForBooking {
  @Field() id!: string;
  @Field() name!: string;
  @Field() serviceCode!: string;
  @Field() estimatedDurationMinutes!: number;
  @Field() estimatedPrice!: string;
  @Field() currency!: string;
  @Field() version!: number;
}
export class AppointmentView extends AppointmentInterval {
  @Field() id!: string;
  @Field() appointmentCode!: string;
  @Field() patientId!: string;
  @Field() patient!: BookingPatient;
  @Field() clinic!: BookingClinic;
  @Field() doctorName!: string;
  @Field() serviceName!: string;
  @Field() serviceCode!: string;
  @Field() estimatedPrice!: string;
  @Field() currency!: string;
  @Field() durationMinutes!: number;
  @Field({ enum: AppointmentStatus }) status!: AppointmentStatus;
  @Optional({ description: 'Staff only' }) source?: string;
  @Field() createdAt!: Date;
}
export class AppointmentPage {
  @Field({ type: [AppointmentView] }) items!: AppointmentView[];
  @Field() hasMore!: boolean;
}
export class BookingPatients {
  @Field({ type: [PatientChoice] }) items!: PatientChoice[];
  @Field() hasMore!: boolean;
}
export class BookingDoctors {
  @Field({ type: [DoctorChoiceForBooking] }) items!: DoctorChoiceForBooking[];
  @Field() today!: string;
  @Field() hasMore!: boolean;
}
export class BookingServices {
  @Field({ type: [ServiceChoiceForBooking] }) items!: ServiceChoiceForBooking[];
  @Field() hasMore!: boolean;
}
class BookingParticipants extends Selection {
  @Field() actorId!: string;
  @Field() source!: string;
}
class BookingAuditEntry {
  @Field() appointmentId!: string;
  @Field() clinicId!: string;
  @Field() occurredAt!: Date;
  @Field() action!: string;
  @Field() appointment!: BookingParticipants;
}
export class BookingAudit {
  @Field({ type: [BookingAuditEntry] }) items!: BookingAuditEntry[];
  @Field() hasMore!: boolean;
}
