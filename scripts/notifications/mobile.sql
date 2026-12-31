-- Disposable isolated database only.
DO $$
DECLARE
 c uuid:=gen_random_uuid(); d uuid:=gen_random_uuid(); u uuid:=gen_random_uuid();
 m uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); l uuid:=gen_random_uuid();
 cat uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); t timestamptz:='2035-01-01 00:00Z';
BEGIN
 SELECT id INTO STRICT d FROM users WHERE email='noticedoctor@example.test';
 SELECT id INTO STRICT u FROM users WHERE email='noticeguardian@example.test';
 INSERT INTO clinics(id,name,code) VALUES(c,'Notice','NTF');
 INSERT INTO clinic_memberships(id,clinic_id,user_id,updated_at) VALUES(m,c,d,t);
 INSERT INTO clinic_roles(id,clinic_id,member_id,role,granted_by) VALUES(gen_random_uuid(),c,m,'DOCTOR',d);
 INSERT INTO patients(id,clinic_id,patient_code,full_name,search_name,created_by,updated_by,updated_at)
 VALUES(p,c,'P1','Test','test',d,d,t);
 INSERT INTO link_requests(id,clinic_id,requester_id,relationship,status,patient_id,verification,basis,reviewer_id,reviewed_at,updated_at)
 VALUES(l,c,u,'PARENT','APPROVED',p,'{}','test',d,t,t);
 INSERT INTO patient_grants(id,clinic_id,request_id,user_id,relationship,patient_id,granted_by,appointment_read)
 VALUES(gen_random_uuid(),c,l,u,'PARENT',p,d,true);
 INSERT INTO service_categories(id,clinic_id,name,search_name,created_by,updated_by,updated_at)
 VALUES(cat,c,'Test','test',d,d,t);
 INSERT INTO services(id,clinic_id,category_id,name,search_name,service_code,current_price,created_by,updated_by,updated_at)
 VALUES(s,c,cat,'Test','test','S1',0,d,d,t);
 INSERT INTO appointments(id,clinic_id,appointment_code,patient_id,doctor_id,service_id,start,"end",duration_minutes,
   service_name,service_code,estimated_price,currency,source,actor_id,submission_id,fingerprint,updated_at,status)
 VALUES(gen_random_uuid(),c,'A1',p,m,s,t+interval '2 days',t+interval '2 days 30 minutes',30,
   'Test','S1',0,'VND','PATIENT_SELF_SERVICE',u,gen_random_uuid(),'test',t,'PENDING');
 INSERT INTO clinic_roles(id,clinic_id,member_id,role,granted_by)
 VALUES(gen_random_uuid(),c,m,'RECEPTIONIST',d);
 UPDATE appointments SET status='CONFIRMED',version=version+1 WHERE clinic_id=c;
 ASSERT notice_remind(t+interval '1 day',100)=1;
 ASSERT notice_remind(t+interval '1 day',100)=0;
 UPDATE appointments SET start=start+interval '1 day',"end"="end"+interval '1 day',version=version+1 WHERE clinic_id=c;
 ASSERT notice_remind(t+interval '2 days',100)=1;
 UPDATE appointments SET status='CANCELLED',version=version+1 WHERE clinic_id=c;
 ASSERT NOT EXISTS(SELECT FROM notice_schedule WHERE clinic_id=c);
 INSERT INTO walk_in_arrivals(id,clinic_id,patient_id,actor_id,submission_id,arrival_code,arrived_at)
 VALUES(gen_random_uuid(),c,p,d,gen_random_uuid(),'W1',t);
 UPDATE walk_in_arrivals SET doctor_id=m,status='ASSIGNED',version=version+1 WHERE clinic_id=c;
 l:=gen_random_uuid();
 INSERT INTO link_requests(id,clinic_id,requester_id,relationship,updated_at)
 VALUES(l,c,u,'SELF',t);
 UPDATE link_requests SET status='REJECTED',reviewer_id=d,reviewed_at=t WHERE id=l;
END $$;
