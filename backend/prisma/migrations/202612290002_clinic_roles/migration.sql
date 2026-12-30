-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'DOCTOR', 'RECEPTIONIST', 'ASSISTANT', 'PATIENT');

-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'REVOKED');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('ACTIVE', 'REVOKED');

-- CreateTable
CREATE TABLE "clinics" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clinics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_memberships" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "MembershipStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clinic_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_roles" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "role" "Role" NOT NULL,
    "status" "AssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "granted_by" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_by" UUID,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "clinic_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_events" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "member_id" UUID,
    "action" TEXT NOT NULL,
    "role" "Role",
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "clinics_code_key" ON "clinics"("code");

-- CreateIndex
CREATE INDEX "clinic_memberships_user_id_status_idx" ON "clinic_memberships"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_memberships_clinic_id_user_id_key" ON "clinic_memberships"("clinic_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_memberships_clinic_id_id_key" ON "clinic_memberships"("clinic_id", "id");

-- CreateIndex
CREATE INDEX "clinic_roles_clinic_id_member_id_status_idx" ON "clinic_roles"("clinic_id", "member_id", "status");

-- CreateIndex
CREATE INDEX "role_events_clinic_id_occurred_at_id_idx" ON "role_events"("clinic_id", "occurred_at", "id");

-- AddForeignKey
ALTER TABLE "clinic_memberships" ADD CONSTRAINT "clinic_memberships_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_memberships" ADD CONSTRAINT "clinic_memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_roles" ADD CONSTRAINT "clinic_roles_clinic_id_member_id_fkey" FOREIGN KEY ("clinic_id", "member_id") REFERENCES "clinic_memberships"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_roles" ADD CONSTRAINT "clinic_roles_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_roles" ADD CONSTRAINT "clinic_roles_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_events" ADD CONSTRAINT "role_events_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_events" ADD CONSTRAINT "role_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_events" ADD CONSTRAINT "role_events_clinic_id_member_id_fkey" FOREIGN KEY ("clinic_id", "member_id") REFERENCES "clinic_memberships"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Only current grants compete. Historical grants remain available.
CREATE UNIQUE INDEX "one_active_role" ON "clinic_roles" ("member_id", "role")
WHERE "status" = 'ACTIVE';

ALTER TABLE "clinic_roles" ADD CONSTRAINT "consistent_revocation" CHECK (
    ("status" = 'ACTIVE' AND "revoked_at" IS NULL AND "revoked_by" IS NULL)
 OR ("status" = 'REVOKED' AND "revoked_at" IS NOT NULL AND "revoked_by" IS NOT NULL)
);
