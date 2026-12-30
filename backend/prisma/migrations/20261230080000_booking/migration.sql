BEGIN;
-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "BookingSource" AS ENUM ('PATIENT_SELF_SERVICE', 'STAFF_ASSISTED');

-- AlterTable
ALTER TABLE "clinics" ADD COLUMN     "appointment_sequence" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "patient_grants" ADD COLUMN     "appointment_create" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "appointment_read" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "appointment_code" TEXT NOT NULL,
    "patient_id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "start" TIMESTAMPTZ(3) NOT NULL,
    "end" TIMESTAMPTZ(3) NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "service_name" TEXT NOT NULL,
    "service_code" TEXT NOT NULL,
    "estimated_price" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'PENDING',
    "source" "BookingSource" NOT NULL,
    "actor_id" UUID NOT NULL,
    "submission_id" UUID NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment_events" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "appointment_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "appointments_clinic_id_doctor_id_start_idx" ON "appointments"("clinic_id", "doctor_id", "start");

-- CreateIndex
CREATE INDEX "appointments_clinic_id_patient_id_start_idx" ON "appointments"("clinic_id", "patient_id", "start");

-- CreateIndex
CREATE INDEX "appointments_clinic_id_start_id_idx" ON "appointments"("clinic_id", "start", "id");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_clinic_id_id_key" ON "appointments"("clinic_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_clinic_id_appointment_code_key" ON "appointments"("clinic_id", "appointment_code");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_clinic_id_actor_id_source_submission_id_key" ON "appointments"("clinic_id", "actor_id", "source", "submission_id");

-- CreateIndex
CREATE INDEX "appointment_events_clinic_id_occurred_at_idx" ON "appointment_events"("clinic_id", "occurred_at");

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_clinic_id_patient_id_fkey" FOREIGN KEY ("clinic_id", "patient_id") REFERENCES "patients"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_clinic_id_doctor_id_fkey" FOREIGN KEY ("clinic_id", "doctor_id") REFERENCES "clinic_memberships"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_clinic_id_service_id_fkey" FOREIGN KEY ("clinic_id", "service_id") REFERENCES "services"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_events" ADD CONSTRAINT "appointment_events_clinic_id_appointment_id_fkey" FOREIGN KEY ("clinic_id", "appointment_id") REFERENCES "appointments"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "appointments" ADD CONSTRAINT "appointment_interval" CHECK (
  duration_minutes BETWEEN 1 AND 1440 AND "end" = "start" + duration_minutes * interval '1 minute'
), ADD CONSTRAINT "appointment_estimate" CHECK (estimated_price >= 0 AND currency = 'VND');
COMMIT;
