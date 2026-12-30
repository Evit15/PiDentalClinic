-- CreateEnum
CREATE TYPE "Relationship" AS ENUM ('SELF', 'PARENT', 'LEGAL_GUARDIAN', 'SPOUSE', 'OTHER_AUTHORIZED_PERSON');

-- CreateEnum
CREATE TYPE "LinkStatus" AS ENUM ('PENDING', 'NEEDS_INFO', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "AccessStatus" AS ENUM ('ACTIVE', 'REVOKED');

-- CreateTable
CREATE TABLE "link_requests" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "requester_id" UUID NOT NULL,
    "patient_id" UUID,
    "relationship" "Relationship" NOT NULL,
    "status" "LinkStatus" NOT NULL DEFAULT 'PENDING',
    "full_name" TEXT,
    "verification" JSONB,
    "normalized_name" TEXT,
    "birth_date" DATE,
    "phone" TEXT,
    "fingerprint" TEXT,
    "note" TEXT,
    "question" TEXT,
    "answer" TEXT,
    "reason" TEXT,
    "basis" TEXT,
    "reviewer_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "link_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_grants" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "relationship" "Relationship" NOT NULL,
    "capability" TEXT NOT NULL DEFAULT 'READ_PROFILE',
    "status" "AccessStatus" NOT NULL DEFAULT 'ACTIVE',
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "granted_by" UUID NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "revoked_by" UUID,
    "reason" TEXT,

    CONSTRAINT "patient_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "link_events" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "code" TEXT,
    "access_id" UUID,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "link_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "link_requests_clinic_id_status_created_at_idx" ON "link_requests"("clinic_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "link_requests_requester_id_created_at_idx" ON "link_requests"("requester_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "link_requests_clinic_id_id_requester_id_patient_id_key" ON "link_requests"("clinic_id", "id", "requester_id", "patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "link_requests_clinic_id_id_key" ON "link_requests"("clinic_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "patient_grants_request_id_key" ON "patient_grants"("request_id");

-- CreateIndex
CREATE INDEX "patient_grants_user_id_status_idx" ON "patient_grants"("user_id", "status");

-- CreateIndex
CREATE INDEX "patient_grants_clinic_id_patient_id_status_idx" ON "patient_grants"("clinic_id", "patient_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "patient_grants_clinic_id_id_request_id_key" ON "patient_grants"("clinic_id", "id", "request_id");

-- CreateIndex
CREATE UNIQUE INDEX "patient_grants_clinic_id_request_id_user_id_patient_id_key" ON "patient_grants"("clinic_id", "request_id", "user_id", "patient_id");

-- CreateIndex
CREATE INDEX "link_events_clinic_id_request_id_occurred_at_idx" ON "link_events"("clinic_id", "request_id", "occurred_at");

-- AddForeignKey
ALTER TABLE "link_requests" ADD CONSTRAINT "link_requests_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "link_requests" ADD CONSTRAINT "link_requests_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "link_requests" ADD CONSTRAINT "link_requests_clinic_id_patient_id_fkey" FOREIGN KEY ("clinic_id", "patient_id") REFERENCES "patients"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "link_requests" ADD CONSTRAINT "link_requests_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_grants" ADD CONSTRAINT "patient_grants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_grants" ADD CONSTRAINT "patient_grants_clinic_id_request_id_user_id_patient_id_fkey" FOREIGN KEY ("clinic_id", "request_id", "user_id", "patient_id") REFERENCES "link_requests"("clinic_id", "id", "requester_id", "patient_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_grants" ADD CONSTRAINT "patient_grants_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_grants" ADD CONSTRAINT "patient_grants_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "link_events" ADD CONSTRAINT "link_events_clinic_id_request_id_fkey" FOREIGN KEY ("clinic_id", "request_id") REFERENCES "link_requests"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "link_events" ADD CONSTRAINT "link_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "link_events" ADD CONSTRAINT "link_events_clinic_id_access_id_request_id_fkey" FOREIGN KEY ("clinic_id", "access_id", "request_id") REFERENCES "patient_grants"("clinic_id", "id", "request_id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX link_open ON link_requests(clinic_id, requester_id, normalized_name, birth_date)
 WHERE status IN ('PENDING','NEEDS_INFO');
CREATE UNIQUE INDEX grant_active ON patient_grants(user_id, patient_id) WHERE status = 'ACTIVE';
ALTER TABLE patient_grants ADD CHECK (
 (status='ACTIVE' AND revoked_at IS NULL AND revoked_by IS NULL AND reason IS NULL)
 OR (status='REVOKED' AND revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND reason IS NOT NULL)
), ADD CHECK (user_id <> granted_by);
ALTER TABLE link_requests ADD CHECK (reviewer_id <> requester_id),
 ADD CHECK ((status='APPROVED') = (patient_id IS NOT NULL)),
 ADD CHECK (status <> 'APPROVED' OR (verification IS NOT NULL AND basis IS NOT NULL AND reviewer_id IS NOT NULL AND reviewed_at IS NOT NULL)),
 ADD CHECK (status IN ('PENDING','NEEDS_INFO') OR (full_name IS NULL AND normalized_name IS NULL AND birth_date IS NULL AND phone IS NULL AND fingerprint IS NULL));
