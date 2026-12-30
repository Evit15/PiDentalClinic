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
  @Optional() @IsOptional() @Matches(/^[a-zA-Z0-9]{1,24}$/) code?: string;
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
class OperationalEvent {
  @Field() action!: string;
  @Field() occurredAt!: Date;
}
export class AppointmentView extends AppointmentInterval {
  @Optional() cutoffMinutes?: number;
  @Optional({ type: [OperationalEvent] }) actual?: OperationalEvent[];
  @Field() version!: number;
  @Field() doctorId!: string;
  @Optional({ type: [String] }) allowedActions?: string[];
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

export const reasons = [
  'DOCTOR_UNAVAILABLE',
  'CLINIC_UNAVAILABLE',
  'PATIENT_REQUEST',
  'SERVICE_UNAVAILABLE',
  'OTHER',
];
export class Intent {
  @Field() @IsUUID('4') submissionId!: string;
}
export class Change extends Intent {
  @Field() @IsInt() @Min(1) version!: number;
}
export class Reason extends Change {
  @Field({ enum: reasons }) @IsIn(reasons) reason!: string;
}
export class Move extends Change {
  @Field() @IsUUID() doctorId!: string;
  @Field()
  @IsISO8601({ strict: true })
  @Matches(/^20\d\d-\d\d-\d\dT\d\d:\d\d:00(?:\.000)?Z$/)
  start!: string;
}
export class StaffMove extends Move {
  @Field({ enum: reasons }) @IsIn(reasons) reason!: string;
}
export class MoveSlots {
  @Field() @IsUUID() doctorId!: string;
  @Field() @Matches(/^20\d\d-\d\d-\d\d$/) date!: string;
}
export class Arrival extends Intent {
  @Field() @IsUUID() patientId!: string;
}
export class VoidArrival extends Intent {
  @Field({ enum: reasons }) @IsIn(reasons) reason!: string;
}

export class Changed {
  @Field() id!: string;
}
export class ArrivalResult {
  @Optional() id?: string;
  @Optional() arrivalCode?: string;
  @Optional({ description: 'Use scheduled check-in instead of a new arrival' })
  appointmentId?: string;
}
class ArrivalCancellation {
  @Field() reason!: string;
  @Field() occurredAt!: Date;
}
class RegisteredArrival extends Changed {
  @Field() patient!: BookingPatient;
  @Field() arrivalCode!: string;
  @Field() arrivedAt!: Date;
  @Field({ enum: ['WAITING', 'VOIDED'] }) status!: string;
  @Optional({ nullable: true }) cancellation?: ArrivalCancellation;
}
export class Arrivals {
  @Field({ type: [RegisteredArrival] }) items!: RegisteredArrival[];
  @Field() hasMore!: boolean;
}
export class MoveAvailability {
  @Field({ type: [AppointmentInterval] }) slots!: AppointmentInterval[];
}

class HistoryEvent extends OperationalEvent {
  @Field() version!: number;
  @Optional({ enum: AppointmentStatus, nullable: true })
  previous?: AppointmentStatus;
  @Field({ enum: AppointmentStatus }) status!: AppointmentStatus;
  @Optional() oldDoctor?: string;
  @Optional() newDoctor?: string;
  @Optional({ nullable: true }) oldStart?: Date;
  @Optional({ nullable: true }) oldEnd?: Date;
  @Optional({ nullable: true }) newStart?: Date;
  @Optional({ nullable: true }) newEnd?: Date;
  @Optional({ description: 'Clinic management only' }) actorId?: string;
  @Optional({ description: 'Clinic management only' }) context?: string;
  @Optional({ description: 'Clinic management only', nullable: true })
  reason?: string;
}
export class HistoryPage {
  @Field({ type: [HistoryEvent] }) items!: HistoryEvent[];
  @Field() hasMore!: boolean;
}
