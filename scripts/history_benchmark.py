"""Run in a disposable PostgreSQL 18 container without network access."""
from pathlib import Path
import subprocess as sp

query = Path('backend/src/modules/clinical/history.ts').read_text().split('timelineSql = `')[1].split('`')[0]
schema = '\n'.join(p.read_text() for p in sorted(Path('backend/prisma/migrations').glob('*/migration.sql')))
fixture = """
CREATE TEMP TABLE encounters AS SELECT * FROM public.encounters WITH NO DATA;
CREATE TEMP TABLE diagnoses AS SELECT * FROM public.diagnoses WITH NO DATA;
CREATE TEMP TABLE dental_procedures AS SELECT * FROM public.dental_procedures WITH NO DATA;
CREATE TEMP TABLE procedure_teeth AS SELECT * FROM public.procedure_teeth WITH NO DATA;
CREATE TEMP TABLE treatment_plans AS SELECT * FROM public.treatment_plans WITH NO DATA;
CREATE TEMP TABLE plan_revisions AS SELECT * FROM public.plan_revisions WITH NO DATA;
CREATE TEMP TABLE plan_events AS SELECT * FROM public.plan_events WITH NO DATA;
CREATE TEMP TABLE plan_decisions AS SELECT * FROM public.plan_decisions WITH NO DATA;
CREATE TEMP TABLE plan_phases AS SELECT * FROM public.plan_phases WITH NO DATA;
CREATE TEMP TABLE plan_items AS SELECT * FROM public.plan_items WITH NO DATA;
CREATE TEMP TABLE plan_teeth AS SELECT * FROM public.plan_teeth WITH NO DATA;
DO $$ DECLARE def text; BEGIN
 FOR def IN SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename IN
 (SELECT relname FROM pg_class WHERE relnamespace=pg_my_temp_schema() AND relkind='r')
 LOOP EXECUTE replace(def,' ON public.',' ON pg_temp.'); END LOOP;
END $$;
INSERT INTO encounters(id,clinic_id,doctor_id,author_id,patient_id,status,created_at,signed_at)
SELECT gen_random_uuid(),md5('c')::uuid,md5('d')::uuid,md5('a')::uuid,md5('p')::uuid,'SIGNED',now()-n*interval '1 day',now()-n*interval '1 day' FROM generate_series(1,500) n;
INSERT INTO diagnoses SELECT id,0,'Synthetic',36,NULL,NULL,false FROM encounters;
INSERT INTO dental_procedures(id,clinic_id,author_id,encounter_id,status,created_at,completed_at,service_code_snapshot,service_name_snapshot)
SELECT gen_random_uuid(),clinic_id,author_id,id,'COMPLETED',created_at,signed_at,'A','Synthetic' FROM encounters,generate_series(1,4);
INSERT INTO procedure_teeth SELECT id,36,ARRAY['MESIAL'] FROM dental_procedures;
INSERT INTO treatment_plans(id,clinic_id,doctor_id,author_id,patient_id,status,created_at)
SELECT gen_random_uuid(),clinic_id,doctor_id,author_id,patient_id,'ACCEPTED',created_at FROM encounters LIMIT 100;
INSERT INTO plan_revisions(id,plan_id,number,title,status,created_at,proposed_at)
SELECT gen_random_uuid(),id,1,'Synthetic','ACCEPTED',created_at,created_at FROM treatment_plans;
INSERT INTO plan_events(plan_id,version,revision_id,actor_id,action,created_at)
SELECT plan_id,n,id,md5('a')::uuid,(ARRAY['CREATE','PROPOSE','ACCEPT'])[n],created_at FROM plan_revisions,generate_series(1,3) n;
INSERT INTO plan_decisions(revision_id,outcome,method,actor_id,created_at)
SELECT id,'ACCEPTED','IN_PERSON',md5('a')::uuid,created_at FROM plan_revisions;
INSERT INTO plan_phases(id,revision_id,position) SELECT gen_random_uuid(),id,0 FROM plan_revisions;
INSERT INTO plan_items(id,phase_id,position,service_code,service_name)
SELECT gen_random_uuid(),id,n,'A','Synthetic' FROM plan_phases,generate_series(1,5) n;
INSERT INTO plan_teeth SELECT id,36,ARRAY['MESIAL'] FROM plan_items;
ANALYZE;
"""
args = "md5('c')::uuid,md5('d')::uuid,md5('a')::uuid,md5('p')::uuid," + 'NULL,'*12 + '16'
cid = sp.check_output(['docker','run','--rm','-d','--network','none','-e','POSTGRES_HOST_AUTH_METHOD=trust','postgres:18-alpine'],text=True).strip()
try:
    cmd=['docker','exec','-i',cid]
    sp.run(cmd+['sh','-c','until pg_isready -h localhost -U postgres; do sleep 1; done'],timeout=35,check=True)
    major = sp.check_output(cmd+['psql','-XAt','-U','postgres','-c',
        "SELECT current_setting('server_version_num')::int / 10000"],text=True,timeout=10).strip()
    if major != '18':
        raise RuntimeError('Expected PostgreSQL 18')
    sp.run(cmd+['psql','-Xq','-v','ON_ERROR_STOP=1','-U','postgres'],input=schema+fixture+'PREPARE timeline AS '+query+'; EXPLAIN ANALYZE EXECUTE timeline('+args+');',text=True,timeout=60,check=True)
finally:
    sp.run(['docker','stop','-t','2',cid],check=True)
