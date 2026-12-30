-- CreateEnum
CREATE TYPE "ProcedureStatus" AS ENUM ('DRAFT', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "dental_procedures" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "encounter_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "service_code_snapshot" TEXT NOT NULL,
    "service_name_snapshot" TEXT NOT NULL,
    "status" "ProcedureStatus" NOT NULL DEFAULT 'DRAFT',
    "clinical_notes" TEXT,
    "outcome_notes" TEXT,
    "cancellation_reason" TEXT,
    "explanation" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "started_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "dental_procedures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "procedure_teeth" (
    "procedure_id" UUID NOT NULL,
    "tooth" INTEGER NOT NULL,
    "surfaces" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "procedure_teeth_pkey" PRIMARY KEY ("procedure_id","tooth")
);

-- CreateTable
CREATE TABLE "procedure_diagnoses" (
    "encounter_id" UUID NOT NULL,
    "procedure_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "procedure_diagnoses_pkey" PRIMARY KEY ("procedure_id","position")
);

-- CreateTable
CREATE TABLE "procedure_events" (
    "id" UUID NOT NULL,
    "encounter_id" UUID NOT NULL,
    "procedure_id" UUID NOT NULL,
    "addition_id" UUID,
    "submission_id" UUID,
    "fingerprint" TEXT,
    "action" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "ProcedureStatus" NOT NULL,
    "changes" TEXT[],
    "service_code" TEXT NOT NULL,
    "service_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "procedure_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "dental_procedures_clinic_id_service_id_idx" ON "dental_procedures"("clinic_id", "service_id");

-- CreateIndex
CREATE UNIQUE INDEX "dental_procedures_encounter_id_id_key" ON "dental_procedures"("encounter_id", "id");

-- CreateIndex
CREATE INDEX "procedure_diagnoses_encounter_id_position_idx" ON "procedure_diagnoses"("encounter_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "procedure_events_addition_id_key" ON "procedure_events"("addition_id");

-- CreateIndex
CREATE INDEX "procedure_events_procedure_id_version_idx" ON "procedure_events"("procedure_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "procedure_events_encounter_id_submission_id_key" ON "procedure_events"("encounter_id", "submission_id");

-- CreateIndex
CREATE UNIQUE INDEX "addenda_encounter_id_id_key" ON "addenda"("encounter_id", "id");

-- AddForeignKey
ALTER TABLE "dental_procedures" ADD CONSTRAINT "dental_procedures_clinic_id_encounter_id_author_id_fkey" FOREIGN KEY ("clinic_id", "encounter_id", "author_id") REFERENCES "encounters"("clinic_id", "id", "author_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "dental_procedures" ADD CONSTRAINT "dental_procedures_clinic_id_service_id_fkey" FOREIGN KEY ("clinic_id", "service_id") REFERENCES "services"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "procedure_teeth" ADD CONSTRAINT "procedure_teeth_procedure_id_fkey" FOREIGN KEY ("procedure_id") REFERENCES "dental_procedures"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "procedure_diagnoses" ADD CONSTRAINT "procedure_diagnoses_encounter_id_procedure_id_fkey" FOREIGN KEY ("encounter_id", "procedure_id") REFERENCES "dental_procedures"("encounter_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "procedure_diagnoses" ADD CONSTRAINT "procedure_diagnoses_encounter_id_position_fkey" FOREIGN KEY ("encounter_id", "position") REFERENCES "diagnoses"("encounter_id", "position") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "procedure_events" ADD CONSTRAINT "procedure_events_encounter_id_procedure_id_fkey" FOREIGN KEY ("encounter_id", "procedure_id") REFERENCES "dental_procedures"("encounter_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "procedure_events" ADD CONSTRAINT "procedure_events_encounter_id_addition_id_fkey" FOREIGN KEY ("encounter_id", "addition_id") REFERENCES "addenda"("encounter_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE dental_procedures
 ADD CHECK (version>0),
 ADD CHECK ((status='COMPLETED')=(completed_at IS NOT NULL)),
 ADD CHECK ((status='CANCELLED')=(cancelled_at IS NOT NULL)),
 ADD CHECK ((status='CANCELLED')=(cancellation_reason IS NOT NULL)),
 ADD CHECK (cancellation_reason IN ('PATIENT_DECLINED','CLINICAL_DECISION','DOCUMENTATION_ERROR','OTHER')),
 ADD CHECK (status='CANCELLED' OR explanation IS NULL),
 ADD CHECK (status='CANCELLED' OR (status='DRAFT')=(started_at IS NULL)),
 ADD CHECK (started_at<=coalesce(completed_at,cancelled_at));
ALTER TABLE procedure_teeth
 ADD CHECK (tooth/10 BETWEEN 1 AND 8 AND tooth%10 BETWEEN 1 AND CASE WHEN tooth<50 THEN 8 ELSE 5 END),
 ADD CHECK (surfaces <@ ARRAY['MESIAL','DISTAL','OCCLUSAL','INCISAL','BUCCAL','LINGUAL']
  AND NOT (CASE WHEN tooth%10<=3 THEN 'OCCLUSAL' ELSE 'INCISAL' END = ANY(surfaces)));
ALTER TABLE procedure_events ADD CHECK ((addition_id IS NOT NULL)=(action='APPEND'));

-- Serialize both direct SQL and API edits with parent signing.
CREATE FUNCTION guard_procedure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Protected procedure'; END IF;
 IF TG_OP='UPDATE' AND (
   (OLD.id,OLD.encounter_id,OLD.clinic_id,OLD.author_id,OLD.created_at)
   IS DISTINCT FROM (NEW.id,NEW.encounter_id,NEW.clinic_id,NEW.author_id,NEW.created_at)
   OR OLD.status='CANCELLED' OR NEW.version<>OLD.version+1
   OR (OLD.status='COMPLETED' AND NEW.status<>'COMPLETED')
   OR (OLD.status='IN_PROGRESS' AND NEW.status='DRAFT')
   OR (OLD.status<>'DRAFT' AND NEW.service_id<>OLD.service_id)
   OR (NEW.service_id=OLD.service_id AND (NEW.service_name,NEW.service_code) IS DISTINCT FROM (OLD.service_name,OLD.service_code))
 ) THEN RAISE EXCEPTION 'Invalid procedure change'; END IF;
 PERFORM id FROM encounters WHERE id=NEW.encounter_id AND status='DRAFT' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Protected encounter'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_procedure BEFORE INSERT OR UPDATE OR DELETE ON dental_procedures
 FOR EACH ROW EXECUTE FUNCTION guard_procedure();

CREATE FUNCTION guard_procedure_link() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'Replace procedure links atomically'; END IF;
 PERFORM e.id FROM encounters e JOIN dental_procedures p ON p.encounter_id=e.id
 WHERE p.id=coalesce(NEW.procedure_id,OLD.procedure_id) AND e.status='DRAFT' AND p.status<>'CANCELLED'
 FOR UPDATE OF e,p;
 IF NOT FOUND THEN RAISE EXCEPTION 'Protected procedure links'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF TG_TABLE_NAME='procedure_teeth' THEN
  IF cardinality(NEW.surfaces)<>(SELECT count(DISTINCT s) FROM unnest(NEW.surfaces) s)
  THEN RAISE EXCEPTION 'Duplicate surface'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_procedure_teeth BEFORE INSERT OR UPDATE OR DELETE ON procedure_teeth
 FOR EACH ROW EXECUTE FUNCTION guard_procedure_link();
CREATE TRIGGER protect_procedure_diagnoses BEFORE INSERT OR UPDATE OR DELETE ON procedure_diagnoses
 FOR EACH ROW EXECUTE FUNCTION guard_procedure_link();

CREATE FUNCTION guard_procedure_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Protected procedure event'; END IF;
 PERFORM id FROM encounters WHERE id=NEW.encounter_id AND (status='SIGNED')=(NEW.action='APPEND') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invalid procedure event'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_procedure_events BEFORE INSERT OR UPDATE OR DELETE ON procedure_events
 FOR EACH ROW EXECUTE FUNCTION guard_procedure_event();

CREATE FUNCTION check_procedure_resolution() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status='SIGNED' AND EXISTS (SELECT FROM dental_procedures WHERE encounter_id=NEW.id AND status IN ('DRAFT','IN_PROGRESS'))
 THEN RAISE EXCEPTION 'Unresolved procedure'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER require_resolved_procedures BEFORE UPDATE OF status ON encounters
 FOR EACH ROW EXECUTE FUNCTION check_procedure_resolution();
