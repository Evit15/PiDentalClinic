-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "clinic_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "event_key" TEXT NOT NULL,
    "appointment_id" UUID,
    "request_id" UUID,
    "arrival_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMPTZ(3),

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_devices" (
    "id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "installation" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "registered_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_preferences" (
    "offsets" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,

    CONSTRAINT "push_preferences_pkey" PRIMARY KEY ("user_id","category")
);

-- CreateTable
CREATE TABLE "push_deliveries" (
    "notification_id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "state" TEXT NOT NULL DEFAULT 'pending',
    "due" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lease" UUID,

    CONSTRAINT "push_deliveries_pkey" PRIMARY KEY ("notification_id","device_id")
);

-- CreateIndex
CREATE INDEX "notifications_user_id_clinic_id_created_at_id_idx" ON "notifications"("user_id", "clinic_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "notifications_user_id_clinic_id_read_at_idx" ON "notifications"("user_id", "clinic_id", "read_at");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_clinic_id_user_id_event_key_key" ON "notifications"("clinic_id", "user_id", "event_key");

-- CreateIndex
CREATE UNIQUE INDEX "push_devices_token_key" ON "push_devices"("token");

-- CreateIndex
CREATE UNIQUE INDEX "push_devices_installation_key" ON "push_devices"("installation");

-- CreateIndex
CREATE INDEX "push_devices_user_id_idx" ON "push_devices"("user_id");

-- CreateIndex
CREATE INDEX "push_deliveries_state_due_idx" ON "push_deliveries"("state", "due");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_clinic_id_appointment_id_fkey" FOREIGN KEY ("clinic_id", "appointment_id") REFERENCES "appointments"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_clinic_id_request_id_fkey" FOREIGN KEY ("clinic_id", "request_id") REFERENCES "link_requests"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_clinic_id_arrival_id_fkey" FOREIGN KEY ("clinic_id", "arrival_id") REFERENCES "walk_in_arrivals"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_devices" ADD CONSTRAINT "push_devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_preferences" ADD CONSTRAINT "push_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_deliveries" ADD CONSTRAINT "push_deliveries_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_deliveries" ADD CONSTRAINT "push_deliveries_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "push_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE notifications ADD CHECK (num_nonnulls(appointment_id,request_id,arrival_id)=1 AND (
 (appointment_id IS NOT NULL AND kind IN ('booking','confirmed','moved','cancelled','checkin','reminder'))
 OR (arrival_id IS NOT NULL AND kind='assigned')
 OR (request_id IS NOT NULL AND kind IN ('review','approved','rejected'))));
ALTER TABLE push_preferences ADD CHECK (category IN ('appointments','reminders','queue','access')
 AND cardinality(offsets)<=8 AND 0 < ALL(offsets) AND 10080 >= ALL(offsets)
 AND array_position(offsets,NULL) IS NULL AND (category='reminders' OR cardinality(offsets)=0));
ALTER TABLE push_deliveries ADD CHECK (attempts BETWEEN 0 AND 5 AND
 state IN ('pending','leased','accepted','failed','suppressed'));

CREATE FUNCTION notice_audience(c uuid,k text,r uuid)
RETURNS TABLE(recipient uuid, audience text) LANGUAGE sql STABLE AS $$
 WITH staff AS (
  SELECT m.user_id,m.id,s.role FROM clinic_memberships m JOIN clinic_roles s
    ON (s.clinic_id,s.member_id)=(m.clinic_id,m.id)
  WHERE m.clinic_id=c AND m.status='ACTIVE' AND s.status='ACTIVE'
 ), candidates AS (
  SELECT user_id,'desk' FROM staff WHERE k='booking' AND role='RECEPTIONIST'
  UNION ALL
  SELECT s.user_id,'doctor' FROM staff s JOIN appointments a ON a.doctor_id=s.id
    WHERE a.clinic_id=c AND a.id=r AND s.role='DOCTOR'
      AND k IN ('confirmed','moved','cancelled','checkin','reminder')
  UNION ALL
  SELECT s.user_id,'doctor' FROM staff s JOIN walk_in_arrivals w ON w.doctor_id=s.id
    WHERE w.clinic_id=c AND w.id=r AND s.role='DOCTOR' AND k='assigned'
  UNION ALL
  SELECT g.user_id,'personal' FROM appointments a JOIN patient_grants g
    ON (g.clinic_id,g.patient_id)=(a.clinic_id,a.patient_id)
    JOIN patients p ON p.id=g.patient_id AND p.status='ACTIVE'
    JOIN link_requests l ON l.id=g.request_id AND l.status='APPROVED'
    WHERE a.clinic_id=c AND a.id=r AND g.status='ACTIVE' AND g.appointment_read
      AND g.capability='READ_PROFILE' AND k IN ('confirmed','moved','cancelled','reminder')
  UNION ALL
  SELECT s.user_id,'reviewer' FROM staff s JOIN link_requests l ON l.requester_id<>s.user_id
    WHERE k='review' AND l.clinic_id=c AND l.id=r AND s.role IN ('ADMIN','RECEPTIONIST')
  UNION ALL
  SELECT requester_id,'requester' FROM link_requests WHERE clinic_id=c AND id=r AND k IN ('approved','rejected')
 )
 SELECT DISTINCT x.uid,x.scope FROM candidates x(uid,scope)
 JOIN users u ON u.id=x.uid AND u.status='ACTIVE'
 WHERE NOT EXISTS(SELECT FROM clinic_memberships m WHERE m.user_id=x.uid AND m.clinic_id=c AND m.status<>'ACTIVE')
$$;

-- Snapshot the audience and create the durable fan-out in the originating transaction.
CREATE FUNCTION notice_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE k text; a uuid; w uuid; l uuid; v integer:=1;
BEGIN
 IF TG_TABLE_NAME='appointments' THEN
   a:=NEW.id; v:=NEW.version;
   IF TG_OP='INSERT' THEN
     IF NEW.status='PENDING' THEN k:='booking'; END IF;
   ELSIF NEW.start<>OLD.start OR NEW.doctor_id<>OLD.doctor_id THEN k:='moved';
   ELSIF NEW.status<>OLD.status THEN
     k:=CASE NEW.status WHEN 'CONFIRMED' THEN 'confirmed' WHEN 'CANCELLED' THEN 'cancelled'
         WHEN 'CHECKED_IN' THEN 'checkin' END;
   END IF;
 ELSIF TG_TABLE_NAME='walk_in_arrivals' THEN
   w:=NEW.id; v:=NEW.version;
   IF NEW.status='ASSIGNED' AND NEW.doctor_id IS DISTINCT FROM OLD.doctor_id THEN k:='assigned'; END IF;
 ELSE
   l:=NEW.id;
   IF TG_OP='INSERT' AND NEW.status='PENDING' THEN k:='review';
   ELSIF NEW.status IN ('APPROVED','REJECTED') THEN k:=lower(NEW.status::text); END IF;
 END IF;
 IF k IS NOT NULL THEN
   INSERT INTO notifications(clinic_id,user_id,kind,event_key,appointment_id,arrival_id,request_id)
   SELECT DISTINCT NEW.clinic_id,recipient,k,concat_ws('/',k,NEW.id,v),a,w,l
   FROM notice_audience(NEW.clinic_id,k,NEW.id)
   ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER notice_booking AFTER INSERT OR UPDATE ON appointments FOR EACH ROW EXECUTE FUNCTION notice_change();
CREATE TRIGGER notice_walk AFTER UPDATE ON walk_in_arrivals FOR EACH ROW EXECUTE FUNCTION notice_change();
CREATE TRIGGER notice_access AFTER INSERT OR UPDATE ON link_requests FOR EACH ROW EXECUTE FUNCTION notice_change();

CREATE FUNCTION notice_enqueue() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO push_deliveries(notification_id,device_id)
 SELECT NEW.id,id FROM push_devices WHERE user_id=NEW.user_id AND NOT EXISTS (
   SELECT FROM push_preferences WHERE user_id=NEW.user_id AND NOT enabled AND category=
    CASE WHEN NEW.kind='reminder' THEN 'reminders' WHEN NEW.kind IN ('checkin','assigned') THEN 'queue'
         WHEN NEW.request_id IS NOT NULL THEN 'access' ELSE 'appointments' END);
 RETURN NEW;
END $$;
CREATE TRIGGER notice_devices AFTER INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION notice_enqueue();

-- A live projection replaces pending schedules atomically with their inputs.
CREATE VIEW notice_schedule AS
 SELECT DISTINCT a.id appointment_id,a.clinic_id,b.recipient,a.start,
    a.start-make_interval(mins=>lead_minutes) due,
    concat_ws('/','reminder',a.id,a.version,lead_minutes) event_key
 FROM appointments a CROSS JOIN LATERAL notice_audience(a.clinic_id,'reminder',a.id) b
 LEFT JOIN push_preferences p ON p.user_id=b.recipient AND p.category='reminders'
 CROSS JOIN LATERAL unnest(CASE WHEN cardinality(p.offsets)>0 THEN p.offsets
    WHEN b.audience='doctor' THEN ARRAY[15] ELSE ARRAY[1440,180] END) lead_minutes
 WHERE a.status='CONFIRMED'
 AND a.start-make_interval(mins=>lead_minutes)>=greatest(a.updated_at,p.changed_at);

CREATE FUNCTION notice_remind(at_time timestamptz,batch_size integer) RETURNS integer LANGUAGE sql AS $$
 WITH due AS (
   SELECT s.* FROM notice_schedule s JOIN appointments a ON a.id=s.appointment_id
   WHERE s.due<=at_time AND s.start>at_time
     AND NOT EXISTS(SELECT FROM notice_schedule newer WHERE newer.appointment_id=s.appointment_id
       AND newer.recipient=s.recipient AND newer.due>s.due AND newer.due<=at_time)
     AND NOT EXISTS(SELECT FROM notifications n WHERE n.clinic_id=s.clinic_id AND n.user_id=s.recipient AND n.event_key=s.event_key)
   ORDER BY s.due,s.appointment_id,s.recipient LIMIT greatest(1,least(batch_size,100))
   FOR UPDATE OF a SKIP LOCKED
 ), added AS (
   INSERT INTO notifications(clinic_id,user_id,kind,event_key,appointment_id)
   SELECT clinic_id,recipient,'reminder',event_key,appointment_id FROM due
   ON CONFLICT DO NOTHING RETURNING id
 ) SELECT count(*)::integer FROM added
$$;
