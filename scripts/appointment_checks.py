"""Authenticated races in the isolated runner, after schedule workflows."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from uuid import uuid4
from urllib.parse import urlencode


def verify_appointments(api, request, tokens, check, sql):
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
             relationship=rel, basis='PARENTAL_AUTHORITY' if family else 'IDENTITY',appointments=True),201)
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
    path=catalog+'/'+sid
    call(admin,path,dict(version=1,name='Updated Booking',currentPrice='500',estimatedDurationMinutes=60),method='PATCH')
    call(admin,path+'/archive',dict(version=2),200)
    slots(status=400)
    check(call(owner,me+'/detail/'+x['id'])==x==repeat() and x['estimatedPrice']=='123456' and x['durationMinutes']==30,'Frozen estimate')
    grant_id=next(g['id'] for g in call(owner,'/me/patients')['items'] if g['patientId']==child)
    call(admin,clinic+'/patient-access/'+grant_id+'/revoke',dict(reason='CONSENT_WITHDRAWN'),201)
    call(owner,me,b,403)
    call(owner,me+'/detail/'+x['id'],status=404)
    check(all(r['patientId']==p for r in call(owner,me)['items']),'Revoked list')
    call(admin,staff+'/detail/'+x['id'])
    grant('Booking Child',child,True)
    check(sql("SELECT count(*) FROM patient_grants WHERE patient_id='"+guest+"'")=='0','Guest gained access')
    print('PASS appointment authorization, overlap and edit races, replay, snapshots, audit and revocation')
