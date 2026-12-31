"""Exercise procedures in the isolated appointment and walk-in fixtures."""
from uuid import uuid4


def verify_procedures(call, race, check, sql, path, source, service, foreign, actor):
    endpoint = path + '/procedures'
    eid = path.split('/')[-1]

    def send(b, expected=201):
        return call('doctor', endpoint, b, expected)

    def sign(version, expected=201):
        return call('doctor', path+'/sign', dict(version=version, confirm=True), expected)

    def command(action, version, p=None, **fields):
        result = dict(action=action, submissionId=str(uuid4()), encounterVersion=version, **fields)
        if p:
            result.update(procedureId=p['id'], version=p['version'])
        return result

    def compete(left, right):
        pair = race(left, right)
        check(sorted(x[0] for x in pair) == [201, 409], 'Procedure race')
        return next(x[1] for x in pair if x[0] == 201)

    data = dict(serviceId=service, teeth=[], diagnosisIds=[])
    new = command('CREATE', 2, **data)
    if source == 'WALK_IN':
        result = compete(lambda: send(new, (201,409)), lambda: sign(2, (201,409)))
        if result['status'] == 'SIGNED':
            check(not result['procedures'], 'Created during signing')
            return result
        complete = command('COMPLETE', 3, result['procedures'][0])
        compete(lambda: send(complete, (201,409)), lambda: sign(3, (201,409)))
        return sign(4)

    for who in ['receptionist','admin','assistant','patient','outside','booking-owner','inactive','multi']:
        call(who, endpoint, new, 404 if who=='multi' else 403)
    tooth = dict(tooth=55, surfaces=['MESIAL','OCCLUSAL'])
    dx = eid+':0'
    for bad in [dict(patientId=str(uuid4())), dict(serviceId=foreign), dict(serviceId=str(uuid4())),
                dict(teeth=[tooth,tooth]), dict(teeth=[dict(tooth=51,surfaces=['OCCLUSAL'])]),
                dict(teeth=[dict(tooth=19,surfaces=[])]), dict(diagnosisIds=[dx,dx]),
                dict(diagnosisIds=[str(uuid4())+':0']), dict(diagnosisIds=[eid+':9']),
                dict(action='RECORD',completedAt='2999-02-01T00:00:00Z')]:
        send(dict(new, **bad), 400)
    a,b = race(lambda: send(new),lambda: send(new))
    check(a==b and len(a['procedures'])==1,'Duplicate submission')
    p=a['procedures'][0]
    sign(3,409)
    send(command('CANCEL',3,p),400)
    edit = command('EDIT',3,p,serviceId=service,teeth=[tooth,dict(tooth=51,surfaces=['INCISAL'])],
                   diagnosisIds=[dx],clinicalNotes='Synthetic procedure')
    result=compete(lambda:send(edit,(201,409)),lambda:send(dict(edit,submissionId=str(uuid4())),(201,409)))
    p=result['procedures'][0]
    check(len(p['teeth'])==2 and p['diagnosisIds']==[dx],'Missing associations')
    updated=call('doctor',path+'/draft',dict(version=4,dentition='MIXED',history='First',
                 allergyStatus='NONE',allergyConfirmed=True,allergies=[],findings=[],complaint='Test',
                 assessment='Test',diagnoses=[dict(description='Deferred',uncertain=True,position=0)]),201)
    check(updated['procedures']==[p],'Lost diagnosis link')
    start=command('START',5,p)
    result=compete(lambda:send(start,(201,409)),lambda:send(dict(start,submissionId=str(uuid4())),(201,409)))
    p=result['procedures'][0]
    sign(6,409)
    send(command('START',6,p),409)
    p=send(command('COMPLETE',6,p))['procedures'][0]
    send(command('CANCEL',7,p,cancellationReason='OTHER'),409)
    p=send(command('EDIT',7,p,**data,outcomeNotes='Test'))['procedures'][0]
    direct=send(command('RECORD',8,**dict(data,teeth=[tooth,dict(tooth=11,surfaces=[])])))
    check(direct['procedures'][1]['completedAt'],'Direct completion')
    draft=send(command('CREATE',9,**data))['procedures'][2]
    send(command('CANCEL',10,draft,cancellationReason='PATIENT_DECLINED'))
    from plan_checks import verify_plans
    plan_url=verify_plans(call,race,check,sql,path,service,foreign,call("doctor",path)["procedures"])
    sql(f"UPDATE services SET name='Changed',status='ARCHIVED',archived_at=now(),archived_by='{actor}' WHERE id='{service}'")
    from history_checks import verify_history
    verify_history(call,check,sql,path,service,call('doctor',path)['procedures'])
    send(command('CREATE',11,**data),400)
    correction=command('EDIT',11,p,**data,outcomeNotes='Corrected')
    result=compete(lambda:send(correction,(201,409)),lambda:sign(11,(201,409)))
    if result['status']!='SIGNED':
        result=sign(12)
    check([row['status'] for row in result['procedures']]==['COMPLETED','COMPLETED','CANCELLED']
          and all(row['serviceName']==p['serviceName'] for row in result['procedures']), 'Historical procedures')
    check(call('doctor',plan_url)['revisions'][0]['phases'][0]['items'][0]['serviceName']==p['serviceName'],'Plan snapshot')
    for action in ['CREATE','EDIT','CANCEL']:
        send(command(action,result['version'],p if action!='CREATE' else None,**data),409)
    for table in ('dental_procedures','procedure_teeth','procedure_events'):
        sql(f"""DO $$ BEGIN BEGIN DELETE FROM {table};
           EXCEPTION WHEN raise_exception THEN RETURN; END;
           RAISE EXCEPTION 'Signed mutation'; END $$""")
    print('PASS procedures, snapshots, associations, immutable events and signing races')
    return result
