"""Run only against the isolated clinical fixtures."""
from uuid import uuid4


def verify_plans(call, race, check, sql, path, service, foreign, procedures):
    base = path + '/plans'
    eid = path.split('/')[-1]
    item = dict(serviceId=service, quantity=2, rationale='Test', priority='NORMAL',
                teeth=[], diagnoses=[dict(encounterId=eid, position=0)])
    other = dict(item, teeth=procedures[1]['teeth'], quantity=1, targetDate='2027-09-01')
    draft = dict(title='Synthetic plan', rationale='Test',
                 phases=[dict(name='One', items=[item]), dict(name='Two', items=[other])])

    def create(status=201, **fields):
        return call('doctor', base, {**draft, 'requestId': str(uuid4()), **fields}, status)

    for bad in [dict(originId=str(uuid4())), dict(doctorId=str(uuid4()))]:
        create(400, **bad)
    for bad in [dict(serviceId=foreign), dict(diagnoses=item['diagnoses']*2),
                dict(diagnoses=[dict(encounterId=str(uuid4()),position=0)])]:
        create(400, phases=[dict(name='One', items=[dict(item, **bad)])])
    plan = create(originId=eid)
    create(409, requestId=plan['requestId'])
    url = base+'/'+plan['id']
    for who in ['admin','receptionist','assistant','patient','outside','inactive','booking-owner','multi']:
        for endpoint in [base, base+'/options', url, path+'/history']:
            call(who, endpoint, status=404 if who=='multi' else 403)

    from urllib.parse import urlencode
    resume=path+"/history?"+urlencode(dict(cursor=call("doctor",path+"/history?limit=1")["next"]))
    member=plan['doctorId']
    for state in ['SUSPENDED','REVOKED']:
        sql(f"UPDATE clinic_memberships SET status='{state}' WHERE id='{member}'")
        for endpoint in [url,base,base+'/options',path+'/history',resume]:
            call('doctor',endpoint,status=403)
        create(403)
        sql(f"UPDATE clinic_memberships SET status='ACTIVE' WHERE id='{member}'")
    grant=sql(f"SELECT id FROM clinic_roles WHERE member_id='{member}' AND role='DOCTOR' AND status='ACTIVE'")
    sql(f"UPDATE clinic_roles SET status='REVOKED',revoked_by=granted_by,revoked_at=now() WHERE id='{grant}'")
    call('doctor',url,status=403)
    sql(f"UPDATE clinic_roles SET status='ACTIVE',revoked_at=NULL,revoked_by=NULL WHERE id='{grant}'")

    def act(p, action, expected=201, revision=0, **fields):
        return call('doctor', base+'/'+p['id'], dict(version=p['version'], action=action,
            revisionId=p['revisions'][revision]['id'], **fields), expected)

    def compete(a, b):
        results = race(a, b)
        check(sorted(code for code, _ in results)==[201,409], 'Plan race')
        return next(data for code,data in results if code==201)

    pair=(201,409)
    plan=compete(*[lambda:act(plan,'SAVE',pair,draft=draft)]*2)
    plan=act(plan,'PROPOSE')
    act(plan,'SAVE',409,draft=draft)
    accepted=dict(method='IN_PERSON')
    declined=dict(method='PHONE',reason='Test')
    plan=compete(*[lambda:act(plan,'ACCEPT',pair,**accepted)]*2)
    act(plan,'DECLINE',409,**declined)
    a,b=[f['items'][0]['logicalId'] for f in plan['revisions'][0]['phases']]
    first=dict(logicalId=a)
    second=dict(logicalId=b)
    plan=act(plan,'DEFER',reason='Test',**first)
    plan=act(plan,'RESUME',**first)
    plan=act(plan,'START',**second)
    def link(p, i, n, expected=201, **fields):
        return act(p,'LINK',expected,procedureId=procedures[i]['id'],units=n,**fields)
    link(plan,2,1,409,**first)
    link(plan,1,1,409,**first)
    link(plan,0,3,409,**first)
    plan=compete(*[lambda:link(plan,0,1,pair,**first)]*2)
    act(plan,'COMPLETE_ITEM',409,**first)
    plan=act(plan,'UNLINK',procedureId=procedures[0]['id'],reason='Test',**first)
    plan=link(plan,0,2,**first)
    plan=act(plan,'COMPLETE_ITEM',**first)
    check(plan['progress']['ratio']==0.5,'Partial progress')
    plan=act(plan,'REVISE',reason='Test')
    plan=act(plan,'WITHDRAW',reason='Test')
    plan=compete(*[lambda:act(plan,'REVISE',pair,revision=1,reason='Test')]*2)
    act(plan,'SAVE',409,draft=draft)
    plan=act(plan,'PROPOSE')
    check(plan['effectiveRevisionId']==plan['revisions'][2]['id'],'Pending replacement')
    plan=link(plan,1,1,revision=2,**second)
    plan=compete(*[lambda:act(plan,'ACCEPT',pair,**accepted)]*2)
    plan=act(plan,'COMPLETE_ITEM',**second)
    plan=compete(*[lambda:act(plan,'COMPLETE',pair)]*2)
    check(plan['progress']['completedQuantity']==3 and sum(bool(r['decision']) for r in plan['revisions'])==2,'History')
    for table in ['plan_events','plan_decisions','plan_items','plan_phases','plan_diagnoses','plan_teeth','plan_revisions','plan_allocations']:
        sql(f"""DO $$ BEGIN BEGIN DELETE FROM {table};
            EXCEPTION WHEN raise_exception THEN RETURN; END;
            RAISE EXCEPTION 'Lost history'; END $$""")
    q=act(create(),'PROPOSE')
    compete(lambda:act(q,'ACCEPT',pair,**accepted),lambda:act(q,'DECLINE',pair,**declined))
    q=act(create(),'PROPOSE')
    act(q,'DECLINE',**declined)
    act(create(),'CANCEL',reason='Test')
    check(len(call('doctor',base)['plans'])>=4,'Independent plans')
    q=act(act(create(),'PROPOSE'),'ACCEPT',**accepted)
    logical=q['revisions'][0]['phases'][0]['items'][0]['logicalId']
    q=act(q,'START',logicalId=logical)
    link(q,0,1,409,logicalId=logical)
    compete(lambda:act(q,'CANCEL',pair,reason='Test'),lambda:act(q,'REVISE',pair,reason='Test'))
    print('PASS owner plans, revisions, partial quantities, decisions, allocation and races')
    return url


def verify_signed_plan(call, staff, race, check, register, walk, body, doctor, patient, service, foreign):
    """Confirm two visits after signing, with an intervening accepted revision."""
    base=staff+'/clinical/'
    records=[]
    for visit in range(2):
        source=register(patient)
        walk(source,'assign',body(doctorId=doctor))
        walk(source,'start',body(2),'doctor')
        def post(path,data,expected=201):
            return call('doctor',path,data,expected)
        encounter=post(base+'open',dict(source='WALK_IN',sourceId=source))
        path=base+encounter['id']
        post(path+'/draft',dict(version=1,dentition='MIXED',allergyStatus='NONE',
             allergyConfirmed=True,allergies=[],findings=[],complaint='Test',assessment='Test',
             diagnoses=[dict(description='Test',uncertain=False)]))
        endpoint=path+'/plans'
        def action(key,expected=201,**fields):
            return post(endpoint+'/'+plan['id'],dict(version=plan['version'],
                   revisionId=plan['revisions'][0]['id'],action=key,**fields),expected)
        if not visit:
            item=dict(serviceId=service,priority='NORMAL',quantity=2,rationale='Test',teeth=[],diagnoses=[])
            plan=post(endpoint,dict(requestId=str(uuid4()),title='Two visits',rationale='Test',
                 phases=[dict(name='Test',items=[item,dict(item,quantity=1),dict(item,quantity=1,targetDate='2027-12-30')])]))
            scope=plan['revisions'][0]['phases'][0]['items']
            first,second,third=[dict(logicalId=i['logicalId']) for i in scope]
            call('doctor',foreign+'/plans/'+plan['id'],status=404)
            action('START',409,**first)
        else:
            plan=action('REVISE',reason='Second visit')
            action('SAVE',409,draft=dict(title='Unsafe',rationale='Test',phases=[]))
        plan=action('PROPOSE')
        plan=action('ACCEPT',method='IN_PERSON')
        if not visit:
            plan=action('START',**first)
        procedure=post(path+'/procedures',dict(action='CREATE',submissionId=str(uuid4()),
                  encounterVersion=2,serviceId=service,teeth=[],diagnosisIds=[]))['procedures'][0]
        link=dict(procedureId=procedure['id'],units=1,**first)
        action('LINK',409,**link)
        complete=dict(action='COMPLETE',submissionId=str(uuid4()),encounterVersion=3,
                      procedureId=procedure['id'],version=1)
        _,read=race(lambda:post(path+'/procedures',complete),lambda:call('doctor',endpoint+'/'+plan['id']))
        check(read['progress']['completedQuantity']==visit,'Unlinked clinical work counted')
        signed=post(path+'/sign',dict(version=4,confirm=True))
        records.append((path,signed))
        walk(source,'complete',body(3),'doctor')
        plan=action('LINK',**link)
        check(plan['progress']['completedQuantity']==visit+1,'Signed work lost')
    plan=action('COMPLETE_ITEM',**first)
    plan=action('CANCEL_ITEM',reason='Test',**second)
    stats=plan['progress']
    check(stats['COMPLETED']==stats['CANCELLED']==stats['PLANNED']==1 and stats['ratio']==0.5,'Sibling progress')
    plan=action('CANCEL_ITEM',reason='Test',**third)
    results=race(lambda:action('COMPLETE',(201,409)),lambda:action('CANCEL',(201,409),reason='Test'))
    check(sorted(r[0] for r in results)==[201,409],'Completion and cancellation race')
    for path,signed in records:
        check(call('doctor',path)==signed,'Signed procedure or encounter changed')
    print('PASS two signed visits, owner scope, revision continuity, independent statuses and completion race')
