"""Exercise the isolated scheduling API with the runner's Auth Emulator fixtures."""
from concurrent.futures import ThreadPoolExecutor


def verify_schedule(api, request, tokens, check, sql):
    def call(actor, path, body=None, status=200, method=None):
        return request(api + path, body, tokens[actor], status, method)

    clinic = '/clinics/' + call('admin', '/clinics')[0]['clinic']['id']
    docs = clinic + '/doctors'
    settings = clinic + '/scheduling-settings'
    logs = clinic + '/schedule-audit-logs'
    request(api + docs, expected=401)
    request(api + docs, token='invalid', expected=401)
    for actor in ('inactive', 'unassigned', 'outside', 'patient'):
        call(actor, docs, status=403)
    doctor = next(d['id'] for d in call('doctor', docs)['items'] if d['own'])
    path = docs + '/' + doctor
    date = '2099-01-05'
    read = path + '/schedule?date=' + date
    week = path + '/weekly-schedule'
    leave = path + '/schedule-exceptions/' + date
    preview = path + '/availability?date=' + date + '&durationMinutes='
    check(not call('doctor', preview+'45')['slots'], 'Unconfigured')
    for actor in ('outside', 'patient'):
        for url in (read, preview+'45'):
            call(actor, url, status=403)
    for actor in ('outside', 'patient', 'assistant', 'receptionist', 'multi'):
        call(actor, week, dict(version=1, intervals=[]), 403, 'PUT')
        call(actor, leave, dict(version=1), 403, 'DELETE')
    for actor in ('assistant', 'receptionist', 'doctor'):
        call(actor, read)
        call(actor, logs, status=403)
        call(actor, settings, dict(version=1, slotIntervalMinutes=5), 403, 'PATCH')
    foreign = call('outside', '/clinics')[0]['id']
    call('admin', read.replace(doctor, foreign), status=404)
    call('admin', week.replace(doctor, foreign), dict(version=1, intervals=[]), 404, 'PUT')
    call('doctor', read+'&days=32', status=400)
    for value in ['0', '1441', '1.5']:
        call('doctor', preview+value, status=400)

    def shift(a, b, day=1):
        return dict(weekday=day, startMinute=a, endMinute=b)

    hours = [shift(480, 720), shift(780, 1080), shift(480, 720, 2)]
    body = dict(version=1, intervals=hours)
    for extra in [dict(role='ADMIN'), dict(intervals=[dict(hours[0], clinicId=clinic)])]:
        call('admin', week, {**body, **extra}, 400, 'PUT')

    def race(url, data):
        with ThreadPoolExecutor(2) as pool:
            codes = list(pool.map(lambda actor: call(actor, url, data, (200, 409), 'PUT')[0],
                                  ['doctor', 'admin']))
        check(sorted(codes) == [200, 409], 'Schedule version race')
    race(week, body)
    historic = path + '/availability?date=2000-01-03&durationMinutes=15'
    history = call('doctor', historic)
    check(history['days'][0]['working'] and not history['slots'], 'Historical schedule')
    call('doctor', leave, dict(version=2, kind='FULL_DAY_OFF',
         intervals=[dict(startMinute=1, endMinute=2)]), 400, 'PUT')
    call('doctor', leave, dict(version=2, kind='REPLACE_DAY_SCHEDULE', intervals=[]), 400, 'PUT')
    for row in [shift(10, 20, 8), shift(10, 20, 0), shift(1, 1441), shift(1, 1),
                shift(710, 781), shift(700, 20), shift(-1, 2)]:
        call('doctor', week, dict(version=2, intervals=hours+[row]), 400, 'PUT')
    check(call('admin', read)['weekly'] == hours, 'Partial write')
    check(len(call('doctor', preview+'45')['slots']) == 32, 'Lunch gap')
    race(leave, dict(version=2, kind='FULL_DAY_OFF', intervals=[]))
    days = call('doctor', read)['days']
    check(not days[0]['working'] and days[1]['working'], 'Date isolation')
    block = dict(startMinute=510, endMinute=540)
    call('doctor', leave, dict(version=3, kind='BLOCK_INTERVALS', intervals=[block, block]), 400, 'PUT')
    call('doctor', leave, dict(version=3, kind='BLOCK_INTERVALS', intervals=[block]), method='PUT')
    check(len(call('doctor', preview+'45')['slots']) == 28, 'Block subtraction')
    call('doctor', leave, dict(version=4, kind='REPLACE_DAY_SCHEDULE', intervals=[block]), method='PUT')
    check(len(call('doctor', preview+'30')['slots']) == 1, 'Replacement')
    call('doctor', leave, dict(version=5), method='DELETE')
    check(call('doctor', read)['weekly'] == hours and len(call('doctor', preview+'45')['slots']) == 32, 'Restore')
    call('admin', settings, dict(version=1, slotIntervalMinutes=30), method='PATCH')
    call('admin', settings, dict(version=2, slotIntervalMinutes=15), method='PATCH')
    actions = {r['action'] for r in call('admin', logs)['items']}
    check({'DOCTOR_WEEKLY_SCHEDULE_UPDATED', 'CLINIC_SCHEDULING_SETTINGS_UPDATED'} |
          {'DOCTOR_SCHEDULE_EXCEPTION_'+a for a in ('CREATED', 'UPDATED', 'REMOVED')} == actions, 'Schedule audit')
    role = clinic + '/members/' + doctor + '/roles'
    call('admin', role+'/DOCTOR', method='DELETE')
    call('doctor', read, status=403)
    call('admin', preview+'45', status=404)
    call('admin', role, dict(role='DOCTOR'), 201)
    check(call('admin', read)['weekly'] == hours, 'Preserve history')
    call('admin', week, dict(version=6, intervals=[]), method='PUT')
    check(sql('SELECT count(*) FROM schedule_events') == '8', 'Only committed edits audited')
    print('PASS scheduling, clinic isolation, concurrent writes, availability and audit')
