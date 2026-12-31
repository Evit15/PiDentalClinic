"""Synthetic HTTP and concurrent PostgreSQL checks in the disposable stack."""


def examine(call, staff, source, source_id, blocked, race, check, sql):
    base = staff + '/clinical/'
    link = dict(source=source, sourceId=source_id)

    def start():
        return call('doctor', base+'open', link, 201)

    call('multi', base+'open', link, 404)
    call('doctor', base+'open', dict(link, patientId=source_id), 400)
    a, b = race(start, start)
    check(a == b and a['status'] == 'DRAFT', 'Duplicate encounter')
    blocked()
    path = base+a['id']
    sign = dict(version=1, confirm=True)
    addition = dict(sign, sequence=1, reason='Test', content='Synthetic addition')
    for actor in ('admin', 'receptionist', 'patient', 'assistant', 'outside', 'booking-owner', 'inactive', 'multi'):
        denied = 404 if actor == 'multi' else 403
        call(actor, path, status=denied)
        call(actor, path+'/sign', sign, denied)
        call(actor, path+'/addenda', addition, denied)
    call('doctor', path+'/sign', dict(sign, confirm=False), 400)
    call('doctor', path+'/sign', sign, 400)
    call('doctor', path+'/addenda', addition, 409)
    draft = dict(version=1, dentition='MIXED', allergyConfirmed=False,
                 allergies=[], diagnoses=[], findings=[])
    call('doctor', path+'/draft', dict(draft, signedAt='fake'), 400)
    call('doctor', path+'/draft', dict(draft, history='x'*1501), 400)
    call('doctor', path+'/draft', dict(draft, diagnoses=[dict(description='Test', uncertain=False, tooth=99)]), 400)
    call('doctor', path+'/draft', dict(draft, findings=[dict(tooth=11, kind='CARIES', surface='OCCLUSAL')]), 400)
    call('doctor', path+'/draft', dict(draft, findings=[dict(tooth=11, kind='SOUND', encounterId=a['id'])]), 400)
    call('multi', path+'/draft', draft, 404)
    call('doctor', path+'/draft', draft, 201)
    call('doctor', path+'/draft', draft, 409)
    draft.update(version=2, allergyConfirmed=True, allergyStatus='KNOWN',
                 allergies=[dict(substance='Test A', reaction='Test B')],
                 findings=[dict(tooth=55, kind='CARIES', surface='OCCLUSAL'),
                           dict(tooth=55, kind='RESTORATION_PRESENT')],
                 diagnoses=[dict(description='Chưa xác định', uncertain=True),
                            dict(description='Test', uncertain=False, tooth=11)],
                 complaint='Synthetic complaint', assessment='Test assessment')

    def save():
        return call('doctor', path+'/draft', draft, (201, 409))

    check(sorted(x[0] for x in race(save, save)) == [201, 409], 'Draft race')
    draft.update(version=3)
    sign.update(version=3)

    def finalize():
        return call('doctor', path+'/sign', sign, (201, 409))

    result = race(save, finalize)
    check(sorted(x[0] for x in result) == [201, 409], 'Save and sign race')
    sign.update(version=4 if result[0][0] == 201 else 3)
    pair = race(finalize, finalize)
    check(pair[0] == pair[1] and pair[0][0] == 201, 'Idempotent signing')
    original = pair[0][1]
    check(original['signedAt'] and original['status']=='SIGNED', 'Signing metadata')
    call('doctor', path+'/draft', dict(draft, version=original['version']), 409)
    call('doctor', path, status=404, method='DELETE')
    addition.update(version=original['version'])
    call('doctor', path+'/addenda', dict(addition, reason=' '), 400)

    from urllib.parse import urlencode
    timeline=path+'/history'
    old=call('doctor',timeline+'?limit=1')
    cursor=timeline+'?'+urlencode(dict(limit=1,cursor=old['next']))
    following=call('doctor',cursor)['entries']

    def append():
        return call('doctor', path+'/addenda', addition, (201,409))

    check(sorted(x[0] for x in race(append, append)) == [201,409], 'Duplicate addendum')
    check(call('doctor',cursor)['entries']==following, 'Later addition disturbed page boundary')
    additions=call('doctor',timeline+'?kind=ADDENDUM')['entries']
    check(any(e['source']==a['id'] for e in additions),'Missing new signed addition')
    check(call('doctor',timeline+'?kind=FINDING&tooth=55&surface=OCCLUSAL')['entries'],'Missing primary finding')
    check(call('doctor',timeline+'?kind=DIAGNOSIS&tooth=11&encounter=SIGNED')['entries'],'Missing permanent diagnosis')
    signed = start()
    check(len(signed['addenda']) == 1 and dict(signed, addenda=[]) == original, 'Original changed')
    check('Synthetic complaint' not in str(call('receptionist', staff+'/daily-schedule')), 'Clinical leak')
    eid = a['id']
    for table in ('encounters','findings','diagnoses','allergies','addenda','clinical_events'):
        field = 'id' if table == 'encounters' else 'encounter_id'
        for operation in ('DELETE FROM '+table, f'UPDATE {table} SET {field}={field}'):
            sql(f"""DO $$ BEGIN
                BEGIN {operation} WHERE {field}='{eid}';
                EXCEPTION WHEN raise_exception THEN RETURN; END;
                RAISE EXCEPTION 'Protection failed';
                END $$""")
    check(sql(f"""SELECT count(*) FROM clinical_events WHERE encounter_id='{eid}'
          AND author_id='{a['authorId']}' AND action IN ('SIGN','APPEND')""")=='2','Clinical audit')
    print('PASS clinical HTTP, races, audit and SQL protections', source)
