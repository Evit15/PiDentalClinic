"""Doctor-only synthetic history checks in the isolated release stack."""
from urllib.parse import urlencode
from uuid import uuid4


def verify_history(call, check, sql, path, service, procedures):
    url = path+'/history'
    def page(**params):
        return call('doctor', url+'?'+urlencode(params))

    def digest():
        tables = ('encounters','diagnoses','allergies','findings','addenda','clinical_events',
                  'dental_procedures','procedure_events','procedure_teeth','procedure_diagnoses',
                  'treatment_plans','plan_revisions','plan_items','plan_events','plan_decisions',
                  'plan_allocations','plan_executions','plan_teeth','plan_diagnoses','plan_phases')
        return sql(' UNION ALL '.join(f"SELECT md5(string_agg(t::text,',' ORDER BY t::text)) FROM {t} t" for t in tables))
    before = digest()
    for bad in ['cursor=bad','limit=51','from=2026-02-29','tooth=56','tooth=11&surface=OCCLUSAL','kind=SAVE','patientId=x']:
        call('doctor',url+'?'+bad,status=400)
    first = page(limit=50)
    check(first['completed']==2 and first['visits']==1,'Wrong clinical totals')
    entries=first['entries']
    keys=[(r['at'],r['key']) for r in entries]
    check(keys==sorted(set(keys),reverse=True),'Unstable timeline')
    check({'PLAN','REVISION','ACCEPT','DECLINE','PROGRESS','PROCEDURE','DIAGNOSIS'} <= {r['kind'] for r in entries},'Missing events')
    result=[]
    params=dict(limit=3)
    for _ in range(30):
        batch=page(**params)
        result.extend(batch['entries'])
        if 'next' not in batch:
            break
        params['cursor']=batch['next']
    check(result[:50]==entries and len({e['key'] for e in result})==len(result),'Timeline pagination')
    check(not page(through='1999-01-01')['entries'],'Date window')
    check(not page(service=str(uuid4()))['entries'],'Foreign service')
    check(len(page(kind='PROCEDURE',service=service,procedure='COMPLETED')['entries'])==2,'Duplicate completed treatment')
    check(len(page(kind='PROCEDURE',procedure='CANCELLED')['entries'])==1,'Cancellation')
    for tooth in (11,55):
        found=page(kind='PROCEDURE',tooth=tooth,search=procedures[1]['serviceCode'])['entries']
        check(len(found)==1 and procedures[1]['serviceName'] in found[0]['description'],'Historical snapshot')
    check(len(page(tooth=55,surface='OCCLUSAL',kind='PROCEDURE')['entries'])==1,'Tooth surface')
    check(page(search='deferred',kind='DIAGNOSIS')['entries'][0]['description'].startswith('?'),'Diagnosis uncertainty')
    check(len(page(kind='VISIT',service=service,through='2099-01-01')['entries'])==1,'Repeated service visit')
    check(all(len(e['relatedPlans'])==1 for e in page(procedure='COMPLETED')['entries']),'Lost allocation')
    check(page(kind='DIAGNOSIS')['entries'][0]['relatedPlans'],'Lost diagnosis association')
    check(all(e['revisionId'] for e in page(kind='ACCEPT')['entries']),'Missing accepted revision')
    check(before==digest(),'History modified clinical sources')
    print('PASS history filters, snapshots, ordering, page boundaries and source integrity')


def other_doctor(call,check,staff,register,walk,body,doctor,patient,service,prior):
    base=staff+'/clinical/'
    url=base+prior+'/history'
    before=call('doctor',url)
    source=register(patient)
    walk(source,'assign',body(doctorId=doctor))
    walk(source,'start',body(2),'multi')
    def post(path,data):
        return call('multi',path,data,201)
    anchor=base+post(base+'open',dict(source='WALK_IN',sourceId=source))['id']
    post(anchor+'/draft',dict(version=1,dentition='MIXED',allergyConfirmed=True,
         allergyStatus='KNOWN',allergies=[dict(substance='Test A',reaction='Test B')],
         findings=[dict(tooth=85,kind='CARIES')],complaint='PrivateVisit',assessment='Test',
         diagnoses=[dict(description='PrivateVisit',uncertain=False,tooth=85)]))
    item=dict(serviceId=service,quantity=1,rationale='Test',priority='NORMAL',teeth=[],diagnoses=[])
    plan=post(anchor+'/plans',dict(title='PrivateVisit',requestId=str(uuid4()),rationale='Test',
         phases=[dict(name='Test',items=[item])]))
    post(anchor+'/sign',dict(version=2,confirm=True))
    walk(source,'complete',body(3),'multi')
    check(call('doctor',url)==before,'Foreign history affected overview or timeline')
    check(not call('doctor',url+'?search=PrivateVisit')['entries'],'Foreign search')
    check(not call('doctor',url+'?tooth=85')['entries'],'Foreign tooth')
    call('doctor',anchor+'/history',status=404)
    call('doctor',base+prior+'/plans/'+plan['id'],status=404)
    check(call('multi',anchor+'/history')['visits']==1,'Encounter ownership')
    print('PASS same patient different doctor isolation')
