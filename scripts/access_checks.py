"""Patient access tests against the runner-owned auth_test database."""
from concurrent.futures import ThreadPoolExecutor
import secrets


def verify_links(api, request, tokens, users, check, sql):
    def call(who, path, data=None, status=200, method=None):
        return request(api+path, data, tokens[who], status, method)

    a, b = [call(w, '/clinics')[0]['clinic']['id'] for w in ('admin', 'outside')]
    staff = '/clinics/'+a
    links = '/patient-link-requests'
    personal = '/me/patients'
    owner, desk = 'unassigned', 'receptionist'
    request(api+links, expected=401)
    base = dict(clinicCode='primary', fullName='Synthetic Link', birthDate='2000-01-01',
                phone='0900000001', acknowledged=True, relationship='SELF')
    def submit(w=owner, status=201, **fields):
        return call(w, links, {**base, **fields}, status)

    for bad in [dict(cccd='bad'), dict(phone='x'), dict(acknowledged=False),
                dict(note='free text'), dict(documentImage='synthetic'),
                dict(patientId=a), dict(statusCode='APPROVED'), dict(birthDate='2001-02-29')]:
        submit(status=400, **bad)
    submit('inactive', 403)
    value = ''.join(secrets.choice('0123456789') for _ in range(12))
    r = submit(cccd=value)
    check(r['status']=='PENDING' and not {'patientId','cccd','phone','fingerprint'} & r.keys(), 'Leak')
    submit(status=409)
    path = links+'/'+r['id']
    call('patient', path, status=404)
    call('patient', path+'/cancel', status=404, method='POST')
    check(not call(owner, personal)['items'], 'Premature access')
    p, child = [call(desk, staff+'/patients', dict(fullName=n, administrativeNotes='Synthetic desk note'), 201)
                for n in (base['fullName'], 'Synthetic Child')]
    read = personal+'/'+a+'/'+p['id']
    call('patient', read, status=403)
    approval = dict(patientId=p['id'], method='IN_PERSON', identity='VERIFIED', relationshipCheck='VERIFIED',
                    patientMatch='VERIFIED', consent='NOT_APPLICABLE', authority='NOT_APPLICABLE',
                    relationship='SELF', basis='IDENTITY', cccd=value)
    approve = staff+path+'/approve'
    for w in ('doctor','assistant','patient',owner,'outside'):
        call(w, staff+links, status=403)
        call(w, approve, approval, 403)
    call('outside', '/clinics/'+b+path+'/approve', approval, 404)
    for k in approval:
        call(desk, approve, {key:v for key,v in approval.items() if key!=k}, 400)
    call(desk, approve, dict(approval,patientId=child['id']),400)
    for extra in [dict(note='free text'), dict(documentImage='synthetic')]:
        call(desk, approve, {**approval, **extra}, 400)
    wrong=('0' if value[0]!='0' else '1')+value[1:]
    call(desk,approve,dict(approval,cccd=wrong),400)
    call('admin',staff+'/patients/'+p['id']+'/archive',dict(version=1))
    call(desk,approve,approval,400)
    call('admin',staff+'/patients/'+p['id']+'/restore',dict(version=2))
    check(value not in str(call(desk,staff+path)), 'Identity disclosure')
    call(desk, staff+path+'/question', {'question':'IDENTITY'},201)
    call(desk, approve, approval,409)
    call(owner, path+'/respond', {'answer':'WILL_PRESENT'},201)
    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(lambda w:call(w,approve,approval,(201,409))[0], [desk,'admin']))
    check(sorted(results)==[201,409], 'Approval race')
    check(not call(owner,'/clinics'), 'Role escalation')
    grant = call(owner,read)
    check(set(grant['patient'])=={'fullName','patientCode','dateOfBirth'}, 'Projection')
    call(owner, personal+'/'+b+'/'+p['id'],status=403)
    call('patient','/me/patient-access/'+grant['id']+'/relinquish',status=404,method='POST')
    call('admin',staff+'/patients/'+p['id']+'/archive',dict(version=3))
    call(owner,read,status=403)
    call('admin',staff+'/patients/'+p['id']+'/restore',dict(version=4))
    approval.pop('cccd')
    family = dict(approval, relationship='PARENT',basis='PARENTAL_AUTHORITY',authority='VERIFIED',patientId=child['id'])
    for w in [owner,'patient']:
        rid = submit(w, fullName=child['fullName'],relationship='PARENT')['id']
        end = staff+links+'/'+rid+'/approve'
        call(desk,end,dict(family,authority='NOT_APPLICABLE'),400)
        call(desk if w == owner else 'admin',end,family,201)
    check(not call(owner,'/clinics'), 'Receptionist approval changed membership')
    check(len(call(owner,personal)['items'])==2,'Missing family')
    child_read = personal+'/'+a+'/'+child['id']
    second = call('patient',child_read)
    member = call('patient','/clinics')[0]['id']
    for status in ['SUSPENDED','ACTIVE']:
        call('admin',staff+'/members/'+member+'/status',{'status':status},method='PATCH')
        call('patient',child_read,status=403 if status=='SUSPENDED' else 200)
    sql("UPDATE users SET status='DISABLED' WHERE id='"+users['patient']+"'")
    call('patient',child_read,status=403)
    sql("UPDATE users SET status='ACTIVE' WHERE id='"+users['patient']+"'")
    revoke = staff+'/patient-access/'+grant['id']+'/revoke'
    reason = dict(reason='AUTHORITY_ENDED')
    call('doctor',revoke,reason,403)
    call(desk,revoke,reason,201)
    call(owner,read,status=403)
    events=call('admin',staff+path+'/events')['items']
    check({'PATIENT_LINK_REQUEST_CREATED','PATIENT_LINK_REQUEST_INFO_REQUESTED',
           'PATIENT_LINK_REQUEST_RESPONDED','PATIENT_LINK_REQUEST_APPROVED',
           'PATIENT_ACCESS_GRANTED','PATIENT_ACCESS_REVOKED'} <= {e['action'] for e in events},'Missing trail')
    call('doctor',staff+path+'/events',status=403)
    own = call(owner,child_read)
    call(owner,'/me/patient-access/'+own['id']+'/relinquish',status=201,method='POST')
    call(owner,child_read,status=403)
    call('patient',child_read)
    call('admin',staff+'/patient-access/'+second['id']+'/revoke',reason,201)
    self_path = staff+links+'/'+submit(desk)['id']
    call(desk,self_path+'/approve',approval,403)
    # The independent-review check is tied to user identity across roles.
    reviewer_roles = staff+'/members/'+call(desk,'/clinics')[0]['id']+'/roles'
    call('admin',reviewer_roles,dict(role='ADMIN'),201)
    call(desk,self_path+'/approve',approval,403)
    call(desk,self_path+'/reject',dict(reason='NO_AUTHORITY'),403)
    call('admin',reviewer_roles+'/ADMIN',method='DELETE')
    call('admin',self_path+'/question',dict(question='AUTHORITY'),201)
    call(desk,self_path[len(staff):]+'/respond',dict(answer='UNAVAILABLE'),201)
    call('admin',self_path+'/reject',dict(reason='NO_AUTHORITY'),201)
    rejected=call('admin',self_path+'/events')['items']
    check({e['action'] for e in rejected}=={
        'PATIENT_LINK_REQUEST_CREATED','PATIENT_LINK_REQUEST_INFO_REQUESTED',
        'PATIENT_LINK_REQUEST_RESPONDED','PATIENT_LINK_REQUEST_REJECTED'},'Rejection trail')
    call(desk,read,status=403)
    call('admin',self_path+'/approve',approval,409)
    for i in range(4):
        own_path = links+'/'+submit()['id']
        call(owner,own_path+'/cancel',status=201,method='POST')
        call(desk,staff+own_path+'/approve',approval,409)
    submit(status=429)
    check(sql("""SELECT COUNT(*) FROM link_requests WHERE fingerprint IS NOT NULL OR phone IS NOT NULL""")=='0','Retention')
    check(sql("""SELECT COUNT(*) FROM link_events WHERE action='PATIENT_ACCESS_GRANTED'""")=='3','Grant audit')
    check(sql("""SELECT COUNT(*) FROM link_events WHERE action IN ('PATIENT_ACCESS_REVOKED','PATIENT_ACCESS_RELINQUISHED')""")=='3','Revoke audit')
    rid=submit('assistant',relationship='SPOUSE')['id']
    partner=dict(approval,relationship='SPOUSE',basis='CONSENT')
    review=staff+links+'/'+rid+'/approve'
    call(desk,review,partner,400)
    call(desk,review,dict(partner,consent='VERIFIED'),201)
    call('assistant',read)
    repeat=submit('assistant',relationship='SPOUSE')['id']
    call(desk,staff+links+'/'+repeat+'/approve',dict(partner,consent='VERIFIED'),409)
    call('assistant',links+'/'+repeat+'/cancel',status=201,method='POST')
    member=call('assistant','/clinics')[0]['id']
    call(desk,staff+'/members/'+member+'/roles',dict(role='PATIENT'),403)
    # Exercise an existing restricted membership without changing role fixtures permanently.
    sql("UPDATE clinic_memberships SET status='REVOKED' WHERE id='"+member+"'")
    call('assistant',read,status=403)
    check(not call('assistant',personal)['items'],'Restricted member')
    sql("UPDATE clinic_memberships SET status='ACTIVE' WHERE id='"+member+"'")
    call('assistant','/me/patient-access/'+call('assistant',read)['id']+'/relinquish',status=201,method='POST')
    call('assistant',staff+'/patients')
    rid=submit('assistant')['id']
    sql("UPDATE link_requests SET created_at=now()-interval '31 days' WHERE id='"+rid+"'")
    call(desk,staff+links+'/'+rid+'/expire',status=201,method='POST')
    check(call('assistant',links+'/'+rid)['status']=='EXPIRED','Expiry')
    # The same guardian may have two grants, and another guardian can share a child.
    for w,target in [('patient',p),('patient',child),('multi',child)]:
        rid=submit(w,fullName=target['fullName'],relationship='LEGAL_GUARDIAN')['id']
        evidence=dict(family,relationship='LEGAL_GUARDIAN',basis='GUARDIANSHIP',patientId=target['id'])
        call(desk,staff+links+'/'+rid+'/approve',evidence,201)
    shared=call('patient',child_read)
    withdrawal=staff+'/patient-access/'+shared['id']+'/revoke'
    with ThreadPoolExecutor(2) as pool:
        outcomes=list(pool.map(lambda w:call(w,withdrawal,reason,(201,409))[0], ['admin',desk]))
    check(sorted(outcomes)==[201,409],'Revoke race')
    call('patient',child_read,status=403)
    call('patient',read)
    call('multi',child_read)
    print('PASS link evidence, personal scope, concurrency, family access, withdrawal and audit')
