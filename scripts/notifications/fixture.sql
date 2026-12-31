-- Disposable isolated database only.
DO $$
DECLARE
 c uuid:=gen_random_uuid(); d uuid:=gen_random_uuid(); u uuid:=gen_random_uuid();
 m uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); l uuid:=gen_random_uuid();
 cat uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); t timestamptz:='2035-01-01 00:00Z';
BEGIN
 INSERT INTO users(id,email) VALUES(d,'doctor@example.invalid'),(u,'guardian@example.invalid');
 INSERT INTO clinics(id,name,code) VALUES(c,'Synthetic','TEST');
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
   'Test','S1',0,'VND','PATIENT_SELF_SERVICE',u,gen_random_uuid(),'test',t,'CONFIRMED');
END $$;
CREATE TEMP TABLE preservation AS SELECT * FROM appointments;
