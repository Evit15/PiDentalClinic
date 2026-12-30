"""Live API checks. Called only after the disposable clinic fixtures exist."""
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote


def verify_patients(api, request, tokens, check):
    def clinic(name):
        return request(api+'/clinics', token=tokens[name])[0]['clinic']['id']

    a, b = clinic('admin'), clinic('outside')
    base = api+'/clinics/'+a+'/patients'
    other = api+'/clinics/'+b+'/patients'

    def call(path='', actor='admin', data=None, status=200, method=None, root=base):
        return request(root+path, data, tokens[actor], status, method)

    request(base, expected=401)
    request(base, token='invalid', expected=401)
    for name in ('patient', 'unassigned', 'inactive', 'outside'):
        call(actor=name, status=403)
        call(actor=name, data={'fullName': 'Synthetic'}, status=403)
    for data in ({'fullName': '  '}, {'gender': 'INVALID'}, {'dateOfBirth': '2023-02-29'},
                 {'dateOfBirth': '2999-01-01'}, {'email': 'x'}, {'phoneNumber': 'x'},
                 {'emergencyContactPhone': '123'}, {'patientCode': 'BN000001'},
                 {'clinicId': b}, {'createdBy': a}, {'status': 'ARCHIVED'}, {'userId': a}):
        call(data={'fullName': 'Test', **data}, status=400)
    child = call(data={'fullName': 'Bé Mây'}, status=201)
    check(child['phoneNumber'] is None and 'userId' not in child, 'Optional phone/account')
    fields = dict(fullName='Đặng Thị Ánh', phoneNumber='+84 912 345 678',
                  email='sample@example.test', dateOfBirth='2016-02-29',
                  administrativeNotes='Synthetic desk note')
    p = call(actor='receptionist', data=fields, status=201)
    path = '/'+p['id']
    check(p['dateOfBirth'] == fields['dateOfBirth'], 'Date changed')
    another = dict(fullName='Bé Hai', phoneNumber='0912345678', email=fields['email'])
    warning = call('/check-duplicates', 'receptionist', another)
    check(len(warning) == 1 and 'email' not in warning[0] and 'phoneNumber' not in warning[0],
          'Duplicate preview projection')
    call(data=another, status=409)
    q = call(data={**another, 'confirmDuplicates': True}, status=201)
    check(q['patientCode'] != p['patientCode'], 'Shared contact collided')
    for term, count in [('dang thi anh', 1), ('ĐẶNG', 1), ('0912345678', 2),
                        ('+84 912 345 678', 2), (p['patientCode'].lower(), 1)]:
        results = call('?search='+quote(term, safe=''))['items']
        check(len(results) == count and p['id'] in [r['id'] for r in results], 'Search mismatch')
    for name in ('doctor', 'assistant', 'receptionist'):
        check(call(actor=name)['items'], 'Missing patient list')
        call(path+'/archive', name, {'version': 1}, 403)
        call(path+'/restore', name, {'version': 1}, 403)
        call(path+'/audit-logs', name, status=403)
        call('?status=ARCHIVED', name, status=403)
        if name != 'receptionist':
            check('administrativeNotes' not in call(path, name), 'Excess fields')
            call(path, name, {'version': 1, 'fullName': 'Other'}, 403, 'PATCH')
            call(actor=name, data=fields, status=403)
            call('/check-duplicates', name, fields, 403)
    call(path, 'patient', status=403)
    call(path, 'outside', status=403)
    call('/check-duplicates', 'outside', fields, 403)
    check(not call('/check-duplicates', 'outside', fields, root=other), 'Cross-clinic matches')
    check(not call('?search=dang', 'outside', root=other)['items'], 'Cross-clinic list')
    call(path, 'outside', status=404, root=other)
    call(path, 'outside', {'version': 1, 'email': None}, 404, 'PATCH', other)
    call(path+'/archive', 'outside', {'version': 1}, 404, root=other)
    call(path+'/audit-logs', 'outside', status=404, root=other)
    outside = call(actor='outside', data=fields, status=201, root=other)
    check(outside['patientCode'] == child['patientCode'], 'Clinic counters not independent')
    for field in ('patientCode', 'clinicId', 'status', 'createdBy', 'updatedBy', 'archivedBy'):
        call(path, data={'version': 1, field: b}, status=400, method='PATCH')
    update = call(path, 'receptionist', {'version': 1, 'address': 'Test address'}, method='PATCH')
    check(update['patientCode'] == p['patientCode'], 'Code changed')

    def race(i):
        return call(path, data={'version': 2, 'address': 'Test '+str(i)},
                    method='PATCH', status=(200, 409))[0]

    def create(i):
        return call(data={'fullName': 'Fixture '+str(i)}, status=201)['patientCode']

    with ThreadPoolExecutor(max_workers=4) as pool:
        check(sorted(pool.map(race, range(2))) == [200, 409], 'Lost update')
        check(len(set(pool.map(create, range(8)))) == 8, 'Concurrent code collision')
    one = call('?pageSize=2&sort=name')
    two = call('?pageSize=2&page=2&sort=name')
    check(one['hasMore'] and len({i['id'] for i in one['items']+two['items']}) == 4, 'Pagination')
    call('?pageSize=51', status=400)
    archived = call(path+'/archive', data={'version': 3})
    check(call(path+'/archive', data={'version': 3}) == archived, 'Repeated archive')
    check(not call('?search=dang')['items'], 'Archive appeared in active list')
    check(call('?status=ARCHIVED')['items'][0]['id'] == p['id'], 'Missing archive')
    call(path, 'receptionist', status=404)
    call(path, data={'version': 4, 'address': 'Test'}, status=409, method='PATCH')
    restored = call(path+'/restore', data={'version': 4})
    check(restored == call(path+'/restore', data={'version': 4}), 'Repeated restore')
    check(restored['patientCode'] == p['patientCode'] and restored['email'] == fields['email']
          and restored['status'] == 'ACTIVE', 'Restoration lost data')
    events = call(path+'/audit-logs')['items']
    check([e['action'] for e in events] == ['PATIENT_RESTORED', 'PATIENT_ARCHIVED',
          'PATIENT_UPDATED', 'PATIENT_UPDATED', 'PATIENT_CREATED'], 'Audit history')
    check(events[2]['changedFields'] == ['address'] and fields['email'] not in str(events),
          'Audit contains personal data')
    # Verify revocation on the same token, then restore the synthetic role for Android.
    members = api+'/clinics/'+a+'/members'
    doctor = request(members+'?search=doctor', token=tokens['admin'])['items'][0]
    roles = members+'/'+doctor['id']+'/roles'
    request(roles+'/DOCTOR', token=tokens['admin'], method='DELETE')
    call(actor='doctor', status=403)
    request(roles, {'role': 'DOCTOR'}, tokens['admin'], 201)
    print('PASS patient API, projections, shared contacts, counters, conflicts, audit and isolation')
