BEGIN;
-- Absent policy and an explicit false both mean optional local MFA.
CREATE TABLE local_policies (
  "clinicId" UUID PRIMARY KEY REFERENCES clinics(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "forceLocalMfa" BOOLEAN NOT NULL DEFAULT false
);

-- CreateTable
CREATE TABLE "staff_credentials" (
    "id" UUID NOT NULL,
    "username" TEXT NOT NULL,
    "confirmOwner" BOOLEAN NOT NULL DEFAULT false,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "temporaryUntil" TIMESTAMPTZ(3),
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "activatedAt" TIMESTAMPTZ(3),
    "clinicId" UUID NOT NULL,
    "userId" UUID,
    "issuerId" UUID,
    "intendedRole" "Role" NOT NULL,
    "encryptedTotp" BYTEA,
    "lastStep" BIGINT,

    CONSTRAINT "staff_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recovery_codes" (
    "digest" TEXT NOT NULL,
    "credentialId" UUID NOT NULL,

    CONSTRAINT "recovery_codes_pkey" PRIMARY KEY ("digest")
);

-- CreateTable
CREATE TABLE "web_sessions" (
    "digest" TEXT NOT NULL,
    "credentialId" UUID NOT NULL,
    "started" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seen" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verified" TIMESTAMPTZ(3),
    "enrollment" BYTEA,
    "enrollmentUntil" TIMESTAMPTZ(3),
    "linkStarted" TIMESTAMPTZ(3),
    "linkNonce" TEXT,

    CONSTRAINT "web_sessions_pkey" PRIMARY KEY ("digest")
);

-- CreateTable
CREATE TABLE "security_events" (
    "id" UUID NOT NULL,
    "time" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clinicId" UUID,
    "actorId" UUID,
    "targetId" UUID,
    "action" TEXT NOT NULL,
    "success" BOOLEAN NOT NULL,
    "reason" TEXT,

    CONSTRAINT "security_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_throttle" (
    "key" TEXT NOT NULL,
    "until" TIMESTAMPTZ(3) NOT NULL,
    "attempts" INTEGER NOT NULL,

    CONSTRAINT "auth_throttle_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "staff_credentials_username_key" ON "staff_credentials"("username");

-- CreateIndex
CREATE UNIQUE INDEX "staff_credentials_userId_key" ON "staff_credentials"("userId");

-- CreateIndex
CREATE INDEX "staff_credentials_clinicId_idx" ON "staff_credentials"("clinicId");

-- CreateIndex
CREATE INDEX "recovery_codes_credentialId_idx" ON "recovery_codes"("credentialId");

-- CreateIndex
CREATE INDEX "web_sessions_credentialId_idx" ON "web_sessions"("credentialId");

-- CreateIndex
CREATE INDEX "web_sessions_seen_idx" ON "web_sessions"("seen");

-- CreateIndex
CREATE INDEX "security_events_clinicId_time_idx" ON "security_events"("clinicId", "time");

-- CreateIndex
CREATE INDEX "auth_throttle_until_idx" ON "auth_throttle"("until");

-- AddForeignKey
ALTER TABLE "staff_credentials" ADD CONSTRAINT "staff_credentials_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_credentials" ADD CONSTRAINT "staff_credentials_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_credentials" ADD CONSTRAINT "staff_credentials_issuerId_fkey" FOREIGN KEY ("issuerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recovery_codes" ADD CONSTRAINT "recovery_codes_credentialId_fkey" FOREIGN KEY ("credentialId") REFERENCES "staff_credentials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "web_sessions" ADD CONSTRAINT "web_sessions_credentialId_fkey" FOREIGN KEY ("credentialId") REFERENCES "staff_credentials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_events" ADD CONSTRAINT "security_events_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_events" ADD CONSTRAINT "security_events_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_events" ADD CONSTRAINT "security_events_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "staff_credentials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE staff_credentials
 ADD CONSTRAINT normalized_username CHECK (username ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
 ADD CONSTRAINT staff_only CHECK ("intendedRole" <> 'PATIENT'),
 ADD CONSTRAINT activated_owner CHECK ("activatedAt" IS NULL OR "userId" IS NOT NULL),
 ADD CONSTRAINT operator_admin CHECK ("issuerId" IS NOT NULL OR "intendedRole" = 'ADMIN'),
 ADD CONSTRAINT paired_factor CHECK (("encryptedTotp" IS NULL) = ("lastStep" IS NULL));
CREATE UNIQUE INDEX initial_admin_once ON staff_credentials ("clinicId") WHERE "issuerId" IS NULL;
CREATE FUNCTION protect_security_events() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Immutable security event';
END;
$$;
CREATE TRIGGER security_events_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON security_events
FOR EACH STATEMENT EXECUTE FUNCTION protect_security_events();
ALTER TABLE staff_credentials ADD COLUMN "pausedRoles" "Role"[] DEFAULT ARRAY[]::"Role"[];
COMMIT;
