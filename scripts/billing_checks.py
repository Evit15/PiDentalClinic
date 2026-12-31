"""Synthetic billing checks after clinical fixtures in the isolated runner."""
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4


def verify(api, request, tokens, check, sql):
    admin, desk = 'admin', 'receptionist'
    clinic = request(api+'/clinics', token=tokens[admin])[0]['clinic']['id']
    url = api+'/clinics/'+clinic+'/invoices'
    def get(path='', who=desk, expected=200):
        return request(url+path, token=tokens[who], expected=expected)
    def send(kind, row=None, who=desk, expected=201, **fields):
        data = dict(kind=kind, requestId=str(uuid4()))
        if row:
            data.update(invoiceId=row['id'], version=row['version'])
        data.update(fields)
        return request(url, data, tokens[who], expected)
    def race(a,b):
        with ThreadPoolExecutor(2) as pool:
            return list(pool.map(lambda job: job(), (a,b)))
    for who in ('assistant','doctor','patient','outside','booking-owner','inactive'):
        get('',who,403)
    patient,procedure = sql(f"""SELECT e.patient_id,p.id FROM dental_procedures p
        JOIN encounters e ON e.id=p.encounter_id JOIN patients x ON x.id=e.patient_id
        JOIN services s ON s.id=p.service_id WHERE e.clinic_id='{clinic}' AND x.status='ACTIVE'
        AND e.status='SIGNED' AND p.status='COMPLETED' ORDER BY s.status='ACTIVE',p.id LIMIT 1""").split('|')
    service = sql(f"SELECT id FROM services WHERE clinic_id='{clinic}' AND name='Mobile Booking'")
    def draft():
        return send('CREATE',patientId=patient)
    def proc(row, expected=201):
        return send('PROCEDURE',row,expected=expected,procedureId=procedure)
    def manual(row):
        return send('MANUAL_SERVICE',row,quantity=1,confirmed=True,serviceId=service)
    def issue(row,expected=201):
        return send('ISSUE',row,confirmed=True,expected=expected)
    def cancel(row,who=desk,expected=201):
        return send('CANCEL',row,who,expected,confirmed=True,reason='Test')
    path='/procedures/'+patient
    before=get(path)
    check(all(set(p)=={'id','serviceName','serviceCode','completedAt','eligible','allocated','unitPrice'} for p in before),'Projection')
    a,b=draft(),draft()
    issue(a,400)
    send('CREATE',patientId=patient,total='1',expected=400)
    pair=race(lambda:proc(a,(201,409)),lambda:proc(b,(201,409)))
    check(sorted(x[0] for x in pair)==[201,409],'Reservation race')
    row=next(x[1] for x in pair if x[0]==201)
    cancel(b if row['id']==a['id'] else a)
    proc(row,409)
    send('QUANTITY',row,itemId=row['items'][0]['id'],quantity=2,expected=400)
    row=manual(row)
    item=row['items'][1]['id']
    row=send('QUANTITY',row,itemId=item,quantity=2)
    for who,expected in [(desk,403),(admin,201)]:
        for kind,fields in [('REFRESH',{}),('OVERRIDE',dict(value='500000')),('DISCOUNT',dict(value='100000',discountKind='FIXED'))]:
            result=send(kind,row,who,expected,itemId=item,reason='Test',**fields)
            if who==admin:
                row=result
    send('REMOVE',row,itemId=item,expected=403)
    send('QUANTITY',row,itemId=item,quantity=3,expected=403)
    row=send('DISCOUNT',row,admin,reason='Test',discountKind='BPS',value='1000')
    base=int(row['items'][0]['unitPrice'])+900000
    check(int(row['total'])==base-(base+5)//10,'Discount calculation')
    pair=race(lambda:issue(row,(201,409)),lambda:issue(row,(201,409)))
    check(sorted(x[0] for x in pair)==[201,409],'Issue race')
    issued=next(x[1] for x in pair if x[0]==201)
    cancel(issued,desk,403)
    send('REMOVE',issued,admin,409,itemId=item)
    proc(draft(),409)
    def one_winner(action):
        outcomes = race(action, action)
        check(sorted(status for status, _ in outcomes) == [201, 409], 'Concurrent mutation')
        return next(data for status, data in outcomes if status == 201)

    cancelled = one_winner(lambda: cancel(issued, admin, (201, 409)))
    check(get(path)==before and cancelled['number']==issued['number'] and cancelled['total']==issued['total'],'Release')
    send('REPLACE',cancelled,desk,403)
    replacement = one_winner(lambda: send('REPLACE', cancelled, admin, (201, 409)))
    send('REPLACE',cancelled,admin,409)
    second=issue(proc(replacement))
    check(second['number']!=issued['number'] and second['replacementFor']==issued['id'],'Replacement')
    audit='/'+issued['id']+'/audit'
    get(audit,desk,403)
    check(len(get(audit,admin))==cancelled['version'],'Audit completeness')
    x=send('DISCOUNT',manual(draft()),admin,reason='Test',discountKind='BPS',value='10000')
    y=manual(draft())
    first,last=race(lambda:issue(x),lambda:issue(y))
    check(first['total']=='0' and first['number']!=last['number'],'Concurrent numbering')
    trial = manual(draft())
    send('LINK', trial, admin, 403, planId=str(uuid4()))
    line = trial['items'][0]['id']
    trial = one_winner(lambda: send('OVERRIDE', trial, admin, (201, 409),
                                    itemId=line, value='100000', reason='Test'))
    send('MANUAL_SERVICE', trial, desk, 403, quantity=1, confirmed=True, serviceId=service)
    trial = send('MANUAL_SERVICE', trial, admin, quantity=1, confirmed=True, serviceId=service)
    trial = one_winner(lambda: send('DISCOUNT', trial, admin, (201, 409),
                                    discountKind='FIXED', value='30000', reason='Test'))
    retry = str(uuid4())
    def repeat_issue():
        return send('ISSUE', trial, confirmed=True, requestId=retry)
    original, repeated = race(repeat_issue, repeat_issue)
    check(original == repeated and len(original['items']) == 2, 'Issue retry')
    catalog = api+'/clinics/'+clinic+'/services/'+service
    current = request(catalog, token=tokens[admin])
    request(catalog, dict(version=current['version'], currentPrice='200000'),
            tokens[admin], method='PATCH')
    check(get('/'+original['id']) == original, 'Repricing changed issued invoice')
    for table in ('invoice_events','invoices','invoice_items'):
        key='id' if table=='invoices' else 'invoice_id'
        for action in ('DELETE FROM '+table,'UPDATE '+table+' SET '+key+'='+key):
            sql(f"""DO $$ BEGIN BEGIN {action} WHERE {key}='{issued['id']}';
                EXCEPTION WHEN raise_exception THEN RETURN; END;
                RAISE EXCEPTION 'Failed billing guard'; END $$""")
    print('PASS billing authorization, calculation, audit, allocation and issue races')
    finance = api+'/clinics/'+clinic+'/finance/'+patient
    for who in ('assistant','doctor','patient','outside','booking-owner','inactive'):
        request(finance, token=tokens[who], expected=403)
    request(finance+'/audit', token=tokens[desk], expected=403)
    for op in ('payment-refund','deposit-refund','payment-reversal','deposit-reversal','allocation-reversal'):
        request(finance+'/'+op, dict(requestId=str(uuid4())), tokens[desk], 403)
    for fields in (dict(amount='0'), dict(amount=1), dict(method='CARD'),
                   dict(method='BANK_TRANSFER'), dict(total='3'), dict(actorId=patient)):
        payload = dict(requestId=str(uuid4()),amount='1',method='CASH')
        payload.update(fields)
        request(finance+'/deposit', payload, tokens[desk], 400)
    check(request(finance+'?invoiceId='+first['id'],token=tokens[desk])['invoice']['status']=='PAID',
          'Zero settlement')
    check(request(finance+'?invoiceId='+cancelled['id'],token=tokens[admin])['invoice'] is None,
          'Cancelled settlement')
    print('PASS financial REST permissions, validation and zero invoices')
