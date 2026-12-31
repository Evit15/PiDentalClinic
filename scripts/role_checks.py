"""Exercise live guarded endpoints with real Auth Emulator ID tokens."""
from concurrent.futures import ThreadPoolExecutor


def exercise(api, request, tokens, users, check):
    def call(actor, path, body=None, status=200, method=None):
        return request(api+path, body, tokens[actor], status, method)

    def own(actor):
        return call(actor, '/auth/me')['memberships']

    check(not own('unassigned'), 'Unexpected automatic membership')
    a = own('admin')[0]
    b = own('outside')[0]
    primary = '/clinics/'+a['clinic']['id']
    secondary = '/clinics/'+b['clinic']['id']
    members = primary+'/members'
    other = secondary+'/members'
    check(primary != secondary, 'Expected separate clinics')
    call('admin', '/bootstrap', {}, 404, 'POST')
    call('admin', other, status=403)
    call('outside', members, status=403)
    call('admin', members+'/'+b['id'], status=404)
    call('admin', members+'/'+b['id']+'/roles', {'role': 'DOCTOR'}, 404)
    call('admin', members, {'userId': users['doctor'], 'roles': ['ADMIN']}, 400)
    call('admin', members+'?page=0', status=400)
    admin = members+'/'+a['id']
    call('admin', admin+'/roles', {'role': 'DOCTOR'}, 403)
    call('admin', admin+'/roles/ADMIN', status=409, method='DELETE')
    call('admin', admin+'/status', {'status': 'SUSPENDED'}, 409, 'PATCH')
    ids = {}
    for name in ('doctor', 'assistant', 'receptionist', 'patient', 'multi', 'both', 'inactive'):
        row = call('admin', members, {'userId': users[name]}, 201)
        ids[name] = members+'/'+row['id']
        roles = {'multi': ['DOCTOR', 'PATIENT'], 'both': ['DOCTOR'],
                 'inactive': ['ADMIN']}.get(name, [name.upper()])
        for role in roles:
            call('admin', ids[name]+'/roles', {'role': role}, 201)
        call(name, ids[name]+'/roles', {'role': 'ADMIN'}, 403)
    call('admin', members, {'userId': users['doctor']}, 409)
    call('admin', ids['doctor']+'/roles', {'role': 'DOCTOR'}, 409)
    call('admin', ids['doctor']+'/roles', {'role': 'OTHER'}, 400)
    call('unassigned', members, status=403)
    call('unassigned', admin+'/roles', {'role': 'ADMIN'}, 403)
    check(len(call('admin', members+'?search=doctor')['items']) == 1, 'Member filter')
    check(len(own('multi')[0]['roles']) == 2, 'Missing role')
    call('admin', ids['inactive']+'/status', {'status': 'SUSPENDED'}, method='PATCH')
    call('inactive', members, status=403)
    check(not own('inactive'), 'Suspension not immediate')
    call('inactive',primary+'/reports?view=finance',status=403)
    call('admin', ids['inactive']+'/status', {'status': 'ACTIVE'}, method='PATCH')
    call('inactive', members)
    call('admin', ids['inactive']+'/roles/ADMIN', method='DELETE')
    call('inactive', members, status=403)
    call('admin', ids['inactive']+'/status', {'status': 'REVOKED'}, method='PATCH')
    call('inactive', members, status=403)
    second = other+'/'+call('outside', other, {'userId': users['both']}, 201)['id']
    call('outside', second+'/roles', {'role': 'PATIENT'}, 201)
    check(len(own('both')) == 2, 'Missing clinic')
    call('both', members, status=403)
    call('both', other, status=403)
    call('admin', ids['multi']+'/roles', {'role': 'ADMIN'}, 201)
    call('multi', members)
    # Two admins concurrently revoke themselves. Exactly one must succeed.
    def remove(actor):
        target = admin if actor == 'admin' else ids['multi']
        return call(actor, target+'/roles/ADMIN', status=(200, 409), method='DELETE')[0]
    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = list(pool.map(remove, ['admin', 'multi']))
    check(sorted(outcomes) == [200, 409], 'Last administrator race')
    if outcomes[0] == 200:
        call('multi', admin+'/roles', {'role': 'ADMIN'}, 201)
        call('admin', ids['multi']+'/roles/ADMIN', method='DELETE')
    call('multi', members, status=403)
    check(set(own('multi')[0]['roles']) == {'DOCTOR', 'PATIENT'}, 'Unrelated role lost')
    logs = call('admin', primary+'/role-audit-logs')['items']
    check({'GRANT', 'REVOKE'} <= {event['action'] for event in logs}, 'Missing history')
    check(all(event['clinicId'] == a['clinic']['id'] for event in logs), 'Audit leak')
    call('outside', primary+'/role-audit-logs', status=403)
    print('PASS two clinics, RBAC, audit, suspension, revocation and last-admin race')
