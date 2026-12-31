BEGIN;
-- CreateTable
CREATE TABLE "financial_entries" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "invoice_id" UUID,
    "member_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "original_id" UUID,
    "request_id" UUID NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'VND',
    "method" TEXT,
    "reference" TEXT,
    "reason" TEXT,
    "posted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "number" TEXT NOT NULL DEFAULT '',
    "audit" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "financial_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "financial_entries_clinic_id_patient_id_posted_at_id_idx" ON "financial_entries"("clinic_id", "patient_id", "posted_at", "id");

-- CreateIndex
CREATE INDEX "financial_entries_invoice_id_idx" ON "financial_entries"("invoice_id");

-- CreateIndex
CREATE INDEX "financial_entries_original_id_idx" ON "financial_entries"("original_id");

-- CreateIndex
CREATE UNIQUE INDEX "financial_entries_clinic_id_patient_id_id_key" ON "financial_entries"("clinic_id", "patient_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "financial_entries_clinic_id_actor_id_request_id_key" ON "financial_entries"("clinic_id", "actor_id", "request_id");

-- CreateIndex
CREATE UNIQUE INDEX "financial_entries_clinic_id_number_key" ON "financial_entries"("clinic_id", "number");

-- AddForeignKey
ALTER TABLE "financial_entries" ADD CONSTRAINT "financial_entries_clinic_id_patient_id_fkey" FOREIGN KEY ("clinic_id", "patient_id") REFERENCES "patients"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "financial_entries" ADD CONSTRAINT "financial_entries_clinic_id_member_id_fkey" FOREIGN KEY ("clinic_id", "member_id") REFERENCES "clinic_memberships"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "financial_entries" ADD CONSTRAINT "financial_entries_clinic_id_invoice_id_fkey" FOREIGN KEY ("clinic_id", "invoice_id") REFERENCES "invoices"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "financial_entries" ADD CONSTRAINT "financial_entries_clinic_id_patient_id_original_id_fkey" FOREIGN KEY ("clinic_id", "patient_id", "original_id") REFERENCES "financial_entries"("clinic_id", "patient_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE financial_entries
 ADD CHECK (currency='VND' AND amount BETWEEN 1 AND 999999999999999999),
 ADD CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
 ADD CHECK (kind IN ('PAYMENT','DEPOSIT','ALLOCATION','PAYMENT_REFUND','DEPOSIT_REFUND',
                     'PAYMENT_REVERSAL','DEPOSIT_REVERSAL','ALLOCATION_REVERSAL')),
 ADD CHECK ((invoice_id IS NULL) = (kind IN ('DEPOSIT','DEPOSIT_REFUND','DEPOSIT_REVERSAL'))),
 ADD CHECK ((original_id IS NULL) = (kind IN ('PAYMENT','DEPOSIT')) AND original_id IS DISTINCT FROM id),
 ADD CHECK ((reason IS NULL) = (kind IN ('PAYMENT','DEPOSIT','ALLOCATION'))
            AND (reason IS NULL OR length(btrim(reason)) BETWEEN 1 AND 240)),
 ADD CHECK ((method IS NOT NULL) = (kind IN ('PAYMENT','DEPOSIT','PAYMENT_REFUND','DEPOSIT_REFUND'))
            AND method IN ('CASH','BANK_TRANSFER','CARD','OTHER')),
 ADD CHECK ((reference IS NOT NULL) = coalesce(method IN ('BANK_TRANSFER','CARD'),false)
            AND reference ~ '^[a-zA-Z0-9._/-]{1,80}$');

CREATE FUNCTION payment_settled(i uuid) RETURNS numeric LANGUAGE sql STABLE AS $$
 SELECT coalesce(sum(CASE WHEN kind IN ('PAYMENT','ALLOCATION') THEN amount ELSE -amount END),0)
 FROM financial_entries WHERE invoice_id=i
$$;

-- An allocation consumes one receipt until explicitly reversed.
CREATE FUNCTION payment_remaining(source uuid) RETURNS bigint LANGUAGE sql STABLE AS $$
 SELECT s.amount - coalesce((SELECT sum(a.amount) FROM financial_entries a
   WHERE a.original_id=s.id AND NOT EXISTS
     (SELECT FROM financial_entries r WHERE r.original_id=a.id AND r.kind='ALLOCATION_REVERSAL')),0)
 FROM financial_entries s WHERE s.id=source AND s.kind IN ('DEPOSIT','PAYMENT','ALLOCATION')
$$;

CREATE FUNCTION payment_invoice(i invoices) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('id',i.id,'number',i.number,'total',i.total::text,
   'settled',paid::text,'outstanding',(i.total-paid)::text,
   'status',CASE WHEN paid=i.total THEN 'PAID' WHEN paid=0 THEN 'UNPAID' ELSE 'PARTIALLY_PAID' END)
 FROM (SELECT payment_settled(i.id) paid) x WHERE i.status='ISSUED'
$$;

CREATE FUNCTION payment_summary(c uuid,p uuid,i uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object(
 'invoice',(SELECT payment_invoice(v) FROM invoices v WHERE v.id=i AND v.patient_id=p AND v.clinic_id=c),
 'deposit',(SELECT coalesce(sum(CASE kind WHEN 'DEPOSIT' THEN amount WHEN 'ALLOCATION_REVERSAL' THEN amount
    WHEN 'ALLOCATION' THEN -amount WHEN 'DEPOSIT_REFUND' THEN -amount WHEN 'DEPOSIT_REVERSAL' THEN -amount ELSE 0 END),0)::text
    FROM financial_entries WHERE clinic_id=c AND patient_id=p),
 'outstanding',coalesce(sum(due),0)::text,'count',count(*) FILTER (WHERE due>0))
 FROM (SELECT total-payment_settled(id) due FROM invoices WHERE clinic_id=c AND patient_id=p AND status='ISSUED') x
$$;

CREATE FUNCTION payment_post() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 src financial_entries;
 inv invoices;
 available bigint;
 prefix text;
 seq integer;
 prior jsonb;
 due numeric;
 credit numeric;
 delta bigint;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'IMMUTABLE_ENTRY'; END IF;
 PERFORM 1 FROM clinic_memberships m JOIN users u ON u.id=m.user_id JOIN clinic_roles r ON r.member_id=m.id
 WHERE m.clinic_id=NEW.clinic_id AND m.id=NEW.member_id AND m.user_id=NEW.actor_id
 AND m.status='ACTIVE' AND u.status='ACTIVE' AND r.status='ACTIVE'
 AND (r.role='ADMIN' OR (r.role='RECEPTIONIST' AND NEW.kind IN ('PAYMENT','DEPOSIT','ALLOCATION'))) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 PERFORM 1 FROM patients WHERE clinic_id=NEW.clinic_id AND id=NEW.patient_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_PATIENT'; END IF;
 IF NEW.invoice_id IS NOT NULL THEN
   SELECT * INTO inv FROM invoices WHERE id=NEW.invoice_id AND patient_id=NEW.patient_id AND clinic_id=NEW.clinic_id FOR UPDATE;
   IF NOT FOUND OR inv.status<>'ISSUED' THEN RAISE EXCEPTION 'INVOICE_INELIGIBLE'; END IF;
 END IF;
 IF NEW.original_id IS NOT NULL THEN
   SELECT * INTO src FROM financial_entries WHERE id=NEW.original_id AND patient_id=NEW.patient_id AND clinic_id=NEW.clinic_id;
   IF NOT FOUND OR src.kind<>(CASE WHEN NEW.kind='ALLOCATION' THEN 'DEPOSIT' ELSE split_part(NEW.kind,'_',1) END)
     OR (NEW.kind<>'ALLOCATION' AND src.invoice_id IS DISTINCT FROM NEW.invoice_id)
     OR src.kind NOT IN ('PAYMENT','DEPOSIT','ALLOCATION') THEN RAISE EXCEPTION 'INVALID_RELATIONSHIP'; END IF;
   available := payment_remaining(src.id);
   IF NEW.amount>available OR (NEW.kind LIKE '%REVERSAL' AND NEW.amount<>src.amount)
     THEN RAISE EXCEPTION 'INSUFFICIENT_SOURCE'; END IF;
 END IF;
 prior := payment_summary(NEW.clinic_id,NEW.patient_id,NEW.invoice_id);
 delta := CASE WHEN NEW.kind IN ('PAYMENT','ALLOCATION') THEN NEW.amount ELSE -NEW.amount END;
 due := (prior#>>'{invoice,outstanding}')::numeric-delta;
 credit := (prior->>'deposit')::numeric + CASE WHEN NEW.kind IN ('DEPOSIT','ALLOCATION_REVERSAL') THEN NEW.amount
   WHEN NEW.kind IN ('ALLOCATION','DEPOSIT_REFUND','DEPOSIT_REVERSAL') THEN -NEW.amount ELSE 0 END;
 IF due<0 OR due>inv.total OR credit<0 THEN RAISE EXCEPTION 'INVALID_BALANCE'; END IF;
 NEW.audit := jsonb_build_object('before',prior,'after',jsonb_build_object(
   'deposit',credit::text,'outstanding',((prior->>'outstanding')::numeric-coalesce(delta,0)*(NEW.invoice_id IS NOT NULL)::int)::text,
   'count',(prior->>'count')::int + CASE WHEN due=0 THEN -1 WHEN due= -delta THEN 1 ELSE 0 END,
   'invoice',CASE WHEN inv.id IS NOT NULL THEN (prior->'invoice') || jsonb_build_object(
    'settled',(inv.total-due)::text,'outstanding',due::text,'status',
    CASE WHEN due=0 THEN 'PAID' WHEN due=inv.total THEN 'UNPAID' ELSE 'PARTIALLY_PAID' END) END));
 PERFORM pg_advisory_xact_lock(hashtextextended('payment-number:'||NEW.clinic_id,0));
 NEW.posted_at := clock_timestamp();
 prefix := 'PAY-'||to_char(NEW.posted_at AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY')||'-';
 SELECT coalesce(max(number),prefix||'000000') INTO NEW.number FROM financial_entries
 WHERE clinic_id=NEW.clinic_id AND number BETWEEN prefix||'000000' AND prefix||'999999';
 seq := right(NEW.number,6)::int+1;
 IF seq>999999 THEN RAISE EXCEPTION 'NUMBER_EXHAUSTED'; END IF;
 NEW.number := prefix||lpad(seq::text,6,'0');
 RETURN NEW;
END $$;
CREATE TRIGGER payment_guard BEFORE INSERT OR UPDATE OR DELETE ON financial_entries
 FOR EACH ROW EXECUTE FUNCTION payment_post();

CREATE FUNCTION payment_cancel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF payment_settled(OLD.id)<>0 THEN RAISE EXCEPTION 'SETTLEMENT_REMAINS'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER payment_cancel_guard BEFORE UPDATE ON invoices FOR EACH ROW
 WHEN (OLD.status='ISSUED' AND NEW.status='CANCELLED') EXECUTE FUNCTION payment_cancel();
COMMIT;
