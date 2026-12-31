"""Authenticated races in the isolated runner, after schedule workflows."""
from procedure_checks import verify_procedures
from clinical_checks import examine
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from uuid import uuid4
from urllib.parse import urlencode


def verify_appointments(api, request, tokens, check, sql, clock):
    def call(who, path, body=None, status=200, method=None):
        return request(api + path, body, tokens[who], status, method)

    admin, desk, owner = 'admin', 'receptionist', 'booking-owner'
    call(owner, '/auth/me')
    clinic, other = ['/clinics/' + call(w, '/clinics')[0]['clinic']['id'] for w in (admin, 'outside')]
    staff, me = clinic + '/appointments', '/me/appointments'
    request(api+staff, expected=401)
    request(api+me, token='invalid', expected=401)
    for who in ('assistant', 'outside', 'patient', owner, 'inactive'):
        call(who, staff, status=403)
    for who in ('patient', 'doctor', 'assistant'):
        call(who, me, status=403)
    settings = clinic+'/scheduling-settings'
    call(admin, settings, dict(version=call(admin, settings)['version'], slotIntervalMinutes=15), method='PATCH')
    doc, second = [next(d['id'] for d in call(w, clinic+'/doctors')['items'] if d['own'])
                   for w in ('doctor', 'multi')]
    category = call(admin, clinic+'/service-categories', dict(name='Booking'), 201)
    catalog = clinic+'/services'
    base = dict(name='Booking Test', categoryId=category['id'], currentPrice='123456')
    def service(**extra):
        return call(admin, catalog, {**base, **extra, 'submissionId':str(uuid4())}, 201)['id']
    missing = service(name='No Duration')
    sid = service(estimatedDurationMinutes=30)
    longer = service(name='Booking Long',estimatedDurationMinutes=45)
    service(name='Mobile Booking', estimatedDurationMinutes=30)
    def patient(name):
        return call(desk, clinic+'/patients', dict(fullName=name, administrativeNotes='Synthetic desk note'), 201)['id']
    p, child, guest = [patient(n) for n in ('Booking Parent','Booking Child','Booking Guest')]
    def grant(name, pid, family=False, who=owner):
        rel = 'PARENT' if family else 'SELF'
        path = '/patient-link-requests'
        link = call(who,path,dict(clinicCode='primary', fullName=name, birthDate='2000-01-01',
                    phone='0900000001', acknowledged=True, relationship=rel),201)
        call(desk,clinic+path+'/'+link['id']+'/approve',dict(patientId=pid, method='IN_PERSON',
             identity='VERIFIED', relationshipCheck='VERIFIED',patientMatch='VERIFIED',
             consent='NOT_APPLICABLE', authority='VERIFIED' if family else 'NOT_APPLICABLE',
             relationship=rel, basis='PARENTAL_AUTHORITY' if family else 'IDENTITY',appointments=True,manageAppointments=who==owner),201)
    grant('Booking Parent',p)
    grant('Booking Child',child,True)
    check(len(call(owner,me+'/patients')['items'])==2,'Booking grants')
    for w in ('doctor', 'assistant', 'patient'):
        call(w,me+'/services?patientId='+p,status=403)
    call(owner,me+'/services?patientId='+guest,status=403)
    check(missing not in [s['id'] for s in call(owner,me+'/services?patientId='+p)['items']], 'Missing duration')
    today = datetime.now(timezone(timedelta(hours=7))).date()
    def day(i):
        return (today+timedelta(days=i)).isoformat()
    def leave(d,i,off=False,status=200):
        path=clinic+'/doctors/'+d
        version=call(admin,path+'/schedule?date='+day(i))['version']
        return call(admin,path+'/schedule-exceptions/'+day(i),dict(version=version,
            kind='FULL_DAY_OFF' if off else 'REPLACE_DAY_SCHEDULE',
            intervals=[] if off else [dict(startMinute=540,endMinute=1020)]),status,'PUT')
    for d in (doc,second):
        leave(d,20)
    leave(doc,21)
    leave(doc,1)
    def slots(pid=p,d=doc,i=20,status=200,svc=sid):
        return call(owner,me+'/availability?'+urlencode(dict(patientId=pid,doctorId=d,
             date=day(i),serviceId=svc)),status=status)
    # Separate role-only, profile-only and explicit personal permissions.
    member = call('patient','/clinics')[0]['id']
    grant('Booking Parent',p,True,'patient')
    personal_catalog = me+'/services?patientId='+p
    call('patient',personal_catalog)
    for state in ('SUSPENDED','ACTIVE'):
        call(admin,clinic+'/members/'+member+'/status',dict(status=state),method='PATCH')
        call('patient',personal_catalog,status=403 if state=='SUSPENDED' else 200)
    uid = call(owner,'/auth/me')['id']
    sql("UPDATE users SET status='DISABLED' WHERE id='"+uid+"'")
    call(owner,personal_catalog,status=403)
    sql("UPDATE users SET status='ACTIVE' WHERE id='"+uid+"'")
    call(admin,clinic+'/patients/'+p+'/archive',dict(version=1))
    call(owner,personal_catalog,status=403)
    call(admin,clinic+'/patients/'+p+'/restore',dict(version=2))
    foreign = call('outside', '/clinics')[0]['id']
    slots(d=foreign,status=409)
    slots(d=member,status=409)
    call(admin,clinic+'/members/'+second+'/status',dict(status='SUSPENDED'),method='PATCH')
    slots(d=second,status=409)
    call(admin,clinic+'/members/'+second+'/status',dict(status='ACTIVE'),method='PATCH')
    foreign_cat = call('outside',other+'/service-categories',dict(name='Booking Outside'),201)
    foreign_svc = call('outside',other+'/services',dict(base,categoryId=foreign_cat['id'],
                       estimatedDurationMinutes=30,submissionId=str(uuid4())),201)
    slots(svc=foreign_svc['id'],status=400)
    foreign_query = urlencode(dict(patientId=p,doctorId=doc,date=day(20),serviceId=sid))
    call('outside',other+'/appointments/availability?'+foreign_query,status=403)
    call('outside',staff+'/availability?'+foreign_query,status=403)
    times=slots()['slots']
    check(len(times)==31 and all(set(s)=={'start','end'} for s in times),'Private slot projection')
    slots(i=31,status=400)
    slots(i=-1,status=400)
    slots(svc=missing,status=400)
    slots(d=str(uuid4()),status=409)
    def intent(index,pid=p,d=doc):
        return dict(patientId=pid,doctorId=d,serviceId=sid,serviceVersion=1,
                    start=times[index]['start'],submissionId=str(uuid4()))
    b=intent(0)
    for field in ('status','source','durationMinutes','estimatedPrice','actorId','end','clinicId'):
        call(owner,me,{**b,field:'forged'},400)
    for who in ('doctor','assistant','outside','patient'):
        call(who,staff,b,403)
    call(owner,me,intent(0,guest),403)
    call('outside',other+'/appointments',b,403)
    call(owner,me,dict(b,start=day(20)+'T02:01:00.000Z'),409)
    call(owner,me,dict(b,serviceVersion=2),409)
    call(owner,me,dict(b,start=day(-1)+'T02:00:00.000Z'),400)
    call(desk,staff,dict(b,start=day(31)+'T02:00:00.000Z'),400)
    call(owner,me,dict(b,serviceId=missing),400)
    call(owner,me,dict(b,doctorId=member),409)
    call(owner,me,dict(b,serviceId=foreign_svc['id']),400)
    call(owner,me,dict(b,doctorId=foreign),409)
    def race(*jobs):
        with ThreadPoolExecutor(2) as pool:
            return list(pool.map(lambda f:f(),jobs))
    def submit(body):
        return lambda:call(desk,staff,body,(201,409))
    def compete(a,b):
        pair=race(submit(a),submit(b))
        check(sorted(r[0] for r in pair)==[201,409],'Overlapping reservation')
    # Two 30-minute requests at 09:00 and 09:15, then unequal durations.
    compete(intent(0),intent(1,guest))
    compete(dict(intent(28),serviceId=longer),intent(29,guest))
    compete(intent(4),intent(4,p,second))
    compete(intent(6),intent(6,child))
    for a,b in [(intent(8),intent(10)),(intent(12),intent(12,guest,second))]:
        check(all(r[0]==201 for r in race(submit(a),submit(b))),'Adjacent or independent')
    check(times[8] not in slots(child)['slots'] and times[8] not in slots(p,second)['slots'],'Busy doctor or patient')
    b=intent(14,child)
    def repeat():
        return call(owner,me,b,201)
    x,y=race(repeat,repeat)
    check(x==y==repeat() and x['status']=='PENDING' and x['patientId']==child,'Idempotent family booking')
    call(owner,me,dict(b,start=times[16]['start']),409)
    call(admin,staff,b,409)
    call('multi',staff+'/detail/'+x['id'],status=404)
    call('outside',other+'/appointments/detail/'+x['id'],status=404)
    call('doctor',staff+'/detail/'+x['id'])
    call(desk,staff+'/audit',status=403)
    leave(doc,20,True,409)
    # Editing alignment or restoring the template must preserve existing bookings.
    config=call(admin,settings)
    call(admin,settings,dict(version=config['version'],slotIntervalMinutes=60),409,'PATCH')
    check(call(admin,settings)==config,'Incompatible step was saved')
    concurrent=dict(intent(0),start=slots(i=21)['slots'][0]['start'])
    pair=race(submit(concurrent),lambda:leave(doc,21,True,(200,409)))
    check(sum(r[0]==409 for r in pair)==1,'Schedule race')
    result=call(admin,staff,intent(18,guest),201)
    check(result['source']=='STAFF_ASSISTED' and result['appointmentCode'].startswith('LH'),'Admin creation')
    call(admin,staff+'?pageSize=51',status=400)
    call('multi',staff+'?doctorId='+doc,status=403)
    check(call(admin,staff+'?pageSize=1&status=PENDING&period=upcoming')['hasMore'],'Pagination')
    check(not call(admin,staff+'?period=past')['items'],'Past filter')
    check(not call(owner,me+'?from='+day(1)+'&to='+day(5))['items'],'Date filter')
    check(all(r['patientId']==guest for r in call(admin,staff+'?patientId='+guest)['items']),'Patient filter')
    audit=call(admin,staff+'/audit')['items']
    check(len(audit)==int(sql('SELECT count(*) FROM appointments'))==int(sql('SELECT count(DISTINCT appointment_code) FROM appointments')), 'Atomic audit and codes')
    # Lifecycle fixtures stay outside the original booking race windows.
    for d in (doc,second):
        leave(d,23)
    def create(index,pid=p,d=doc):
        return call(desk,staff,dict(intent(index,pid,d),start=day(23)+times[index]['start'][10:]),201)
    def body(v=1,**args):
        return dict(version=v,submissionId=str(uuid4()),**args)
    def change(a,op,b,who=desk,status=201,base=staff):
        return call(who,base+'/'+a['id']+'/'+op,b,status)
    def task(a,op,b,who=desk):
        return lambda:change(a,op,b,who,(201,409))
    def one(*jobs):
        check(sorted(r[0] for r in race(*jobs))==[201,409],'Expected a single committed change')
    def move(i,d=doc,v=1):
        return body(v,doctorId=d,start=day(23)+times[i]['start'][10:],reason='OTHER')
    def detail_of(a):
        return call(admin,staff+'/detail/'+a['id'])
    def history(a,who=owner,base=me):
        return call(who,base+'/'+a['id']+'/history')['items']
    a=create(0,child)
    key=body()
    for who in ('doctor','assistant','inactive','outside'):
        change(a,'confirm',key,who,403)
    change(a,'confirm',key,'outside',404,other+'/appointments')
    call('outside',other+'/appointments/'+a['id']+'/history',status=404)
    change(a,'reject',body(),status=400)
    change(a,'cancel',body(),status=400)
    change(a,'confirm',dict(key,status='COMPLETED'),status=400)
    change(a,'reschedule',dict(move(2),patientId=p),status=400)
    change(a,'confirm',dict(key,actorId=uid),status=400)
    change(a,'check-in',key,status=409)
    check(race(task(a,'confirm',key),task(a,'confirm',key))[0][0]==201,'Replay')
    change(a,'confirm',key)
    change(a,'confirm',dict(key,version=2),status=409)
    change(a,'check-in',body(2),status=409)
    change(a,'no-show',body(2),status=409)
    change(a,'cancel',body(reason='OTHER'),status=409)
    check(len(history(a))==2 and times[0]['start'][10:]==detail_of(a)['start'][10:],'Confirmation history')
    check(all('actorId' not in e and 'reason' not in e for e in history(a)),'Private history')
    opts='/'+a['id']+'/reschedule-availability?doctorId='+doc+'&date='+day(23)
    call('doctor',staff+opts,status=403)
    call('patient',me+opts,status=404)
    check(call(owner,me+opts)['slots'][0]['start']==a['start'],'Self exclusion')
    change(a,'reschedule',move(0,v=2))
    check(len(history(a))==2,'No-op history')
    change(a,'reschedule',move(2,foreign,2),status=409)
    other_booking=create(2)
    blocked=move(2,v=2)
    change(a,'reschedule',blocked,status=409)
    check(detail_of(a)['status']=='CONFIRMED' and detail_of(a)['start']==a['start'] and len(history(a))==2,'Failed move rollback')
    change(other_booking,'reject',body(reason='OTHER'))
    change(a,'reschedule',blocked)
    check(detail_of(a)['status']=='PENDING' and history(a)[-1]['oldStart']==a['start'],'Retry after rejection')
    family=move(4,second,3)
    del family['reason']
    change(a,'reschedule',family,owner,201,me)
    check(detail_of(a)['doctorId']==second and detail_of(a)['appointmentCode']==a['appointmentCode'],'Family move')
    cancel=body(4)
    change(a,'cancel',cancel,owner,201,me)
    check(detail_of(a)['status']=='CANCELLED' and len(history(a))==5,'Family cancel')
    first,second_row=create(0),create(2,child)
    one(task(first,'reschedule',move(4)),task(second_row,'reschedule',move(4)))
    first,second_row=create(6),create(8)
    one(task(first,'reschedule',move(10)),task(second_row,'reschedule',move(10,second)))
    a1=create(12)
    one(task(a1,'confirm',body()),task(a1,'cancel',body(reason='OTHER')))
    a2=create(14)
    one(task(a2,'reschedule',move(16)),task(a2,'cancel',body(reason='OTHER')))
    a3=create(18)
    one(task(a3,'reschedule',move(20)),submit(dict(intent(20,child),start=move(20)['start'])))
    a4=create(22)
    change(a4,'cancel',body(),'patient',403,me)
    change(a4,'cancel',body(),owner,201,me)
    arrivals=staff+'/walk-ins'
    reg=dict(patientId=guest,submissionId=str(uuid4()))
    call('doctor',arrivals,reg,403)
    call('outside',other+'/appointments/walk-ins',reg,403)
    pair=race(*[lambda:call(desk,arrivals,reg,201)]*2)
    check(pair[0]==pair[1],'Walk-in replay')
    call(desk,arrivals,dict(reg,patientId=p),409)
    call(desk,arrivals,dict(reg,submissionId=str(uuid4())),409)
    void=arrivals+'/'+pair[0]['id']+'/void'
    reason=dict(reason='OTHER',submissionId=str(uuid4()))
    call(admin,void,reason,201)
    call(admin,void,reason,201)
    one(*[lambda:call(desk,arrivals,dict(reg,submissionId=str(uuid4())),(201,409))]*2)
    last=next(r for r in call(desk,arrivals)['items'] if r['status']=='WAITING')
    call(desk,arrivals+'/'+last['id']+'/void',reason,201)
    check(sql('SELECT count(*) FROM walk_in_voids')=='2','Void history')
    print('PASS lifecycle transitions, scoped replay, failed moves, doctor and patient races, walk-ins')
    # Advance the isolated server clock only. The normal API has no test overrides.
    leave(doc,0)
    def today_booking(index,pid=p):
        return call(desk,staff,dict(intent(index,pid),start=day(0)+times[index]['start'][10:]),201)
    expired=today_booking(0)
    missed=today_booking(2)
    race_row=today_booking(4,child)
    conflict_row=today_booking(10,patient("Race Test"))
    visit=today_booking(6)
    mobile_missed=today_booking(8,guest)
    for item in [missed,race_row,visit,mobile_missed,conflict_row]:
        change(item,'confirm',body(),admin)
    daily=staff+'/daily-schedule'
    request(api+daily,expected=401)
    request(api+daily,token='invalid',expected=401)
    for who in ('assistant','patient','inactive','outside',owner):
        call(who,daily,status=403)
    call('doctor',daily+'?doctorId='+second,status=403)
    call(admin,daily+'?date=2027-02-29',status=400)
    moving=today_booking(24,patient('Daily Move'))
    def visible_on(offset):
        return any(i['id']==moving['id'] for i in call(desk,daily+'?date='+day(offset))['items'])
    check(visible_on(0) and not visible_on(1),'Initial daily placement')
    change(moving,'reschedule',dict(move(24),start=day(1)+times[24]['start'][10:]))
    check(not visible_on(0) and visible_on(1),'Refresh across clinic dates')
    change(moving,'cancel',body(2,reason='OTHER'))
    saved=call(desk,daily)
    check(saved['date']==day(0) and saved['timeZone']=='Asia/Ho_Chi_Minh','Local day')
    check(not saved['waiting'] and not saved['current'],'Unarrived queue')
    check('administrativeNotes' not in str(saved) and 'estimatedPrice' not in str(saved),'Daily projection')
    check(next(d for d in saved['doctors'] if d['id']==doc)['working']==[dict(startMinute=540,endMinute=1020)],'Effective hours')
    def register(pid):
        return call(desk,arrivals,dict(patientId=pid,submissionId=str(uuid4())),201)['id']
    def walk(w,op,b,who=desk,status=201):
        return call(who,arrivals+'/'+w+'/'+op,b,status)
    w=register(patient('Queue First'))
    w2=register(patient('Queue Second'))
    initial=call(admin,daily+'?status=WAITING')
    check(initial['waiting']==sorted(['WALK_IN:'+w,'WALK_IN:'+w2]),'Stable tie')
    walk(w,'assign',body(doctorId=foreign),status=409)
    walk(w,'assign',body(doctorId=member),status=409)
    assign=body(doctorId=doc)
    race(*[lambda:walk(w,'assign',assign)]*2)
    walk(w,'assign',dict(assign,doctorId=second),status=409)
    walk(w,'reassign',body(2,doctorId=doc))
    walk(w,'reassign',body(2,doctorId=second))
    walk(w,'unassign',body(3))
    walk(w,'assign',body(4,doctorId=doc))
    walk(w,'start',body(5),'multi',404)
    walk(w,'start',body(5),admin,403)
    one(*[lambda:walk(w2,'assign',body(doctorId=doc),status=(201,409))]*2)
    clock.write_text(day(0)+'T06:05:00+07:00')
    assigned=call('doctor',daily+'?source=WALK_IN')
    check(assigned['summary']['waiting']==2 and all(i['waitingSeconds']==300 for i in assigned['items']),'Wait preserved')
    check(len(call('doctor',arrivals+'/'+w+'/history')['items'])==4,'No duplicate history')
    clock.write_text(day(1)+'T00:00:00+07:00')
    check(all(i['carryOver'] for i in call('doctor',daily+'?source=WALK_IN')['items']),'Carry-over')
    clock.write_text(day(0)+'T06:05:00+07:00')
    one(lambda:walk(w,'start',body(5),'doctor',(201,409)),lambda:walk(w2,'start',body(2),'doctor',(201,409)))
    active=call('doctor',daily)
    check(len(active['current'])==len(active['waiting'])==1,'Exclusive consultation')
    current=active['current'][0].split(':')[1]
    other_walk=w2 if current==w else w
    v=6 if current==w else 3
    walk(current,'void',body(v,reason='OTHER'),status=409)
    examine(call, staff, 'WALK_IN', current, lambda: walk(current,'complete',body(v),'doctor',409), race, check, sql)
    walk(current,'complete',body(v),'doctor')
    walk(current,'start',body(v+1),'doctor',409)
    # Check-in and registration must never create two operational rows.
    pair=race(task(race_row,'check-in',body(2)),lambda:call(desk,arrivals,dict(patientId=child,submissionId=str(uuid4())),201))
    check(pair[0][0]==201 and 'appointmentId' in pair[1],'Concurrent scheduled redirect')
    one(task(race_row,'start',body(3),'doctor'),lambda:walk(other_walk,'start',body(2 if other_walk==w2 else 5),'doctor',(201,409)))
    if detail_of(race_row)['status']=='IN_PROGRESS':
        change(race_row,'complete',body(4),'doctor')
        walk(other_walk,'start',body(2 if other_walk==w2 else 5),'doctor')
        walk(other_walk,'complete',body(3 if other_walk==w2 else 6),'doctor')
    else:
        walk(other_walk,'complete',body(3 if other_walk==w2 else 6),'doctor')
        change(race_row,'start',body(3),'doctor')
        change(race_row,'complete',body(4),'doctor')
    for op in ('reassign','void'):
        w3=register(patient('Concurrency '+op))
        walk(w3,'assign',body(doctorId=doc))
        race(lambda:walk(w3,'start',body(2),'doctor',(201,404,409)),
             lambda:walk(w3,op,body(2,**({'doctorId':second} if op=='reassign' else {'reason':'OTHER'})),status=(201,409)))
        row=next(i for i in call(admin,daily)['items'] if i['id']==w3)
        check(row['version']==3,'Concurrent transition')
        if row['status']=='IN_PROGRESS':
            walk(w3,'complete',body(3),'doctor')
        elif row['status']=='ASSIGNED':
            walk(w3,'void',body(3,reason='OTHER'))
    check(not call(admin,daily)['current'],'Completion released guard')
    print('PASS daily schedule, waiting, assignment, history and cross-source races')
    # Isolate extra cases beyond the mobile booking window.
    leave(doc,24)
    clock.write_text(day(24)+'T00:00:00+07:00')
    def later(index,pid):
        a=call(desk,staff,dict(intent(index,pid),start=day(24)+times[index]['start'][10:]),201)
        change(a,'confirm',body())
        return a
    twin=patient('Twin visit')
    w4=register(twin)
    a5=later(0,twin)
    a6=later(2,twin)
    a7=later(4,patient('Separate visit'))
    check(w4 not in [i['id'] for i in call(admin,daily+'?date='+day(23))['items']],'Midnight previous day')
    check(call(admin,daily+'?search=Twin')['summary']['walkIns']['total']==1,'Midnight new day')
    change(a5,'check-in',body(2),status=409)
    walk(w4,'void',body(reason='OTHER'))
    one(task(a5,'check-in',body(2)),task(a6,'check-in',body(2)))
    winner,other_visit=(a5,a6) if detail_of(a5)['status']=='CHECKED_IN' else (a6,a5)
    change(a7,'check-in',body(2))
    one(task(winner,'start',body(3),'doctor'),task(a7,'start',body(3),'doctor'))
    for item in sorted([winner,a7],key=lambda r:detail_of(r)['status']!='IN_PROGRESS'):
        if detail_of(item)['status']=='CHECKED_IN':
            change(item,'start',body(3),'doctor')
        change(item,'complete',body(4),'doctor')
    change(other_visit,'check-in',body(2))
    change(other_visit,'start',body(3),'doctor')
    procedure_service=service(name="Synthetic Procedure")
    procedure_actor=call(admin,"/auth/me")["id"]
    def snapshot(source, source_id, status, history):
        base=staff+'/clinical/'
        opened=call('doctor', base+'open', dict(source=source,sourceId=source_id),201)
        if source=='WALK_IN':
            check(opened['history']=='First' and opened['allergyStatus']=='NONE'
                  and not opened['allergyConfirmed'], 'History carry forward')
        url=base+opened['id']
        call('doctor',url+'/draft',dict(version=1,dentition='PRIMARY',history=history,
             allergyStatus=status,allergyConfirmed=True,allergies=[],findings=[],
             diagnoses=[dict(description='Deferred',uncertain=True)],complaint='Test',assessment='Test'),201)
        return url,verify_procedures(call,race,check,sql,url,source,procedure_service if source=='APPOINTMENT' else sid,foreign_svc['id'],procedure_actor)
    prior,original=snapshot('APPOINTMENT',other_visit['id'],'NONE','First')
    change(other_visit,'complete',body(4),'doctor')
    w5=register(twin)
    walk(w5,'assign',body(doctorId=doc))
    start_body=body(2)
    race(*[lambda:walk(w5,'start',start_body,'doctor')]*2)
    later,_=snapshot('WALK_IN',w5,'UNKNOWN','Second')
    snapshots=call('doctor',later+'/history?kind=VISIT&snapshots=medical')['entries']
    check({(r['snapshot']['history'],r['snapshot']['allergyStatus']) for r in snapshots}=={('First','NONE'),('Second','UNKNOWN')},'Snapshot merge')
    old=call('doctor',prior+'/plans')
    check(not old['ongoing'] and old['plans']==call('doctor',later+'/plans')['plans'],'Longitudinal owner')
    body_plan=dict(title='Synthetic',rationale='Test',requestId=str(uuid4()),phases=[])
    call('doctor',prior+'/plans',body_plan,409)
    refs=[dict(encounterId=path.split('/')[-1],position=0) for path in [prior,later]]
    scope=dict(serviceId=sid,diagnoses=refs,teeth=[],quantity=1,priority='HIGH',rationale='Test')
    body_plan['phases']=[dict(name='Test',items=[scope])]
    created=call('doctor',later+'/plans',body_plan,201)
    check(created['consultationId']==later.split('/')[-1] and not created['originId'],'Consultation audit')
    check(call('doctor',prior+'/plans/'+created['id'])==created,'Earlier anchor')
    foreign_anchor=sql(f"SELECT id FROM encounters WHERE patient_id<>'{created['patientId']}' AND doctor_id='{doc}' LIMIT 1")
    if foreign_anchor:
        call('doctor',staff+'/clinical/'+foreign_anchor+'/plans/'+created['id'],status=404)
        call('doctor',later+'/plans',dict(body_plan,originId=foreign_anchor,requestId=str(uuid4())),400)
    check(call('doctor',prior)==original,'Signed history changed')
    complete_body=body(3)
    race(*[lambda:walk(w5,'complete',complete_body,'doctor')]*2)
    filtered=call(admin,daily+'?doctorId='+doc+'&search=Twin')
    check(filtered['summary']['completed']==3 and not filtered['waiting'],'Sequential visits')
    check(len(call(desk,arrivals+'/'+w5+'/history')['items'])==3,'Duplicate retry audit')
    call(desk,daily+'?view=doctor',status=403)
    call('doctor',daily+'?view=desk',status=403)
    pid=patient('Role race')
    w6=register(pid)
    path=clinic+'/members/'+second+'/status'
    race(lambda:walk(w6,'assign',body(doctorId=second),status=(201,409)),
         lambda:call(admin,path,dict(status='SUSPENDED'),method='PATCH'))
    call('multi',daily,status=403)
    row=next(i for i in call(admin,daily)['items'] if i['id']==w6)
    walk(w6,'start',body(row['version']),'multi',403)
    call(admin,path,dict(status='ACTIVE'),method='PATCH')
    walk(w6,'void',body(row['version'],reason='OTHER'))
    w7=register(pid)
    race(lambda:walk(w7,'assign',body(doctorId=doc),status=(201,409)),
         lambda:call(admin,clinic+'/patients/'+pid+'/archive',dict(version=1)))
    row=next(i for i in call(admin,daily)['items'] if i['id']==w7)
    if row['status']=='ASSIGNED':
        walk(w7,'start',body(2),'doctor',409)
    walk(w7,'void',body(row['version'],reason='OTHER'))
    call(admin,clinic+'/patients/'+pid+'/restore',dict(version=2))
    print('PASS simultaneous starts, duplicate check-ins, subsequent visits and midnight')
    clock.write_text(day(0)+'T12:00:00+07:00')
    change(expired,'confirm',body(),status=409)
    change(expired,'reject',body(reason='OTHER'))
    change(missed,'no-show',body(2))
    check(detail_of(missed)['status']=='NO_SHOW','Missed visit')
    one(task(conflict_row,'check-in',body(2)),task(conflict_row,'cancel',body(2,reason='PATIENT_REQUEST')))
    if detail_of(conflict_row)['status']=='CHECKED_IN':
        change(conflict_row,'start',body(3),'doctor')
        change(conflict_row,'complete',body(4),'doctor')
    change(visit,'cancel',body(2),owner,409,me)
    check('appointmentId' in call(desk,arrivals,dict(patientId=p,submissionId=str(uuid4())),201),'Redirect scheduled visit')
    change(visit,'check-in',body(2))
    change(visit,'cancel',body(3,reason='OTHER'),status=409)
    change(visit,'reschedule',move(6,v=3),status=409)
    for who,status in [('multi',404),(admin,403)]:
        change(visit,'start',body(3),who,status)
    change(visit,'start',body(3),'doctor')
    examine(call, staff, 'APPOINTMENT', visit['id'], lambda: change(visit,'complete',body(4),'doctor',409), race, check, sql)
    change(visit,'complete',body(4),'doctor')
    change(visit,'no-show',body(5),status=409)
    finished=detail_of(visit)
    check(len(finished['actual'])==3 and finished['start']==visit['start'] and finished['status']=='COMPLETED','Operational timestamps')
    check(sql("SELECT count(*) FROM appointment_events WHERE actor_id IS NULL")=='0','Missing actor')
    from history_checks import other_doctor
    prior_id=sql(f"SELECT id FROM encounters WHERE appointment_id='{visit['id']}'")
    other_doctor(call,check,staff,register,walk,body,second,p,sid,prior_id)
    from plan_checks import verify_signed_plan
    verify_signed_plan(call,staff,race,check,register,walk,body,doc,patient('Plan Visits'),sid,prior)
    path=catalog+'/'+sid
    call(admin,path,dict(version=1,name='Updated Booking',currentPrice='500',estimatedDurationMinutes=60),method='PATCH')
    # Catalog duration is now 60 minutes. A move must retain the 30-minute snapshot.
    move_snapshot=detail_of(a3)
    original_duration=move_snapshot['durationMinutes']
    change(a3,'reschedule',move(26,v=move_snapshot['version']))
    moved=detail_of(a3)
    check(moved['durationMinutes']==original_duration==30 and moved['estimatedPrice']=='123456' and
          moved['createdAt']==move_snapshot['createdAt'] and moved['end'][10:]==times[26]['end'][10:],'Move snapshot')
    call(admin,path+'/archive',dict(version=2),200)
    call(owner,me+'/'+a3['id']+'/reschedule-doctors',status=409)
    slots(status=400)
    detail=call(owner,me+'/detail/'+x['id'])
    check({k:detail[k] for k in x}==x==repeat() and x['estimatedPrice']=='123456' and x['durationMinutes']==30,'Frozen estimate')
    grant_id=next(g['id'] for g in call(owner,'/me/patients')['items'] if g['patientId']==child)
    call(admin,clinic+'/patient-access/'+grant_id+'/revoke',dict(reason='CONSENT_WITHDRAWN'),201)
    change(a,'cancel',cancel,owner,404,me)
    call(owner,me,b,403)
    call(owner,me+'/detail/'+x['id'],status=404)
    check(all(r['patientId']==p for r in call(owner,me)['items']),'Revoked list')
    call(admin,staff+'/detail/'+x['id'])
    grant('Booking Child',child,True)
    check(sql("SELECT count(*) FROM patient_grants WHERE patient_id='"+guest+"'")=='0','Guest gained access')
    print('PASS appointment authorization, overlap and edit races, replay, snapshots, audit and revocation')
