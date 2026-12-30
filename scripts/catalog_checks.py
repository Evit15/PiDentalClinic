"""Synthetic catalog scenarios on the runner-owned database."""
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4


def verify_catalog(api, request, tokens, check):
    def call(who, path, body=None, status=200, method=None):
        return request(api + path, body, tokens[who], status, method)

    admin, doctor = 'admin', 'doctor'
    a, b = ['/clinics/' + call(w, '/clinics')[0]['clinic']['id'] for w in (admin, 'outside')]
    cats, services = a + '/service-categories', a + '/services'
    request(api + services, expected=401)
    request(api + services, token='invalid', expected=401)
    for w in ('inactive', 'patient', 'unassigned', 'outside'):
        call(w, services, status=403)
        call(w, cats, status=403)
    group = call(doctor, cats, dict(name='Điều trị'), 201)
    category = cats + '/' + group['id']
    call(admin, cats, dict(name='  DIEU   TRI '), 409)
    call(admin, category, dict(sortOrder=3, version=1), method='PATCH')
    call(doctor, category, dict(description='Synthetic', version=2), method='PATCH')
    other = call(admin, cats, dict(name='Dự phòng'), 201)
    foreign = call('outside', b + '/service-categories', dict(name='Điều trị'), 201)
    base = dict(name='Trám răng', currentPrice='100', categoryId=group['id'], estimatedDurationMinutes=30)
    for bad in [dict(currentPrice=x) for x in ['-1', '1.1', 100, '1000000000000']] + [
            dict(categoryId=foreign['id']), dict(categoryId=str(uuid4())), dict(currency='USD'),
            dict(estimatedDurationMinutes=0), dict(estimatedDurationMinutes=1441), dict(clinicId=b),
            dict(serviceCode='DV000003'), dict(role='ADMIN'), dict(name=' '), dict(createdBy=str(uuid4()))]:
        call(doctor, services, {**base, **bad}, 400)
    submission = dict(base, submissionId=str(uuid4()))
    first = call(doctor, services, submission, 201)
    call(doctor, services, submission, 409)
    call(admin, services+'/'+first['id'],dict(version=1,categoryId=foreign['id']),400,'PATCH')
    snapshot = first['currentPrice']
    path = services + '/' + first['id']
    history = path + '/price-history'
    audit = path + '/audit-logs'
    check(snapshot == '100' and first['serviceCode'] == 'DV000001', 'Initial service')
    for w in ('receptionist', 'assistant', 'patient', 'unassigned', 'inactive', 'outside'):
        call(w, cats, dict(name='Denied'), 403)
        call(w, services, base, 403)
        call(w, path, dict(version=1, currentPrice='50'), 403, 'PATCH')
        call(w, history, status=403)
        if w in ('receptionist', 'assistant'):
            call(w, path)
            call(w, category)
            call(w, services+'?status=ARCHIVED', status=403)
    for w in ('receptionist', 'assistant', doctor, 'outside'):
        for target in (category, path):
            call(w, target+'/audit-logs', status=403)
            for action in ('archive','restore'):
                call(w, target+'/'+action, dict(version=1), 403)
    for target in (category, path):
        local = b + target[len(a):]
        call('outside', target, status=403)
        call('outside', local, status=404)
        call('outside', local, dict(version=1,name='Denied'),404,'PATCH')
        for action in ('archive','restore'):
            call('outside', local+'/'+action, dict(version=1),404)
    call('outside', b+history[len(a):], status=404)
    call('outside', b+'/services', base, 400)
    call(admin, category+'/archive',dict(version=3),409)
    call(doctor,path,dict(version=1,currentPrice='100',description='Synthetic'),method='PATCH')
    check(len(call(doctor,history)['items']) == 1, 'Repeated price')
    def change(w):
        return call(w,path,dict(version=2,currentPrice='120'),(200,409),'PATCH')[0]
    with ThreadPoolExecutor(3) as pool:
        check(sorted(pool.map(change,[doctor,admin])) == [200,409], 'Price race')
        def create(name):
            return call(admin,services,dict(base,name=name,currentPrice='0',categoryId=other['id']),201)
        rows=list(pool.map(create,['Cạo vôi','Nhổ răng','Tư vấn']))
    check(all(r['currentPrice']=='0' for r in rows), 'Zero prices')
    moved = services+'/'+rows[0]['id']
    call(admin,moved,dict(version=1,currentPrice='50000'),method='PATCH')
    call(doctor,moved,dict(version=2,currentPrice='55000'),method='PATCH')
    check([r['newPrice'] for r in call(admin,moved+'/price-history')['items']]==
          ['55000','50000','0'], 'Price chain')
    check(len({r['serviceCode'] for r in rows+[first]})==4,'Concurrent codes')
    check(call(doctor,services+'?search=tram')['items']==[call(admin,path)],'Accent search')
    check(call(admin,services+'?search=dv000001')['items'][0]['id']==first['id'],'Code search')
    pages=[call('assistant',services+'?categoryId='+other['id']+'&pageSize=2&page='+str(i)) for i in (1,2)]
    check(pages[0]['hasMore'] and not pages[1]['hasMore'] and
          {r['id'] for p in pages for r in p['items']}=={r['id'] for r in rows},'Pagination')
    call(admin,services+'?pageSize=51',status=400)
    for _ in range(2):
        call(admin,path+'/archive',dict(version=3))
    check(not call(admin,services+'?search=tram')['items'],'Archived listing')
    call('assistant',path,status=403)
    call(doctor,path,dict(version=4,name='Denied'),409,'PATCH')
    call(admin,category+'/archive',dict(version=3))
    call(doctor,services,base,400)
    call(admin,path+'/restore',dict(version=4),400)
    call(admin,category+'/restore',dict(version=4))
    check(call(admin,path)['status']=='ARCHIVED','Implicit restoration')
    restored=call(admin,path+'/restore',dict(version=4))
    prices=call(doctor,history)['items']
    check(restored['serviceCode']==first['serviceCode'] and restored['currentPrice']=='120' and
          snapshot=='100' and [(r['previousPrice'],r['newPrice']) for r in prices]==[('100','120'),(None,'100')], 'Historical prices')
    events=call(admin,audit)['items']
    check({r['action'] for r in events}=={'SERVICE_CREATED','SERVICE_UPDATED','SERVICE_PRICE_CHANGED',
          'SERVICE_ARCHIVED','SERVICE_RESTORED'} and all(r['actorId'] and r['changedFields'] for r in events), 'Service audit')
    price=next(r for r in events if r['action']=='SERVICE_PRICE_CHANGED')
    check(price['previousPrice']=='100' and price['newPrice']=='120' and price['actorId']==prices[0]['changedBy'] and
          sum(r['requestId']==price['requestId'] for r in events)==2,'Price audit')
    check({r['action'] for r in call(admin,category+'/audit-logs')['items']}==
          {'SERVICE_CATEGORY_'+v for v in ('CREATED','UPDATED','ARCHIVED','RESTORED')},'Category audit')
    member=a+'/members/'+call(doctor,'/clinics')[0]['id']
    call(admin,member+'/roles/DOCTOR',method='DELETE')
    call(doctor,services,status=403)
    call(admin,member+'/roles',dict(role='DOCTOR'),201)
    print('PASS catalog permissions, clinic isolation, concurrent codes, snapshots, price changes and audit')
