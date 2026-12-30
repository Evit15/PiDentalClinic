BEGIN;
LOCK TABLE appointments, walk_in_arrivals IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT clinic_id, doctor_id FROM appointments WHERE status='IN_PROGRESS' GROUP BY 1,2 HAVING count(*)>1) THEN RAISE EXCEPTION 'Duplicate active doctor'; END IF;
END $$;
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ArrivalStatus" ADD VALUE 'ASSIGNED';
ALTER TYPE "ArrivalStatus" ADD VALUE 'IN_PROGRESS';
ALTER TYPE "ArrivalStatus" ADD VALUE 'COMPLETED';

-- AlterTable
ALTER TABLE "walk_in_arrivals" ADD COLUMN     "completed_at" TIMESTAMPTZ(3),
ADD COLUMN     "doctor_id" UUID,
ADD COLUMN     "started_at" TIMESTAMPTZ(3),
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "walk_in_events" (
    "clinic_id" UUID NOT NULL,
    "arrival_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "context" TEXT NOT NULL,
    "submission_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "expected" INTEGER NOT NULL,
    "previous" "ArrivalStatus" NOT NULL,
    "status" "ArrivalStatus" NOT NULL,
    "old_doctor_id" UUID,
    "doctor_id" UUID,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "changed" BOOLEAN NOT NULL,

    CONSTRAINT "walk_in_events_pkey" PRIMARY KEY ("clinic_id","arrival_id","actor_id","action","submission_id")
);

-- CreateIndex
CREATE INDEX "walk_in_events_clinic_id_arrival_id_expected_idx" ON "walk_in_events"("clinic_id", "arrival_id", "expected");

-- CreateIndex
CREATE INDEX "appointments_clinic_id_status_patient_id_idx" ON "appointments"("clinic_id", "status", "patient_id");

-- CreateIndex
CREATE INDEX "walk_in_arrivals_clinic_id_doctor_id_status_idx" ON "walk_in_arrivals"("clinic_id", "doctor_id", "status");

-- CreateIndex
CREATE INDEX "walk_in_arrivals_clinic_id_status_patient_id_idx" ON "walk_in_arrivals"("clinic_id", "status", "patient_id");

-- AddForeignKey
ALTER TABLE "walk_in_arrivals" ADD CONSTRAINT "walk_in_arrivals_clinic_id_doctor_id_fkey" FOREIGN KEY ("clinic_id", "doctor_id") REFERENCES "clinic_memberships"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "walk_in_events" ADD CONSTRAINT "walk_in_events_clinic_id_arrival_id_fkey" FOREIGN KEY ("clinic_id", "arrival_id") REFERENCES "walk_in_arrivals"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

DO $$ BEGIN
 IF EXISTS (SELECT clinic_id, patient_id FROM (
   SELECT clinic_id,patient_id FROM appointments WHERE status IN ('CHECKED_IN','IN_PROGRESS')
   UNION ALL SELECT clinic_id,patient_id FROM walk_in_arrivals WHERE status='WAITING'
 ) active GROUP BY 1,2 HAVING count(*)>1) THEN
   RAISE EXCEPTION 'Duplicate active patient arrival';
 END IF;
END $$;
CREATE TRIGGER preserve_walk_in_events BEFORE UPDATE OR DELETE ON walk_in_events
FOR EACH ROW EXECUTE FUNCTION reject_history_edits();
CREATE UNIQUE INDEX walk_in_changed_version ON walk_in_events(clinic_id,arrival_id,expected) WHERE changed;
COMMIT;
