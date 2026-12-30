-- CreateEnum
CREATE TYPE "ExceptionKind" AS ENUM ('FULL_DAY_OFF', 'BLOCK_INTERVALS', 'REPLACE_DAY_SCHEDULE');

-- AlterTable
ALTER TABLE "clinics" ADD COLUMN     "settings_version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "slot_interval_minutes" INTEGER NOT NULL DEFAULT 15;

-- AlterTable
ALTER TABLE "clinic_memberships" ADD COLUMN     "schedule_version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "doctor_weekly_schedules" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "doctorId" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,

    CONSTRAINT "doctor_weekly_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doctor_schedule_exceptions" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "doctorId" UUID NOT NULL,
    "localDate" DATE NOT NULL,
    "kind" "ExceptionKind" NOT NULL,

    CONSTRAINT "doctor_schedule_exceptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doctor_windows" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "doctorId" UUID NOT NULL,
    "exceptionId" UUID NOT NULL,
    "start" TIMESTAMPTZ(3) NOT NULL,
    "end" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "doctor_windows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "schedule_events" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "doctorId" UUID,
    "actorId" UUID NOT NULL,
    "entityId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "changedFields" TEXT[],
    "requestId" UUID NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL,
    "detail" JSONB NOT NULL,

    CONSTRAINT "schedule_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "doctor_weekly_schedules_clinicId_doctorId_weekday_startMinu_key" ON "doctor_weekly_schedules"("clinicId", "doctorId", "weekday", "startMinute");

-- CreateIndex
CREATE UNIQUE INDEX "doctor_schedule_exceptions_clinicId_doctorId_localDate_key" ON "doctor_schedule_exceptions"("clinicId", "doctorId", "localDate");

-- CreateIndex
CREATE UNIQUE INDEX "doctor_schedule_exceptions_clinicId_doctorId_id_key" ON "doctor_schedule_exceptions"("clinicId", "doctorId", "id");

-- CreateIndex
CREATE INDEX "doctor_windows_clinicId_doctorId_start_idx" ON "doctor_windows"("clinicId", "doctorId", "start");

-- CreateIndex
CREATE INDEX "schedule_events_clinicId_occurredAt_id_idx" ON "schedule_events"("clinicId", "occurredAt", "id");

-- AddForeignKey
ALTER TABLE "doctor_weekly_schedules" ADD CONSTRAINT "doctor_weekly_schedules_clinicId_doctorId_fkey" FOREIGN KEY ("clinicId", "doctorId") REFERENCES "clinic_memberships"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_schedule_exceptions" ADD CONSTRAINT "doctor_schedule_exceptions_clinicId_doctorId_fkey" FOREIGN KEY ("clinicId", "doctorId") REFERENCES "clinic_memberships"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_windows" ADD CONSTRAINT "doctor_windows_clinicId_doctorId_exceptionId_fkey" FOREIGN KEY ("clinicId", "doctorId", "exceptionId") REFERENCES "doctor_schedule_exceptions"("clinicId", "doctorId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_events" ADD CONSTRAINT "schedule_events_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_events" ADD CONSTRAINT "schedule_events_clinicId_doctorId_fkey" FOREIGN KEY ("clinicId", "doctorId") REFERENCES "clinic_memberships"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_events" ADD CONSTRAINT "schedule_events_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE clinics ADD CONSTRAINT allowed_slot CHECK (slot_interval_minutes IN (5,10,15,20,30,60));
ALTER TABLE doctor_weekly_schedules ADD CONSTRAINT valid_shift CHECK (weekday BETWEEN 1 AND 7 AND 0 <= "startMinute" AND "startMinute" < "endMinute" AND "endMinute" <= 1440);
ALTER TABLE doctor_windows ADD CONSTRAINT positive_window CHECK ("start" < "end");
