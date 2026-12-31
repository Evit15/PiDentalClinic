BEGIN;
-- CreateTable
CREATE TABLE "invoice_counters" (
    "clinic_id" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "last" INTEGER NOT NULL,

    CONSTRAINT "invoice_counters_pkey" PRIMARY KEY ("clinic_id","year")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "plan_id" UUID,
    "replacement_for" UUID,
    "number" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'VND',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "patient_code" TEXT,
    "patient_name" TEXT,
    "subtotal" BIGINT NOT NULL DEFAULT 0,
    "line_discount" BIGINT NOT NULL DEFAULT 0,
    "discount_kind" TEXT NOT NULL DEFAULT 'NONE',
    "discount_value" BIGINT NOT NULL DEFAULT 0,
    "invoice_discount" BIGINT NOT NULL DEFAULT 0,
    "total_discount" BIGINT NOT NULL DEFAULT 0,
    "total" BIGINT NOT NULL DEFAULT 0,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "issued_by" UUID,
    "issued_at" TIMESTAMPTZ(3),
    "cancelled_by" UUID,
    "cancelled_at" TIMESTAMPTZ(3),
    "reason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_items" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "procedure_id" UUID,
    "source" TEXT NOT NULL,
    "service_code" TEXT NOT NULL,
    "service_name" TEXT NOT NULL,
    "price_source" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price" BIGINT NOT NULL,
    "gross" BIGINT NOT NULL,
    "discount_kind" TEXT NOT NULL,
    "discount_value" BIGINT NOT NULL,
    "reduction" BIGINT NOT NULL,
    "net" BIGINT NOT NULL,
    "position" INTEGER NOT NULL,
    "released" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "invoice_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_events" (
    "clinic_id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fingerprint" TEXT NOT NULL,
    "changes" JSONB NOT NULL,
    "reason" TEXT,

    CONSTRAINT "invoice_events_pkey" PRIMARY KEY ("clinic_id","request_id")
);

-- CreateIndex
CREATE INDEX "invoices_clinic_id_patient_id_created_at_id_idx" ON "invoices"("clinic_id", "patient_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "invoices_clinic_id_created_at_id_idx" ON "invoices"("clinic_id", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_clinic_id_number_key" ON "invoices"("clinic_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_clinic_id_id_key" ON "invoices"("clinic_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_items_invoice_id_position_key" ON "invoice_items"("invoice_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_events_invoice_id_version_key" ON "invoice_events"("invoice_id", "version");

-- AddForeignKey
ALTER TABLE "invoice_counters" ADD CONSTRAINT "invoice_counters_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_clinic_id_patient_id_fkey" FOREIGN KEY ("clinic_id", "patient_id") REFERENCES "patients"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "treatment_plans"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_replacement_for_fkey" FOREIGN KEY ("replacement_for") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_clinic_id_invoice_id_fkey" FOREIGN KEY ("clinic_id", "invoice_id") REFERENCES "invoices"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_clinic_id_service_id_fkey" FOREIGN KEY ("clinic_id", "service_id") REFERENCES "services"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_procedure_id_fkey" FOREIGN KEY ("procedure_id") REFERENCES "dental_procedures"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invoice_events" ADD CONSTRAINT "invoice_events_clinic_id_invoice_id_fkey" FOREIGN KEY ("clinic_id", "invoice_id") REFERENCES "invoices"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


CREATE UNIQUE INDEX invoice_reservation ON invoice_items(procedure_id)
 WHERE procedure_id IS NOT NULL AND NOT released;
CREATE UNIQUE INDEX active_replacement ON invoices(replacement_for)
 WHERE replacement_for IS NOT NULL AND status <> 'CANCELLED';

CREATE FUNCTION billing_discount(base bigint, kind text, val bigint, result bigint)
RETURNS boolean IMMUTABLE STRICT LANGUAGE sql AS $$
 SELECT val >= 0 AND base >= 0 AND CASE kind
 WHEN 'NONE' THEN val=0 AND result=0
 WHEN 'FIXED' THEN val<=base AND result=val
 WHEN 'BPS' THEN val<=10000 AND result=div(base::numeric*val+5000,10000)
 ELSE false END
$$;

ALTER TABLE invoice_counters ADD CHECK (last BETWEEN 1 AND 999999);
ALTER TABLE invoices ADD CHECK (
 currency='VND' AND version>0 AND subtotal BETWEEN 0 AND 999999999999999999
 AND line_discount BETWEEN 0 AND subtotal
 AND billing_discount(subtotal-line_discount,discount_kind,discount_value,invoice_discount)
 AND total_discount=line_discount+invoice_discount AND total=subtotal-total_discount
 AND status IN ('DRAFT','ISSUED','CANCELLED')
 AND (status='CANCELLED')=(cancelled_at IS NOT NULL)
 AND (status='CANCELLED')=(cancelled_by IS NOT NULL)
 AND (status='CANCELLED')=(reason IS NOT NULL) AND (reason IS NULL OR btrim(reason)<>'')
 AND (status='CANCELLED' OR (status='ISSUED')=(number IS NOT NULL))
 AND (number IS NOT NULL)=(issued_at IS NOT NULL)
 AND (number IS NOT NULL)=(issued_by IS NOT NULL)
 AND (number IS NOT NULL)=(patient_code IS NOT NULL)
 AND (number IS NOT NULL)=(patient_name IS NOT NULL)
 AND (number IS NULL OR (number ~ '^INV-[0-9]{4}-[0-9]{6}$'
 AND split_part(number,'-',2)=to_char(issued_at AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY')))
);
ALTER TABLE invoice_items ADD CHECK (
 quantity BETWEEN 1 AND 999999 AND unit_price BETWEEN 0 AND 999999999999
 AND gross=quantity*unit_price AND net=gross-reduction
 AND billing_discount(gross,discount_kind,discount_value,reduction)
 AND price_source IN ('CATALOG','REFRESH','OVERRIDE')
 AND ((procedure_id IS NULL AND source='MANUAL_SERVICE')
 OR (procedure_id IS NOT NULL AND source='PROCEDURE' AND quantity=1))
);

CREATE FUNCTION billing_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' OR TG_TABLE_NAME='invoice_events' THEN
   RAISE EXCEPTION 'immutable billing history';
 END IF;
 IF TG_OP='INSERT' THEN
   IF NEW.status<>'DRAFT' OR NEW.version<>1 OR
    (NEW.replacement_for IS NOT NULL AND NOT EXISTS (
     SELECT FROM invoices WHERE id=NEW.replacement_for AND clinic_id=NEW.clinic_id
     AND patient_id=NEW.patient_id AND status='CANCELLED'))
    THEN RAISE EXCEPTION 'invalid draft'; END IF;
 ELSE
   IF OLD.status='CANCELLED' OR NEW.version<>OLD.version+1 OR
    (NEW.id,NEW.clinic_id,NEW.patient_id,NEW.replacement_for,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM (OLD.id,OLD.clinic_id,OLD.patient_id,OLD.replacement_for,OLD.created_by,OLD.created_at)
    THEN RAISE EXCEPTION 'invalid invoice update'; END IF;
   IF NEW.status='ISSUED' AND (
     (to_jsonb(NEW)-ARRAY['version','updated_at','updated_by','status','issued_at','issued_by','number','patient_code','patient_name'])
     IS DISTINCT FROM
     (to_jsonb(OLD)-ARRAY['version','updated_at','updated_by','status','issued_at','issued_by','number','patient_code','patient_name'])
     OR NOT EXISTS (SELECT FROM invoice_counters WHERE clinic_id=NEW.clinic_id
       AND NEW.number='INV-'||year||'-'||lpad(last::text,6,'0') AND xmin=pg_current_xact_id()::xid))
     THEN RAISE EXCEPTION 'invalid issuance'; END IF;
   IF OLD.status='ISSUED' OR NEW.status='CANCELLED' THEN
    IF NEW.status<>'CANCELLED' OR
     (to_jsonb(NEW)-ARRAY['version','updated_at','updated_by','status','cancelled_at','cancelled_by','reason'])
     IS DISTINCT FROM
     (to_jsonb(OLD)-ARRAY['version','updated_at','updated_by','status','cancelled_at','cancelled_by','reason'])
     THEN RAISE EXCEPTION 'frozen invoice'; END IF;
   END IF;
 END IF;
 IF NEW.plan_id IS NOT NULL AND NOT EXISTS (SELECT FROM treatment_plans
 WHERE id=NEW.plan_id AND patient_id=NEW.patient_id AND clinic_id=NEW.clinic_id)
 THEN RAISE EXCEPTION 'invalid reference'; END IF;
 IF NEW.status='ISSUED' AND NOT EXISTS (SELECT FROM patients WHERE id=NEW.patient_id
 AND patient_code=NEW.patient_code AND full_name=NEW.patient_name)
 THEN RAISE EXCEPTION 'invalid identity'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER invoice_guard BEFORE INSERT OR UPDATE OR DELETE ON invoices
 FOR EACH ROW EXECUTE FUNCTION billing_guard();
CREATE TRIGGER invoice_event_guard BEFORE UPDATE OR DELETE ON invoice_events
 FOR EACH ROW EXECUTE FUNCTION billing_guard();

CREATE FUNCTION billing_item_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent invoices;
BEGIN
 SELECT * INTO STRICT parent FROM invoices WHERE id=coalesce(NEW.invoice_id,OLD.invoice_id) FOR UPDATE;
 IF TG_OP='UPDATE' AND (NEW.invoice_id,NEW.id,NEW.service_id,NEW.procedure_id,NEW.service_code,NEW.service_name)
 IS DISTINCT FROM (OLD.invoice_id,OLD.id,OLD.service_id,OLD.procedure_id,OLD.service_code,OLD.service_name)
 THEN RAISE EXCEPTION 'invalid item update'; END IF;
 IF parent.status='CANCELLED' AND TG_OP='UPDATE' AND NEW.released AND NOT OLD.released
 AND to_jsonb(NEW)-'released'=to_jsonb(OLD)-'released' THEN RETURN NEW; END IF;
 IF parent.status<>'DRAFT' OR NEW.released THEN RAISE EXCEPTION 'frozen items'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF NEW.procedure_id IS NOT NULL AND NOT EXISTS (
 SELECT FROM dental_procedures p JOIN encounters e ON e.id=p.encounter_id
 WHERE p.id=NEW.procedure_id AND p.status='COMPLETED' AND p.service_id=NEW.service_id
 AND p.clinic_id=parent.clinic_id AND e.patient_id=parent.patient_id
 AND p.service_code_snapshot=NEW.service_code AND p.service_name_snapshot=NEW.service_name)
 THEN RAISE EXCEPTION 'ineligible procedure'; END IF;
 IF TG_OP='INSERT' AND NEW.procedure_id IS NULL AND NOT EXISTS (
 SELECT FROM services s JOIN service_categories c ON c.id=s.category_id
 WHERE s.id=NEW.service_id AND s.status='ACTIVE' AND c.status='ACTIVE'
 AND s.service_code=NEW.service_code AND s.name=NEW.service_name)
 THEN RAISE EXCEPTION 'ineligible service'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER invoice_item_guard BEFORE INSERT OR UPDATE OR DELETE ON invoice_items
 FOR EACH ROW EXECUTE FUNCTION billing_item_guard();

CREATE FUNCTION billing_consistency() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent invoices;
BEGIN
 IF TG_TABLE_NAME='invoices' THEN parent:=NEW;
 ELSE SELECT * INTO STRICT parent FROM invoices WHERE id=coalesce(NEW.invoice_id,OLD.invoice_id); END IF;
 IF NOT EXISTS (SELECT FROM invoice_events WHERE invoice_id=parent.id AND version=parent.version
 AND actor_id=parent.updated_by AND xmin=pg_current_xact_id()::xid) OR NOT EXISTS (
 SELECT FROM invoice_items WHERE invoice_id=parent.id
 HAVING coalesce(sum(gross),0)=parent.subtotal AND coalesce(sum(reduction),0)=parent.line_discount
 AND count(*) FILTER (WHERE released<>(parent.status='CANCELLED'))=0
 AND (parent.number IS NULL OR count(*)>0))
 THEN RAISE EXCEPTION 'inconsistent billing record'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER invoice_consistency AFTER INSERT OR UPDATE ON invoices
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION billing_consistency();
CREATE CONSTRAINT TRIGGER item_consistency AFTER INSERT OR UPDATE OR DELETE ON invoice_items
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION billing_consistency();
CREATE FUNCTION billing_event_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS (SELECT FROM invoices WHERE id=NEW.invoice_id AND version=NEW.version
   AND updated_by=NEW.actor_id AND xmin=pg_current_xact_id()::xid)
   OR (NEW.kind IN ('CANCEL','REFRESH','OVERRIDE','DISCOUNT') AND coalesce(btrim(NEW.reason),'')='')
   OR NOT EXISTS (SELECT FROM clinic_memberships m JOIN clinic_roles r ON r.member_id=m.id
     JOIN users u ON u.id=m.user_id
     WHERE m.clinic_id=NEW.clinic_id AND m.user_id=NEW.actor_id AND m.status='ACTIVE'
       AND u.status='ACTIVE' AND r.status='ACTIVE' AND (r.role='ADMIN' OR
       (r.role='RECEPTIONIST' AND NEW.kind NOT IN ('REFRESH','OVERRIDE','DISCOUNT','REPLACE')
       AND NOT (NEW.kind='CANCEL' AND EXISTS (SELECT FROM invoices WHERE id=NEW.invoice_id AND number IS NOT NULL)))))
 THEN RAISE EXCEPTION 'invalid billing event'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER invoice_event_check BEFORE INSERT ON invoice_events
 FOR EACH ROW EXECUTE FUNCTION billing_event_check();

CREATE FUNCTION billing_sequence_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' OR (TG_OP='INSERT' AND NEW.last<>1)
 OR (TG_OP='UPDATE' AND (NEW.clinic_id<>OLD.clinic_id OR NEW.year<>OLD.year OR NEW.last<>OLD.last+1))
 THEN RAISE EXCEPTION 'invalid sequence'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER invoice_sequence_guard BEFORE INSERT OR UPDATE OR DELETE ON invoice_counters
 FOR EACH ROW EXECUTE FUNCTION billing_sequence_guard();
COMMIT;
