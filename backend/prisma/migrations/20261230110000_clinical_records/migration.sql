-- CreateEnum
CREATE TYPE "ClinicalStatus" AS ENUM ('DRAFT', 'SIGNED');

-- CreateTable
CREATE TABLE "encounters" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "appointment_id" UUID,
    "arrival_id" UUID,
    "author_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "signed_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "ClinicalStatus" NOT NULL DEFAULT 'DRAFT',
    "allergy_status" TEXT,
    "allergy_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "dentition" TEXT NOT NULL DEFAULT 'PERMANENT',
    "conditions" TEXT,
    "history" TEXT,
    "medication" TEXT,
    "precautions" TEXT,
    "historyNotes" TEXT,
    "complaint" TEXT,
    "illness" TEXT,
    "extraoral" TEXT,
    "intraoral" TEXT,
    "dental" TEXT,
    "periodontal" TEXT,
    "assessment" TEXT,
    "recommendations" TEXT,
    "followUp" TEXT,
    "notes" TEXT,

    CONSTRAINT "encounters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "allergies" (
    "encounter_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "substance" TEXT NOT NULL,
    "reaction" TEXT,

    CONSTRAINT "allergies_pkey" PRIMARY KEY ("encounter_id","position")
);

-- CreateTable
CREATE TABLE "findings" (
    "encounter_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "tooth" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "surface" TEXT,
    "grade" TEXT,
    "notes" TEXT,

    CONSTRAINT "findings_pkey" PRIMARY KEY ("encounter_id","position")
);

-- CreateTable
CREATE TABLE "diagnoses" (
    "encounter_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "tooth" INTEGER,
    "code" TEXT,
    "notes" TEXT,
    "uncertain" BOOLEAN NOT NULL,

    CONSTRAINT "diagnoses_pkey" PRIMARY KEY ("encounter_id","position")
);

-- CreateTable
CREATE TABLE "addenda" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "encounter_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,

    CONSTRAINT "addenda_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_events" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "encounter_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "action" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "additionId" UUID,

    CONSTRAINT "clinical_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "encounters_appointment_id_key" ON "encounters"("appointment_id");

-- CreateIndex
CREATE UNIQUE INDEX "encounters_arrival_id_key" ON "encounters"("arrival_id");

-- CreateIndex
CREATE INDEX "encounters_clinic_id_patient_id_signed_at_idx" ON "encounters"("clinic_id", "patient_id", "signed_at");

-- CreateIndex
CREATE UNIQUE INDEX "encounters_clinic_id_id_author_id_key" ON "encounters"("clinic_id", "id", "author_id");

-- CreateIndex
CREATE INDEX "addenda_clinic_id_encounter_id_created_at_idx" ON "addenda"("clinic_id", "encounter_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "addenda_encounter_id_sequence_key" ON "addenda"("encounter_id", "sequence");

-- CreateIndex
CREATE INDEX "clinical_events_clinic_id_encounter_id_created_at_idx" ON "clinical_events"("clinic_id", "encounter_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_clinic_id_id_patient_id_doctor_id_key" ON "appointments"("clinic_id", "id", "patient_id", "doctor_id");

-- CreateIndex
CREATE UNIQUE INDEX "walk_in_arrivals_clinic_id_id_patient_id_doctor_id_key" ON "walk_in_arrivals"("clinic_id", "id", "patient_id", "doctor_id");

-- AddForeignKey
ALTER TABLE "encounters" ADD CONSTRAINT "encounters_clinic_id_appointment_id_patient_id_doctor_id_fkey" FOREIGN KEY ("clinic_id", "appointment_id", "patient_id", "doctor_id") REFERENCES "appointments"("clinic_id", "id", "patient_id", "doctor_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "encounters" ADD CONSTRAINT "encounters_clinic_id_arrival_id_patient_id_doctor_id_fkey" FOREIGN KEY ("clinic_id", "arrival_id", "patient_id", "doctor_id") REFERENCES "walk_in_arrivals"("clinic_id", "id", "patient_id", "doctor_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "encounters" ADD CONSTRAINT "encounters_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "allergies" ADD CONSTRAINT "allergies_encounter_id_fkey" FOREIGN KEY ("encounter_id") REFERENCES "encounters"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "findings" ADD CONSTRAINT "findings_encounter_id_fkey" FOREIGN KEY ("encounter_id") REFERENCES "encounters"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "diagnoses" ADD CONSTRAINT "diagnoses_encounter_id_fkey" FOREIGN KEY ("encounter_id") REFERENCES "encounters"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "addenda" ADD CONSTRAINT "addenda_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "addenda" ADD CONSTRAINT "addenda_clinic_id_encounter_id_author_id_fkey" FOREIGN KEY ("clinic_id", "encounter_id", "author_id") REFERENCES "encounters"("clinic_id", "id", "author_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "clinical_events" ADD CONSTRAINT "clinical_events_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "clinical_events" ADD CONSTRAINT "clinical_events_clinic_id_encounter_id_author_id_fkey" FOREIGN KEY ("clinic_id", "encounter_id", "author_id") REFERENCES "encounters"("clinic_id", "id", "author_id") ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE encounters ADD CHECK (num_nonnulls(appointment_id, arrival_id)=1),
 ADD CHECK ((status='SIGNED')=(signed_at IS NOT NULL)),
 ADD CHECK (version>0);
ALTER TABLE addenda ADD CHECK (btrim(reason)<>'' AND btrim(content)<>'');
ALTER TABLE findings ADD CHECK (tooth/10 BETWEEN 1 AND 8 AND tooth%10 BETWEEN 1 AND CASE WHEN tooth<50 THEN 8 ELSE 5 END);
ALTER TABLE diagnoses ADD CHECK (tooth/10 BETWEEN 1 AND 8 AND tooth%10 BETWEEN 1 AND CASE WHEN tooth<50 THEN 8 ELSE 5 END);

CREATE FUNCTION guard_encounter() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' OR OLD.status='SIGNED' OR
   (NEW.id,NEW.clinic_id,NEW.patient_id,NEW.doctor_id,NEW.appointment_id,NEW.arrival_id,NEW.author_id,NEW.created_at)
   IS DISTINCT FROM
   (OLD.id,OLD.clinic_id,OLD.patient_id,OLD.doctor_id,OLD.appointment_id,OLD.arrival_id,OLD.author_id,OLD.created_at)
 THEN RAISE EXCEPTION 'Protected encounter'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_encounter BEFORE UPDATE OR DELETE ON encounters FOR EACH ROW EXECUTE FUNCTION guard_encounter();

-- Serialize child writes with signing, including direct SQL. Never reparent.
CREATE FUNCTION guard_clinical_child() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE state "ClinicalStatus";
BEGIN
 IF TG_OP='UPDATE' AND OLD.encounter_id<>NEW.encounter_id THEN RAISE EXCEPTION 'Invalid parent'; END IF;
 SELECT status INTO state FROM encounters WHERE id=COALESCE(NEW.encounter_id,OLD.encounter_id) FOR UPDATE;
 IF TG_TABLE_NAME='clinical_events' AND TG_OP='INSERT' THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='addenda' THEN
   IF TG_OP='INSERT' AND state='SIGNED' THEN RETURN NEW; END IF;
 ELSIF TG_TABLE_NAME<>'clinical_events' AND state='DRAFT' THEN
   IF TG_OP='DELETE' THEN RETURN OLD; END IF;
   RETURN NEW;
 END IF;
 RAISE EXCEPTION 'Protected clinical content';
END $$;
CREATE TRIGGER protect_allergies BEFORE INSERT OR UPDATE OR DELETE ON allergies FOR EACH ROW EXECUTE FUNCTION guard_clinical_child();
CREATE TRIGGER protect_findings BEFORE INSERT OR UPDATE OR DELETE ON findings FOR EACH ROW EXECUTE FUNCTION guard_clinical_child();
CREATE TRIGGER protect_diagnoses BEFORE INSERT OR UPDATE OR DELETE ON diagnoses FOR EACH ROW EXECUTE FUNCTION guard_clinical_child();
CREATE TRIGGER protect_clinical_events BEFORE INSERT OR UPDATE OR DELETE ON clinical_events FOR EACH ROW EXECUTE FUNCTION guard_clinical_child();
CREATE TRIGGER protect_addenda BEFORE INSERT OR UPDATE OR DELETE ON addenda FOR EACH ROW EXECUTE FUNCTION guard_clinical_child();
