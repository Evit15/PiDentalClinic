"""Read-only assertions after isolated billing cancellation and replacement."""
def verify(api, request, tokens, check, sql):
    clinic = request(api+'/clinics',token=tokens['admin'])[0]['clinic']['id']
    base = api+'/clinics/'+clinic+'/reports?view='

    def get(view, who='admin', status=200):
        return request(base+view,token=tokens[who],expected=status)

    for who in ('outside','inactive','assistant','booking-owner','patient'):
        get('operations',who,403)
    for view in ('finance','services','doctors','management','outstanding'):
        for who in ('doctor','receptionist'):
            get(view,who,403)
    get('operations','doctor',403)
    get('personal','receptionist',403)
    get('personal&doctorId='+clinic,'doctor',400)
    get('operations&period=custom&from=2020-01-01&to=2026-01-01','admin',400)
    get('services&page=0','admin',400)
    audit = """SELECT count(*) FROM schedule_events WHERE action='REPORT_READ'"""
    before = int(sql(audit))
    ops = get('operations')
    shared=get('operations','receptionist')
    for row in (ops,shared):
        check(row.pop('generatedAt') and row['timeZone']=='Asia/Ho_Chi_Minh','Clock metadata')
    check(ops == shared and
          not {'gross','procedures','outstanding','items'}.intersection(ops),'Shared operations')
    personal = get('personal','doctor')
    check('procedures' in personal and not {'newPatients','uniquePatients','returningPatients',
          'outstanding','items'}.intersection(personal),'Doctor projection')
    for view in ('services','doctors'):
        rows = get(view)['items']
        check(len(rows)<=25 and all(set(r)<= {'id','name','code','visits','procedures','served','assigned','unbilled','gross','quantity','manual','lineGross','lineNet','manualGross'} for r in rows),'Group privacy')
    check(int(sql(audit))==before+5,'Report audit')
    get('operations&grouping=year','admin',400)
    get('services&doctorId='+clinic,'admin',400)
    get('personal','multi')
    get('management','multi',403)
    check(get('outstanding&page=2')['items']==[],'Debt pagination')
    for view,key in [('doctors','doctorId'),('services','serviceId')]:
        page=get(view+'&grouping=week')
        check(page['items'] and page['grouping']=='week','Missing historical activity')
        target=page['items'][0]['id']
        detail=get(view+'&'+key+'='+target)
        check(detail['items'] and all(r['id']==target for r in detail['items']),'Group filter')
    report = get('finance')
    management=get('management&period=month')
    check(management['finance']['netInvoiced']==report['netInvoiced'],'Management reconciliation')
    start,end = report['from'],report['to']
    def period(field):
        return f"({field} AT TIME ZONE 'Asia/Ho_Chi_Minh')::date BETWEEN '{start}' AND '{end}'"
    def total(field):
        return int(sql(f"""SELECT coalesce(sum(total),0) FROM invoices WHERE clinic_id='{clinic}'
            AND issued_at IS NOT NULL AND {period(field)}"""))
    issued,cancelled = total('issued_at'),total('cancelled_at')
    check(report['issued']==str(issued) and report['cancelled']==str(cancelled)
          and report['netInvoiced']==str(issued-cancelled),'Invoice events')
    expected = sql(f"""SELECT coalesce(sum(i.gross),0) FROM invoices v JOIN invoice_items i ON v.id=i.invoice_id
        JOIN dental_procedures p ON p.id=i.procedure_id WHERE v.clinic_id='{clinic}'
        AND p.status='COMPLETED' AND v.status='ISSUED' AND {period('p.completed_at')}""")
    check(report['gross']==expected,'Replacement gross')
    empty = get('finance&period=custom&from=2001-01-01&to=2001-01-01')
    check(empty['empty'] and empty['outstanding']==report['outstanding'] and
          empty['available']==report['available'] and empty['receipts']=='0','Current balances')
    print('PASS reporting views, bounds, audit, replacement gross and current balances')
