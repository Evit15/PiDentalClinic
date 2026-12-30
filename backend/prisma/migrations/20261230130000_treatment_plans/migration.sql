BEGIN;
-- CreateTable
CREATE TABLE "treatment_plans" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "consultation_id" UUID NOT NULL,
    "origin_id" UUID,
    "request_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "treatment_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_revisions" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "title" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "proposed_at" TIMESTAMPTZ(3),
    "superseded_at" TIMESTAMPTZ(3),

    CONSTRAINT "plan_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_decisions" (
    "revision_id" UUID NOT NULL,
    "outcome" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "reason" TEXT,
    "note" TEXT,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_decisions_pkey" PRIMARY KEY ("revision_id")
);

-- CreateTable
CREATE TABLE "plan_phases" (
    "id" UUID NOT NULL,
    "revision_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "instructions" TEXT,

    CONSTRAINT "plan_phases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_items" (
    "id" UUID NOT NULL,
    "phase_id" UUID NOT NULL,
    "logical_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "service_code" TEXT NOT NULL,
    "service_name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "rationale" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "target_date" DATE,

    CONSTRAINT "plan_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_teeth" (
    "item_id" UUID NOT NULL,
    "tooth" INTEGER NOT NULL,
    "surfaces" TEXT[],

    CONSTRAINT "plan_teeth_pkey" PRIMARY KEY ("item_id","tooth")
);

-- CreateTable
CREATE TABLE "plan_diagnoses" (
    "item_id" UUID NOT NULL,
    "encounter_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "plan_diagnoses_pkey" PRIMARY KEY ("item_id","encounter_id","position")
);

-- CreateTable
CREATE TABLE "plan_executions" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PLANNED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "plan_executions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_allocations" (
    "procedure_id" UUID NOT NULL,
    "logical_id" UUID NOT NULL,
    "units" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_allocations_pkey" PRIMARY KEY ("procedure_id")
);

-- CreateTable
CREATE TABLE "plan_events" (
    "plan_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "revision_id" UUID NOT NULL,
    "logical_id" UUID,
    "actor_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "changes" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_events_pkey" PRIMARY KEY ("plan_id","version")
);

-- CreateIndex
CREATE INDEX "treatment_plans_clinic_id_patient_id_doctor_id_author_id_cr_idx" ON "treatment_plans"("clinic_id", "patient_id", "doctor_id", "author_id", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "treatment_plans_author_id_request_id_key" ON "treatment_plans"("author_id", "request_id");

-- CreateIndex
CREATE UNIQUE INDEX "plan_revisions_plan_id_number_key" ON "plan_revisions"("plan_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "plan_phases_revision_id_position_key" ON "plan_phases"("revision_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "plan_items_phase_id_position_key" ON "plan_items"("phase_id", "position");

-- CreateIndex
CREATE INDEX "plan_executions_plan_id_idx" ON "plan_executions"("plan_id");

-- CreateIndex
CREATE INDEX "plan_allocations_logical_id_idx" ON "plan_allocations"("logical_id");

-- AddForeignKey
ALTER TABLE "treatment_plans" ADD CONSTRAINT "treatment_plans_consultation_id_fkey" FOREIGN KEY ("consultation_id") REFERENCES "encounters"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "treatment_plans" ADD CONSTRAINT "treatment_plans_origin_id_fkey" FOREIGN KEY ("origin_id") REFERENCES "encounters"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "plan_revisions" ADD CONSTRAINT "plan_revisions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "treatment_plans"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "plan_decisions" ADD CONSTRAINT "plan_decisions_revision_id_fkey" FOREIGN KEY ("revision_id") REFERENCES "plan_revisions"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "plan_phases" ADD CONSTRAINT "plan_phases_revision_id_fkey" FOREIGN KEY ("revision_id") REFERENCES "plan_revisions"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "plan_items" ADD CONSTRAINT "plan_items_phase_id_fkey" FOREIGN KEY ("phase_id") REFERENCES "plan_phases"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "plan_items" ADD CONSTRAINT "plan_items_logical_id_fkey" FOREIGN KEY ("logical_id") REFERENCES "plan_executions"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "plan_items" ADD CONSTRAINT "plan_items_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "plan_teeth" ADD CONSTRAINT "plan_teeth_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "plan_items"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "plan_diagnoses" ADD CONSTRAINT "plan_diagnoses_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "plan_items"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "plan_diagnoses" ADD CONSTRAINT "plan_diagnoses_encounter_id_position_fkey" FOREIGN KEY ("encounter_id", "position") REFERENCES "diagnoses"("encounter_id", "position") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "plan_executions" ADD CONSTRAINT "plan_executions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "treatment_plans"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "plan_allocations" ADD CONSTRAINT "plan_allocations_procedure_id_fkey" FOREIGN KEY ("procedure_id") REFERENCES "dental_procedures"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "plan_allocations" ADD CONSTRAINT "plan_allocations_logical_id_fkey" FOREIGN KEY ("logical_id") REFERENCES "plan_executions"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "plan_events" ADD CONSTRAINT "plan_events_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "treatment_plans"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;


CREATE UNIQUE INDEX plan_effective ON plan_revisions(plan_id) WHERE status='ACCEPTED';
CREATE UNIQUE INDEX plan_pending ON plan_revisions(plan_id) WHERE status IN ('DRAFT','PROPOSED');
ALTER TABLE treatment_plans ADD CHECK(status IN ('DRAFT','PROPOSED','ACCEPTED','IN_PROGRESS','CANCELLED','COMPLETED','DECLINED'));
ALTER TABLE plan_executions ADD CHECK(status IN ('PLANNED','IN_PROGRESS','DEFERRED','CANCELLED','COMPLETED'));
ALTER TABLE plan_items ADD CHECK(quantity BETWEEN 1 AND 999 AND priority IN ('LOW','NORMAL','HIGH'));
ALTER TABLE plan_allocations ADD CHECK(units BETWEEN 0 AND 999);
ALTER TABLE plan_decisions ADD CHECK(outcome='ACCEPTED' OR (outcome='DECLINED' AND length(trim(reason))>0 AND reason IS NOT NULL));

CREATE FUNCTION plan_protect() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Protected treatment history';
END $$;
CREATE TRIGGER protect_plan_events BEFORE UPDATE OR DELETE ON plan_events FOR EACH ROW EXECUTE FUNCTION plan_protect();
CREATE TRIGGER protect_plan_decisions BEFORE UPDATE OR DELETE ON plan_decisions FOR EACH ROW EXECUTE FUNCTION plan_protect();
CREATE TRIGGER retain_execution BEFORE DELETE ON plan_executions FOR EACH ROW EXECUTE FUNCTION plan_protect();

CREATE FUNCTION plan_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Protected plan'; END IF;
 IF TG_OP='UPDATE' THEN
   IF NEW.status<>OLD.status AND NEW.status<>'CANCELLED' AND NOT (
     (OLD.status='DRAFT' AND NEW.status='PROPOSED') OR
     (OLD.status='PROPOSED' AND NEW.status IN ('ACCEPTED','DECLINED')) OR
     (OLD.status='ACCEPTED' AND NEW.status='IN_PROGRESS') OR
     (OLD.status='IN_PROGRESS' AND NEW.status='COMPLETED')
   ) THEN RAISE EXCEPTION 'Invalid plan transition'; END IF;
   IF (to_jsonb(NEW)-ARRAY['updated_at','version','status']) IS DISTINCT FROM
      (to_jsonb(OLD)-ARRAY['updated_at','version','status']) OR NEW.version<>OLD.version+1
      OR OLD.status IN ('CANCELLED','DECLINED','COMPLETED') THEN RAISE EXCEPTION 'Invalid plan update'; END IF;
 ELSE
   IF NEW.status<>'DRAFT' OR NOT EXISTS (
     SELECT 1 FROM encounters e LEFT JOIN appointments a ON a.id=e.appointment_id
       LEFT JOIN walk_in_arrivals w ON w.id=e.arrival_id
     WHERE e.id=NEW.consultation_id AND (e.clinic_id,e.patient_id,e.doctor_id,e.author_id)=
       (NEW.clinic_id,NEW.patient_id,NEW.doctor_id,NEW.author_id)
       AND (a.status='IN_PROGRESS' OR w.status='IN_PROGRESS')
   ) OR (NEW.origin_id IS NOT NULL AND NOT EXISTS (
     SELECT 1 FROM encounters e WHERE e.id=NEW.origin_id AND (e.clinic_id,e.patient_id,e.doctor_id,e.author_id)=
       (NEW.clinic_id,NEW.patient_id,NEW.doctor_id,NEW.author_id)
   )) THEN RAISE EXCEPTION 'Invalid consultation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER plan_owner_guard BEFORE INSERT OR UPDATE OR DELETE ON treatment_plans FOR EACH ROW EXECUTE FUNCTION plan_owner();

CREATE FUNCTION plan_revision_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Protected revision'; END IF;
 IF TG_OP='INSERT' THEN
   PERFORM id FROM treatment_plans WHERE id=NEW.plan_id FOR UPDATE;
   IF NEW.status='DRAFT' AND NEW.number=(SELECT count(*)+1 FROM plan_revisions WHERE plan_id=NEW.plan_id)
     AND (NEW.number=1 OR NEW.reason IS NOT NULL) THEN RETURN NEW; END IF;
 ELSIF (NEW.id,NEW.plan_id,NEW.number,NEW.created_at,NEW.reason) IS NOT DISTINCT FROM
       (OLD.id,OLD.plan_id,OLD.number,OLD.created_at,OLD.reason) THEN
   IF OLD.status='DRAFT' AND NEW.status IN ('DRAFT','CANCELLED','PROPOSED') AND
      (NEW.status<>'PROPOSED' OR NEW.proposed_at IS NOT NULL) THEN RETURN NEW; END IF;
   IF (OLD.title,OLD.rationale,OLD.proposed_at) IS NOT DISTINCT FROM (NEW.title,NEW.rationale,NEW.proposed_at) THEN
     IF OLD.status='PROPOSED' AND (NEW.status IN ('SUPERSEDED','CANCELLED') OR EXISTS (
       SELECT 1 FROM plan_decisions WHERE revision_id=OLD.id AND outcome=NEW.status
     )) THEN RETURN NEW; END IF;
     IF OLD.status='ACCEPTED' AND NEW.status='SUPERSEDED' AND NEW.superseded_at IS NOT NULL THEN RETURN NEW; END IF;
   END IF;
 END IF;
 RAISE EXCEPTION 'Invalid revision';
END $$;
CREATE TRIGGER plan_revision_write BEFORE INSERT OR UPDATE OR DELETE ON plan_revisions FOR EACH ROW EXECUTE FUNCTION plan_revision_guard();

CREATE FUNCTION plan_decide() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM r.id FROM plan_revisions r JOIN treatment_plans p ON p.id=r.plan_id
 WHERE r.id=NEW.revision_id AND r.status='PROPOSED' AND p.author_id=NEW.actor_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invalid decision'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER plan_decision_write BEFORE INSERT ON plan_decisions FOR EACH ROW EXECUTE FUNCTION plan_decide();

-- Draft saves replace children in dependency order. Updates cannot reparent a frozen row.
CREATE FUNCTION plan_content_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE row_data jsonb; rid uuid; pid uuid;
BEGIN
 IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'Replace draft rows only'; END IF;
 row_data:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 IF TG_TABLE_NAME='plan_phases' THEN rid:=(row_data->>'revision_id')::uuid;
 ELSIF TG_TABLE_NAME='plan_items' THEN
   SELECT revision_id INTO rid FROM plan_phases WHERE id=(row_data->>'phase_id')::uuid;
 ELSE
   SELECT f.revision_id INTO rid FROM plan_phases f JOIN plan_items i ON i.phase_id=f.id WHERE i.id=(row_data->>'item_id')::uuid;
 END IF;
 SELECT plan_id INTO pid FROM plan_revisions WHERE id=rid AND status='DRAFT' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Frozen revision'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF TG_TABLE_NAME='plan_items' THEN
   IF NOT EXISTS(SELECT 1 FROM plan_executions x JOIN treatment_plans p ON p.id=x.plan_id JOIN services s ON s.clinic_id=p.clinic_id
     WHERE x.id=NEW.logical_id AND p.id=pid AND s.id=NEW.service_id)
     OR EXISTS(SELECT 1 FROM plan_items i JOIN plan_phases f ON f.id=i.phase_id WHERE f.revision_id=rid AND i.logical_id=NEW.logical_id)
     THEN RAISE EXCEPTION 'Invalid plan item'; END IF;
 ELSIF TG_TABLE_NAME='plan_diagnoses' THEN
   IF NOT EXISTS(SELECT 1 FROM treatment_plans p JOIN encounters e ON
     (e.clinic_id,e.patient_id,e.doctor_id,e.author_id)=(p.clinic_id,p.patient_id,p.doctor_id,p.author_id)
     WHERE p.id=pid AND e.id=NEW.encounter_id) THEN RAISE EXCEPTION 'Invalid diagnosis scope'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER plan_phase_write BEFORE INSERT OR UPDATE OR DELETE ON plan_phases FOR EACH ROW EXECUTE FUNCTION plan_content_guard();
CREATE TRIGGER plan_item_write BEFORE INSERT OR UPDATE OR DELETE ON plan_items FOR EACH ROW EXECUTE FUNCTION plan_content_guard();
CREATE TRIGGER plan_tooth_write BEFORE INSERT OR UPDATE OR DELETE ON plan_teeth FOR EACH ROW EXECUTE FUNCTION plan_content_guard();
CREATE TRIGGER plan_diagnosis_write BEFORE INSERT OR UPDATE OR DELETE ON plan_diagnoses FOR EACH ROW EXECUTE FUNCTION plan_content_guard();

CREATE FUNCTION plan_allocate() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE qty int;
BEGIN
 IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'Invalid allocation'; END IF;
 IF TG_OP='DELETE' THEN
   PERFORM id FROM plan_executions WHERE id=OLD.logical_id AND status='IN_PROGRESS' FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Protected allocation'; END IF;
   RETURN OLD;
 END IF;
 SELECT i.quantity INTO qty FROM plan_executions x JOIN treatment_plans p ON p.id=x.plan_id
 JOIN plan_revisions r ON r.plan_id=p.id AND r.status='ACCEPTED'
 JOIN plan_phases f ON f.revision_id=r.id JOIN plan_items i ON i.phase_id=f.id AND i.logical_id=x.id
 JOIN encounters e ON (e.clinic_id,e.patient_id,e.doctor_id,e.author_id)=(p.clinic_id,p.patient_id,p.doctor_id,p.author_id)
 JOIN dental_procedures d ON d.encounter_id=e.id AND d.service_id=i.service_id
 WHERE x.id=NEW.logical_id AND x.status='IN_PROGRESS' AND p.status='IN_PROGRESS'
 AND d.id=NEW.procedure_id AND d.status='COMPLETED'
 AND NOT EXISTS (
   (SELECT tooth, ARRAY(SELECT unnest(surfaces) ORDER BY 1) FROM procedure_teeth WHERE procedure_id=d.id
    EXCEPT SELECT tooth, ARRAY(SELECT unnest(surfaces) ORDER BY 1) FROM plan_teeth WHERE item_id=i.id)
   UNION ALL
   (SELECT tooth, ARRAY(SELECT unnest(surfaces) ORDER BY 1) FROM plan_teeth WHERE item_id=i.id
    EXCEPT SELECT tooth, ARRAY(SELECT unnest(surfaces) ORDER BY 1) FROM procedure_teeth WHERE procedure_id=d.id)
 ) FOR UPDATE OF x;
 IF NOT FOUND OR NEW.units+(SELECT coalesce(sum(units),0) FROM plan_allocations WHERE logical_id=NEW.logical_id)>qty
 THEN RAISE EXCEPTION 'Invalid allocation'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER plan_allocate_write BEFORE INSERT OR UPDATE OR DELETE ON plan_allocations FOR EACH ROW EXECUTE FUNCTION plan_allocate();

ALTER TABLE plan_decisions ADD CHECK(method IN ('IN_PERSON','PHONE'));
ALTER TABLE plan_teeth ADD CHECK(
 tooth%10 BETWEEN 1 AND CASE WHEN tooth/10 BETWEEN 1 AND 4 THEN 8 WHEN tooth/10 BETWEEN 5 AND 8 THEN 5 ELSE 0 END
 AND surfaces IS NOT NULL AND surfaces <@ ARRAY['MESIAL','DISTAL','OCCLUSAL','INCISAL','BUCCAL','LINGUAL']
 AND NOT (CASE WHEN tooth%10<=3 THEN 'OCCLUSAL' ELSE 'INCISAL' END = ANY(surfaces))
);

CREATE FUNCTION plan_execution_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE qty int;
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.status<>'PLANNED' OR NEW.version<>1 THEN RAISE EXCEPTION 'Invalid initial execution'; END IF;
   RETURN NEW;
 END IF;
 IF (NEW.id,NEW.plan_id,NEW.created_at) IS DISTINCT FROM (OLD.id,OLD.plan_id,OLD.created_at)
   OR NEW.version<>OLD.version+1 OR OLD.status IN ('CANCELLED','COMPLETED')
   OR NEW.status='PLANNED' OR (NEW.status='COMPLETED' AND OLD.status<>'IN_PROGRESS')
 THEN RAISE EXCEPTION 'Invalid execution transition'; END IF;
 SELECT i.quantity INTO qty FROM treatment_plans p JOIN plan_revisions r ON r.plan_id=p.id
 JOIN plan_phases f ON f.revision_id=r.id JOIN plan_items i ON i.phase_id=f.id
 WHERE p.id=NEW.plan_id AND r.status='ACCEPTED' AND p.status IN ('ACCEPTED','IN_PROGRESS')
 AND i.logical_id=NEW.id FOR UPDATE OF p;
 IF NOT FOUND OR (NEW.status='COMPLETED' AND qty<>(SELECT coalesce(sum(units),0) FROM plan_allocations WHERE logical_id=NEW.id))
 THEN RAISE EXCEPTION 'Missing effective scope or evidence'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER plan_execution_write BEFORE INSERT OR UPDATE ON plan_executions FOR EACH ROW EXECUTE FUNCTION plan_execution_guard();

CREATE FUNCTION plan_event_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM treatment_plans p JOIN plan_revisions r ON r.plan_id=p.id
   WHERE p.id=NEW.plan_id AND p.version=NEW.version AND p.author_id=NEW.actor_id AND r.id=NEW.revision_id)
   OR (NEW.logical_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM plan_executions WHERE id=NEW.logical_id AND plan_id=NEW.plan_id))
 THEN RAISE EXCEPTION 'Invalid plan audit scope'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER plan_event_write BEFORE INSERT ON plan_events FOR EACH ROW EXECUTE FUNCTION plan_event_guard();

COMMIT;
