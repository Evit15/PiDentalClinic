DO $$
DECLARE
 u uuid:=(SELECT user_id FROM patient_grants);
 d uuid:=(SELECT user_id FROM clinic_memberships);
 t timestamptz:='2035-01-03 00:00Z';
BEGIN
 ASSERT (SELECT count(*) FROM appointments)=1 AND NOT EXISTS(TABLE preservation EXCEPT TABLE appointments);
 ASSERT NOT EXISTS(TABLE notifications);
 ASSERT (SELECT array_agg(start-due ORDER BY due) FROM notice_schedule WHERE recipient=u)
   = ARRAY[interval '24 hours',interval '3 hours'];
 ASSERT (SELECT start-due FROM notice_schedule WHERE recipient=d)=interval '15 minutes';
 ASSERT notice_remind(t-interval '25 hours',20)=0;
 ASSERT notice_remind(t-interval '24 hours',20)=1;
 ASSERT notice_remind(t-interval '24 hours',20)=0;
 INSERT INTO push_preferences(user_id,category,enabled,offsets,changed_at)
 VALUES(u,'reminders',false,ARRAY[120,30],t-interval '20 hours'),(d,'reminders',true,ARRAY[5],t-interval '20 hours');
 ASSERT (SELECT count(*) FROM notice_schedule)=3;
 ASSERT notice_remind(t-interval '3 hours',20)=0;
 ASSERT notice_remind(t-interval '2 hours',20)=1;
 ASSERT notice_remind(t-interval '29 minutes',20)=1;
 ASSERT notice_remind(t-interval '15 minutes',20)=0;
 ASSERT notice_remind(t-interval '5 minutes',20)=1;
 ASSERT notice_remind(t,20)=0;
 UPDATE appointments SET start=start+interval '1 day',"end"="end"+interval '1 day',version=version+1;
 ASSERT NOT EXISTS(SELECT FROM notice_schedule WHERE start=t);
 ASSERT (SELECT count(*) FROM notifications WHERE kind='moved')=2;
 ASSERT notice_remind(t+interval '23 hours 50 minutes',20)=1;
 UPDATE appointments SET status='CANCELLED',version=version+1;
 ASSERT NOT EXISTS(TABLE notice_schedule);
 ASSERT notice_remind(t+interval '23 hours 55 minutes',20)=0;
 ASSERT (SELECT count(*) FROM notifications WHERE kind='cancelled')=2;
END $$;

-- Roll back a queue transition and its notification together.
SAVEPOINT before_queue;
DO $$
DECLARE
 a appointments%ROWTYPE;
 w uuid:=gen_random_uuid();
 d uuid:=(SELECT user_id FROM clinic_memberships);
 other uuid:=gen_random_uuid();
BEGIN
 SELECT * INTO STRICT a FROM appointments;
 INSERT INTO walk_in_arrivals(id,clinic_id,patient_id,actor_id,submission_id,arrival_code,arrived_at)
 VALUES(w,a.clinic_id,a.patient_id,d,gen_random_uuid(),'W1',now());
 UPDATE walk_in_arrivals SET doctor_id=a.doctor_id,status='ASSIGNED',version=version+1 WHERE id=w;
 ASSERT (SELECT count(*) FROM notifications WHERE arrival_id=w)=1;
 ASSERT (SELECT user_id FROM notifications WHERE arrival_id=w)=d;
 INSERT INTO clinics(id,name,code) VALUES(other,'Other','OTHER');
 BEGIN
   INSERT INTO notifications(clinic_id,user_id,kind,event_key,arrival_id)
   VALUES(other,d,'assigned','wrong-clinic',w);
   RAISE EXCEPTION 'foreign clinic accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL;
 END;
 UPDATE clinic_memberships SET status='SUSPENDED' WHERE id=a.doctor_id;
 ASSERT NOT EXISTS(SELECT FROM notice_audience(a.clinic_id,'assigned',w));
END $$;
ROLLBACK TO before_queue;
DO $$
DECLARE
 c uuid:=(SELECT id FROM clinics);
 d uuid:=(SELECT user_id FROM clinic_memberships);
 m uuid:=(SELECT id FROM clinic_memberships);
 u uuid:=(SELECT user_id FROM patient_grants);
 l uuid:=gen_random_uuid();
BEGIN
 ASSERT NOT EXISTS(SELECT FROM notifications WHERE kind='assigned');
 INSERT INTO clinic_roles(id,clinic_id,member_id,role,granted_by)
 VALUES(gen_random_uuid(),c,m,'ADMIN',d),(gen_random_uuid(),c,m,'RECEPTIONIST',d);
 INSERT INTO link_requests(id,clinic_id,requester_id,relationship,updated_at)
 VALUES(l,c,u,'SELF',now());
 ASSERT (SELECT count(*) FROM notifications WHERE request_id=l)=1;
 ASSERT (SELECT user_id FROM notifications WHERE request_id=l AND kind='review')=d;
 UPDATE link_requests SET status='REJECTED',reviewer_id=d,reviewed_at=now() WHERE id=l;
 ASSERT (SELECT user_id FROM notifications WHERE request_id=l AND kind='rejected')=u;
END $$;
