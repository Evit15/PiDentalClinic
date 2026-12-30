BEGIN;
-- CreateEnum
CREATE TYPE "ArrivalStatus" AS ENUM ('WAITING', 'VOIDED');

-- AlterEnum
ALTER TYPE "AppointmentStatus" ADD VALUE 'REJECTED';

-- AlterTable
ALTER TABLE "clinics" ADD COLUMN     "arrival_sequence" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "patient_grants" ADD COLUMN     "appointment_manage" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "appointment_events" ADD COLUMN     "actor_id" UUID,
ADD COLUMN     "context" "BookingSource",
ADD COLUMN     "new_doctor_id" UUID,
ADD COLUMN     "new_end" TIMESTAMPTZ(3),
ADD COLUMN     "new_start" TIMESTAMPTZ(3),
ADD COLUMN     "old_doctor_id" UUID,
ADD COLUMN     "old_end" TIMESTAMPTZ(3),
ADD COLUMN     "old_start" TIMESTAMPTZ(3),
ADD COLUMN     "previous" "AppointmentStatus",
ADD COLUMN     "reason" TEXT,
ADD COLUMN     "status" "AppointmentStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "appointment_receipts" (
    "clinic_id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "submission_id" UUID NOT NULL,
    "fingerprint" TEXT NOT NULL,

    CONSTRAINT "appointment_receipts_pkey" PRIMARY KEY ("clinic_id","appointment_id","actor_id","action","submission_id")
);

-- CreateTable
CREATE TABLE "walk_in_arrivals" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "submission_id" UUID NOT NULL,
    "arrival_code" TEXT NOT NULL,
    "arrived_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "ArrivalStatus" NOT NULL DEFAULT 'WAITING',

    CONSTRAINT "walk_in_arrivals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "walk_in_voids" (
    "clinic_id" UUID NOT NULL,
    "arrival_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "submission_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "walk_in_voids_pkey" PRIMARY KEY ("clinic_id","arrival_id")
);

-- CreateIndex
CREATE INDEX "walk_in_arrivals_clinic_id_arrived_at_idx" ON "walk_in_arrivals"("clinic_id", "arrived_at");

-- CreateIndex
CREATE UNIQUE INDEX "walk_in_arrivals_clinic_id_id_key" ON "walk_in_arrivals"("clinic_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "walk_in_arrivals_clinic_id_arrival_code_key" ON "walk_in_arrivals"("clinic_id", "arrival_code");

-- CreateIndex
CREATE UNIQUE INDEX "walk_in_arrivals_clinic_id_actor_id_submission_id_key" ON "walk_in_arrivals"("clinic_id", "actor_id", "submission_id");

-- CreateIndex
CREATE UNIQUE INDEX "appointment_events_clinic_id_appointment_id_version_key" ON "appointment_events"("clinic_id", "appointment_id", "version");

-- AddForeignKey
ALTER TABLE "appointment_events" ADD CONSTRAINT "appointment_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_events" ADD CONSTRAINT "appointment_events_clinic_id_old_doctor_id_fkey" FOREIGN KEY ("clinic_id", "old_doctor_id") REFERENCES "clinic_memberships"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_events" ADD CONSTRAINT "appointment_events_clinic_id_new_doctor_id_fkey" FOREIGN KEY ("clinic_id", "new_doctor_id") REFERENCES "clinic_memberships"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_receipts" ADD CONSTRAINT "appointment_receipts_clinic_id_appointment_id_fkey" FOREIGN KEY ("clinic_id", "appointment_id") REFERENCES "appointments"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_receipts" ADD CONSTRAINT "appointment_receipts_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "walk_in_arrivals" ADD CONSTRAINT "walk_in_arrivals_clinic_id_patient_id_fkey" FOREIGN KEY ("clinic_id", "patient_id") REFERENCES "patients"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "walk_in_arrivals" ADD CONSTRAINT "walk_in_arrivals_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "walk_in_voids" ADD CONSTRAINT "walk_in_voids_clinic_id_arrival_id_fkey" FOREIGN KEY ("clinic_id", "arrival_id") REFERENCES "walk_in_arrivals"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "walk_in_voids" ADD CONSTRAINT "walk_in_voids_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- v0.8 creation events derive their original actor and context from the booking.
UPDATE appointment_events e SET actor_id=a.actor_id, context=a.source,
 new_doctor_id=a.doctor_id,new_start=a.start,new_end=a."end"
 FROM appointments a WHERE e.appointment_id=a.id AND e.clinic_id=a.clinic_id
 AND e.action='APPOINTMENT_CREATED';
CREATE UNIQUE INDEX waiting_patient_day ON walk_in_arrivals
 (clinic_id,patient_id,((arrived_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date))
 WHERE status='WAITING';

CREATE FUNCTION reject_history_edits() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Immutable operational history';
END $$;
CREATE TRIGGER preserve_appointment_events BEFORE UPDATE OR DELETE ON appointment_events
FOR EACH ROW EXECUTE FUNCTION reject_history_edits();
CREATE TRIGGER preserve_arrival_voids BEFORE UPDATE OR DELETE ON walk_in_voids
FOR EACH ROW EXECUTE FUNCTION reject_history_edits();
COMMIT;
