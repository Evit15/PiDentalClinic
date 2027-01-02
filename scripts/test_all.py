"""Own a local test stack. Never borrow credentials or reset shared services."""
import json
import release_tracker as tracker
from contextlib import contextmanager
import android_runner as runner
import android_lifecycle
import android_devices as devices
from role_checks import exercise
from patient_checks import verify_patients
from access_checks import verify_links
from catalog_checks import verify_catalog
from appointment_checks import verify_appointments
from schedule_checks import verify_schedule
import os
from pathlib import Path
import re
import secrets
import shutil
import signal
import socket
import subprocess as sp
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path.cwd()
BACKEND = ROOT / 'backend'
PROJECT = 'demo-pidental-test'
API = 'http://127.0.0.1:18080/api/v1'
AUTH = 'http://127.0.0.1:9099'
PACKAGE = 'vn.pidental.pi_dental_clinic.automated'
DEFINE = '--dart-define=API_BASE_URL=http://10.0.2.2:18080'
FIXTURES = ('admin', 'doctor', 'receptionist', 'assistant', 'patient', 'unassigned','multi','both','inactive','outside')
env = {k: v for k, v in os.environ.items() if not k.startswith(
    ('ANDROID_KEY','ANDROID_PACKAGE_NAME','PIDENTAL_', 'STAFF_', 'VITE_', 'LINK_', 'GOOGLE_', 'FIREBASE_', 'GCLOUD_', 'DATABASE_', 'MIGRATION_', 'PG', 'TEST_DATABASE_'))}
if os.getenv('APP_ENV') not in (None,'test'):
    raise RuntimeError('Isolated test environment required')
env.update(APP_ENV='test',CI='true', NODE_ENV='test', NO_UPDATE_NOTIFIER='1')
http = urllib.request.build_opener(urllib.request.ProxyHandler({}))
services = []


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


class CommandFailure(RuntimeError):
    def __init__(self, args, code):
        # Do not display dynamic arguments such as account IDs or SQL.
        label = ' '.join(map(str, args[:2]))
        if args[:2] in (('npm', 'run'), ('node', '--test')):
            label += ' ' + args[2]
        elif args[:2] == ('flutter', 'build') and '-t' in args:
            label += ' ' + args[args.index('-t') + 1]
        super().__init__(f'{label} failed ({code})')
        self.code = code if code > 0 else 128 - code


def run(*args, cwd=ROOT, timeout=120):
    kind = {
        ('docker','build'): 'backend-build', ('flutter','analyze'): 'flutter-analysis',
        ('flutter','test'): 'flutter-tests', ('flutter','build'): 'android-build',
        ('node','--test'): 'integration', ('node','verification/payments.mjs'): 'concurrency',
        ('dart','format'): 'verification', ('npm','ci'): 'verification',
        ('node_modules/.bin/prisma','migrate'): 'post-migration',
    }.get(args[:2])
    group = None
    if args[:2] == ('npm','run'):
        kind = {'generate':'schema','lint:generated':'lint','build:generated':'backend-build',
                'test:generated':'backend-tests','test:compile':'backend-build',
                'db:deploy':'replay','db:validate':'verification','openapi':'verification'}.get(args[2])
    if args[:2]==('docker','build'):
        kind='docker-build'
    if kind == 'integration':
        group = next((k for k in ('access','appointment','catalog','schedule','provisioning')
                      if args[2] == 'dist/tests/test/'+k+'.integration.js'), 'integration')
    if not kind:
        return invoke(args,cwd,timeout,{})
    if kind == 'android-build':
        group = next((k for k in runner.MANIFEST if 'integration_test/'+k+'_test.dart' in args),'app')
    with tracker.timed(kind, group=group, scope='full' if full_run else 'targeted') as result:
        return invoke(args,cwd,timeout,result)


full_run = False


def invoke(args,cwd,timeout,result):
    child = sp.Popen(args, cwd=cwd, env=env, stdout=sp.PIPE, stderr=sp.STDOUT,
                     start_new_session=True)
    try:
        output = child.communicate(timeout=timeout)[0].decode(errors='replace')
    except BaseException as error:
        os.killpg(child.pid, signal.SIGKILL)
        child.wait()
        if isinstance(error, sp.TimeoutExpired):
            raise CommandFailure(args, 124) from None
        raise
    result['code'] = child.returncode
    if args[:2] in (('node','--test'), ('npm','run'), ('flutter','test')):
        result['counts'] = tracker.counts(output)
    if child.returncode:
        result['failure'] = runner.classify(CommandFailure(args,child.returncode))
        if args[:2] in (('npm','run'),('node','--test')):
            result['failure'] = 'test or compilation failure'
        if args[0] == 'flutter':
            print('\n'.join(line[:180] for line in output.splitlines() if
                  re.search(r'Error:|FAILURE:|^> |^  error |^   info |^Exception:|^Expected:|^Failed|\[E\]|_test.dart:', line)
                  and not re.search(r'token|password|credential|key=|://|Bearer |\d{12}',line,re.I))[-1200:])
        # Never relay raw SDK errors, tokens or connection strings.
        if args[:2] in (('npm', 'run'), ('node', '--test')):
            # Show source locations only, never assertion payloads or SDK output.
            locations = re.findall(r'(?:src|test)/[\w./-]+\.(?:ts|js)(?:[:(]\d+)?', output)
            if locations:
                result['locations'] = [name for name in dict.fromkeys(locations)
                                       if re.fullmatch(r'test/[a-z-]+(?:\.e2e)?\.(?:spec|integration)\.js(?::\d+)?',name)][:4]
                print('Check:', ', '.join(dict.fromkeys(locations))[:400])
        raise CommandFailure(args, child.returncode)
    return output.strip()


def service(name, *args, cwd, settings):
    with (work / name).open('w') as log:
        services.append(sp.Popen(args, cwd=cwd, env=settings, stdout=log,
                                 stderr=sp.STDOUT, start_new_session=True))


def wait(label, probe, seconds=60):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        check(all(p.poll() is None for p in services), 'Test service exited during ' + label)
        try:
            if probe():
                return
        except (OSError, urllib.error.URLError):
            pass
        time.sleep(1)
    raise RuntimeError('Timeout: ' + label)


def request(url, body=None, token=None, expected=200, method=None):
    headers = {'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    req = urllib.request.Request(url, json.dumps(body).encode() if body else None, headers, method=method)
    try:
        with http.open(req, timeout=5) as response:
            status, data = response.status, response.read()
    except urllib.error.HTTPError as error:
        status, data = error.code, b'{}'
    if isinstance(expected, tuple):
        check(status in expected, 'Unexpected concurrent response')
        return status, json.loads(data)
    check(status == expected, f'Expected HTTP {expected}, got {status} at {url.split("/api/v1/")[-1].split("/")[0]}')
    return json.loads(data)


def authenticate(name):
    claims = dict(sub=name, name=name, email=name+'@example.test', email_verified=True)
    body = urllib.parse.urlencode(dict(providerId='google.com', id_token=json.dumps(claims)))
    result = request(AUTH+'/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo',
                     dict(postBody=body, requestUri='http://localhost', returnSecureToken=True))
    return result['idToken']


def sql(statement):
    return run('docker', 'exec', (work/'cid').read_text().strip(),
               'psql', '-U', 'postgres', '-d', 'auth_test', '-Atc', statement)


@tracker.timed('upgrade')
def verify_booking_upgrade():
    """Replay the legacy schema beside synthetic fixtures in the disposable container."""
    migrations = sorted((BACKEND/'prisma/migrations').glob('*/migration.sql'))
    lifecycle = next(p for p in migrations if p.parent.name == '20261230090000_lifecycle')
    sql('CREATE SCHEMA booking_upgrade')
    def run_upgrade(statement):
        return sql('SET search_path TO booking_upgrade; '+statement)

    def replay(migration):
        checkpoint()
        run_upgrade(migration.read_text())
        checkpoint()
    for migration in migrations[:migrations.index(lifecycle)]:
        replay(migration)
    # PostgreSQL maps matching legacy columns, including each schema's own enums.
    for table in ('users','clinics','clinic_memberships','patients','service_categories','services'):
        run_upgrade(f'INSERT INTO {table} SELECT (jsonb_populate_record(NULL::{table},to_jsonb(r))).* FROM public.{table} r')
    run_upgrade("""INSERT INTO appointments SELECT (jsonb_populate_record(NULL::appointments,to_jsonb(r))).*
                   FROM public.appointments r WHERE version=1 AND status='PENDING';
                   INSERT INTO appointment_events SELECT (jsonb_populate_record(NULL::appointment_events,to_jsonb(e))).*
                   FROM public.appointment_events e JOIN appointments a ON a.id=e.appointment_id
                   WHERE e.action='APPOINTMENT_CREATED'""")
    before = run_upgrade('SELECT count(*) FROM appointments').splitlines()[-1]
    check(int(before)>0,'Missing legacy bookings')
    replay(lifecycle)
    after = run_upgrade("""SELECT count(*) FROM appointments a
      JOIN public.appointments original ON to_jsonb(original)=to_jsonb(a)
      JOIN appointment_events e ON e.clinic_id=a.clinic_id AND e.appointment_id=a.id
      JOIN public.appointment_events prior ON e.id=prior.id AND e.occurred_at=prior.occurred_at
      WHERE e.actor_id=a.actor_id AND e.context=a.source AND e.status=a.status
      AND e.new_start=a.start AND e.new_end=a."end" AND e.new_doctor_id=a.doctor_id""").splitlines()[-1]
    check(before==after, 'Legacy data or backfill mismatch')
    print('PASS populated v0.8 upgrade and event backfill', before)
    daily = next(p for p in migrations if p.parent.name == '20261230100000_daily_queue')
    run_upgrade('''INSERT INTO walk_in_arrivals
        SELECT (jsonb_populate_record(NULL::walk_in_arrivals,to_jsonb(r))).*
        FROM public.walk_in_arrivals r WHERE status='VOIDED';
        INSERT INTO walk_in_voids SELECT * FROM public.walk_in_voids''')
    evidence = '''SELECT count(*), md5(string_agg(to_jsonb(a)::text,'' ORDER BY id))
        FROM appointments a UNION ALL
        SELECT count(*), md5(string_agg(concat_ws(',',r.id,r.clinic_id,r.patient_id,r.actor_id,
        r.submission_id,r.arrival_code,r.arrived_at,r.status,to_jsonb(v)::text),'' ORDER BY r.id))
        FROM walk_in_arrivals r JOIN walk_in_voids v ON r.id=v.arrival_id'''
    original = run_upgrade(evidence).splitlines()[-2:]
    check(len(original)==2 and all(int(row.split('|')[0])>0 for row in original),'Missing upgrade fixtures')
    replay(daily)
    check(run_upgrade(evidence).splitlines()[-2:]==original,'Daily upgrade changed visits')
    clinical = next(p for p in migrations if p.parent.name == '20261230110000_clinical_records')
    replay(clinical)
    check(run_upgrade(evidence).splitlines()[-2:]==original,'Clinical upgrade changed visits')
    check(run_upgrade('SELECT count(*) FROM encounters').splitlines()[-1]=='0','Fabricated encounters')
    procedure = next(p for p in migrations if p.parent.name == '20261230120000_dental_procedures')
    replay(procedure)
    replay(next(p for p in migrations if p.parent.name == '20261230120100_procedure_snapshot_guard'))
    check(run_upgrade(evidence).splitlines()[-2:]==original,'Procedure upgrade changed visits')
    replay(next(p for p in migrations if p.parent.name == '20261230130000_treatment_plans'))
    check(run_upgrade(evidence).splitlines()[-2:]==original,'Planning upgrade changed visits')
    replay(next(p for p in migrations if p.parent.name == '20261231090000_internal_invoices'))
    check(run_upgrade(evidence).splitlines()[-2:]==original,'Billing upgrade changed visits')
    print('PASS populated billing upgrade')
    print('PASS populated clinical and procedure upgrade')
    print('PASS populated v0.9 appointment and walk-in upgrade')


@tracker.timed('fixtures')
def accounts():
    endpoint = API+'/auth/me'
    request(endpoint, expected=401)
    request(endpoint, token='invalid', expected=401)
    users, tokens = {}, {}
    ids = set()
    for name in FIXTURES:
        token = authenticate(name)
        profile = request(endpoint, token=token)
        check(profile['email'] == name+'@example.test' and 'roles' not in profile,
              'Unexpected identity or privilege')
        request(endpoint+'?role=Admin', token=token, expected=403)
        check(request(endpoint, token=authenticate(name)) == profile, 'Duplicate user')
        ids.add(profile['id'])
        users[name], tokens[name] = profile['id'], token
    check(len(ids) == len(FIXTURES), 'Identities collided')
    env.update(FIREBASE_PROJECT_ID=PROJECT,FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099')
    for _ in range(2):
        run('npm','run','bootstrap:admin','--',users['admin'],'Clinic A','--confirm-initial-admin',cwd=BACKEND)
    run('node','dist/tests/test/second-clinic.js',users['outside'],cwd=BACKEND)
    print('PASS ten fixtures, idempotent bootstrap, 401 and 403')
    with tracker.timed('integration',group='roles'):
        exercise(API, request, tokens, users, check)
    global report_clinics
    report_clinics = [request(API+'/clinics', token=tokens[name])[0]['clinic']['id']
                      for name in ('admin','outside')]
    users_before = sql('SELECT COUNT(*) FROM users')
    with tracker.timed('integration',group='patients-rest'):
        verify_patients(API, request, tokens, check)
    with tracker.timed('integration',group='links-rest'):
        verify_links(API, request, tokens, users, check, sql)
    with tracker.timed('integration',group='catalog-rest'):
        verify_catalog(API, request, tokens, check)
    with tracker.timed('integration',group='schedule-rest'):
        verify_schedule(API, request, tokens, check, sql)
    check(sql('SELECT COUNT(*) FROM users') == users_before, 'Patient created an account')
    check(sql("""SELECT EXISTS (
        SELECT 1 FROM patient_events WHERE action = 'SEARCH'
        GROUP BY request_id HAVING COUNT(DISTINCT patient_id) = 2
    ) AND NOT EXISTS (
        SELECT 1 FROM patients p WHERE NOT EXISTS (
            SELECT 1 FROM patient_events e WHERE e.patient_id = p.id
              AND e.clinic_id = p.clinic_id AND e.actor_id = p.created_by
              AND e.action = 'PATIENT_CREATED'
        )
    )""") == 't', 'Missing returned IDs or registration audit')
    print('PASS separate accounts and scoped patient audit records')
    del env['FIREBASE_AUTH_EMULATOR_HOST'], env['FIREBASE_PROJECT_ID']


def database(cidfile):
    # Keep the backend's exact loopback /auth_test guard on both servers.
    env['POSTGRES_PASSWORD'] = secrets.token_hex(24)
    try:
        run('docker', 'run', '--rm', '-d', '--cidfile', work/cidfile, '-e', 'POSTGRES_PASSWORD',
            '-e', 'POSTGRES_DB=auth_test', '-p', '127.0.0.1::5432', 'postgres:18-alpine')
    finally:
        password = env.pop('POSTGRES_PASSWORD')
    cid = (work/cidfile).read_text().strip()
    port = run('docker', 'port', cid, '5432/tcp').split(':')[-1]
    check(port.isdigit(), 'Missing isolated database port')
    wait('PostgreSQL', lambda: 'healthy' == run('docker', 'exec', cid, 'sh', '-c',
         'pg_isready -h 127.0.0.1 -U postgres >/dev/null && echo healthy || echo waiting'))
    version = run('docker', 'exec', cid, 'psql', '-XAt', '-U', 'postgres', '-d', 'auth_test',
                  '-c', 'SHOW server_version_num')
    check(version.isdigit() and int(version) // 10000 == 18, 'Expected PostgreSQL 18')
    print('Verified isolated PostgreSQL', version)
    return cid, 'postgresql://postgres:'+password+'@127.0.0.1:'+port+'/auth_test'


@tracker.timed('fixtures',group='mobile')
def mobile_snapshot():
    global parity_database
    source = (work/'cid').read_text().strip()
    cid, url = database('mobile-cid')
    parity_database = url
    check(cid != source, 'Shared database container')
    dump = '/tmp/seed.dump'
    run('docker','exec',source,'pg_dump','-U','postgres','-Fc','-f',dump,'auth_test')
    run('docker','cp',source+':'+dump,work/'seed.dump')
    run('docker','cp',work/'seed.dump',cid+':'+dump)
    run('docker','exec',cid,'pg_restore','-U','postgres','-d','auth_test','-e',dump)
    clock = work/'mobile-clock'
    shutil.copyfile(work/'clock',clock)
    clock.chmod(0o400)
    service('mobile-api','node','dist/tests/test/server.js',cwd=BACKEND,
            settings=dict(env,DATABASE_URL=url,TEST_BOOKING_CLOCK=str(clock),
                          STAFF_ORIGIN='http://127.0.0.1:5173',STAFF_TOTP_KEY=secrets.token_hex(32),
                          LINK_HMAC_KEY=secrets.token_hex(32),PORT='18081',
                          FIREBASE_PROJECT_ID=PROJECT,FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099'))
    wait('Mobile readiness',lambda: request(API.replace('18080','18081')+'/health/ready')['status']=='ready')
    for name in ('noticeguardian','noticedoctor','noticeother'):
        request(API.replace('18080','18081')+'/auth/me',token=authenticate(name))
    run('docker','exec',cid,'psql','-U','postgres','-d','auth_test','-v','ON_ERROR_STOP=1',
        '-c',(ROOT/'scripts/notifications/mobile.sql').read_text())
    with tracker.timed('integration',group='staff'):
        env['TEST_DATABASE_URL']=url
        try:
            run('node','verification/mobile-staff.mjs',cwd=BACKEND)
        finally:
            del env['TEST_DATABASE_URL']
    print('PASS independent mobile PostgreSQL and fixed clock')


def stack():
    for port in (9099, 4400, 4500, 18080, 18081):
        with socket.socket() as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.bind(('127.0.0.1', port))
    # The Auth CLI has no need to enumerate the repository or other fixtures.
    auth_dir = work/'auth-only'
    auth_dir.mkdir(mode=0o700)
    (auth_dir/'firebase.json').write_text(json.dumps({'emulators': {
        'auth': {'host': '127.0.0.1', 'port': 9099},
        'ui': {'enabled': False}, 'singleProjectMode': True,
    }}))
    service('firebase', work/'cli/node_modules/.bin/firebase', 'emulators:start',
            '--only', 'auth', '--project', PROJECT, cwd=auth_dir, settings=env)
    with tracker.timed('fixtures',group='auth-emulator'):
        wait('Firebase Auth', lambda: request(AUTH+'/emulator/v1/projects/'+PROJECT+'/config') is not None)
    print('PASS Auth Emulator ready')
    cid, url = database('cid')
    env.update(DATABASE_URL=url, MIGRATION_DATABASE_URL=url, TEST_DATABASE_URL=url)
    checkpoint()
    run('npm', 'run', 'db:deploy', cwd=BACKEND)
    checkpoint()
    run('node_modules/.bin/prisma', 'migrate', 'status', cwd=BACKEND)
    checkpoint()
    run('npm', 'run', 'db:deploy', cwd=BACKEND)
    checkpoint()
    run('node', '--test', 'dist/tests/test/provisioning.integration.js', cwd=BACKEND)
    from datetime import datetime, timezone, timedelta
    today = datetime.now(timezone(timedelta(hours=7))).date()
    (work/'clock').write_text(str(today)+'T06:00:00+07:00')
    service('api', 'node', 'dist/tests/test/server.js', cwd=BACKEND,
            settings=dict(env, TEST_BOOKING_CLOCK=str(work/'clock'), LINK_HMAC_KEY=secrets.token_hex(32), PORT='18080', FIREBASE_PROJECT_ID=PROJECT,
                          FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099'))
    wait('NestJS', lambda: request(API+'/health')['status'] == 'ok')
    wait('database readiness', lambda: request(API+'/health/ready')['status'] == 'ready')
    print('PASS PostgreSQL, migrations, concurrency and probes')
    accounts()
    run('node','--test','dist/tests/test/access.integration.js',cwd=BACKEND)
    print('PASS forced grant rollback')
    run('node','--test','dist/tests/test/catalog.integration.js',cwd=BACKEND)
    print('PASS catalog price and audit rollback')
    run('node','--test','dist/tests/test/schedule.integration.js',cwd=BACKEND)
    print('PASS schedule audit rollback')
    global isolated_booking_url
    isolated_booking_url = env['TEST_DATABASE_URL']
    for key in ['DATABASE_URL','MIGRATION_DATABASE_URL','TEST_DATABASE_URL']:
        del env[key]
    mobile_snapshot()


@tracker.timed('cleanup')
def cleanup():
    for child in reversed(services):
        if child.poll() is None:
            os.killpg(child.pid, signal.SIGTERM)
            try:
                child.wait(10)
            except sp.TimeoutExpired:
                os.killpg(child.pid, signal.SIGKILL)
                child.wait(5)
    for file in (work/'mobile-cid', work/'cid'):
        if not file.exists():
            continue
        cid = file.read_text().strip()
        if re.fullmatch('[0-9a-f]{64}', cid):
            run('docker', 'stop', '-t', '5', cid, timeout=20)


def checkpoint():
    output = run('python3','-B','scripts/check_codex_usage.py')
    if json.loads(output)['checkpoint_mode'] in ('SAFE_STOP','HANDOFF_PREPARATION'):
        raise KeyboardInterrupt


audit_active = False

def android_copy():
    global audit_active
    # Build in a private workspace so Google Services never sees development
    # config and flutter test can uninstall only our dedicated package.
    app = work/'mobile'
    app.mkdir()
    for directory in ('android', 'lib', 'test', 'integration_test'):
        shutil.copytree(ROOT/directory, app/directory, ignore=shutil.ignore_patterns(
            '.gradle', '.kotlin', 'build', 'local.properties', 'google-services.json',
            '*.jks', '*.keystore', 'key.properties', 'GeneratedPluginRegistrant.java'))
    for file in ('pubspec.yaml', 'pubspec.lock', 'analysis_options.yaml'):
        shutil.copy(ROOT/file, app)
    if os.getenv('PI_UI_AUDIT') == '1':
        import ui_audit
        ui_audit.instrument(app)
        audit_active = True
    identity = app/'lib/core/environment.dart'
    product = "appFlavor == 'prod' ? 'production' : 'development'"
    check(identity.read_text().count(product) == 1, 'Unexpected flavor identity')
    identity.write_text(identity.read_text().replace(product, "'test'"))
    module = app/'android/app'
    import sharing_checks
    sharing_checks.instrument(module)
    kotlin = module/'src/main/kotlin/vn/pidental/pi_dental_clinic'
    shutil.copy(ROOT/'scripts/notifications/NoticeProbe.kt',kotlin)
    activity = kotlin/'MainActivity.kt'
    activity.write_text(activity.read_text().replace('        notices.attach(',
        '        installProbe(this, flutterEngine)\n        notices.attach('))
    bridge = kotlin/'NoticeService.kt'
    bridge.write_text(bridge.read_text().replace('FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->',
        'syntheticToken().addOnCompleteListener { task ->'))
    gradle = module/'build.gradle.kts'
    original = 'applicationId = "vn.pidental.pi_dental_clinic"'
    check(gradle.read_text().count(original) == 1, 'Unexpected applicationId config')
    gradle.write_text(gradle.read_text().replace(original, f'applicationId = "{PACKAGE}"'))
    config = {
        'project_info': {'project_number': '123456789000', 'project_id': PROJECT},
        'client': [{'client_info': {
            'mobilesdk_app_id': '1:123456789000:android:1234567890abcdef',
            'android_client_info': {'package_name': PACKAGE}},
            'api_key': [{'current_key': 'A' + '0'*38}],
            'oauth_client': [{'client_type': 3, 'client_id': 'demo.apps.googleusercontent.com'}]}],
        'configuration_version': '1'
    }
    (module/'src/dev').mkdir(exist_ok=True)
    (module/'src/dev/google-services.json').write_text(json.dumps(config))
    return app


@contextmanager
def installed(serial):
    adb = devices.adb_for(run, serial)
    check(not adb('shell', 'pm', 'list', 'packages', PACKAGE), 'Test package already present')

    dev = 'vn.pidental.pi_dental_clinic'

    def development_install():
        return adb('shell', 'pm', 'list', 'packages', '-f', dev)

    before = development_install()
    try:
        yield adb
    finally:
        if 'package:'+PACKAGE in adb('shell', 'pm', 'list', 'packages', PACKAGE).splitlines():
            check('Success' in adb('uninstall', PACKAGE), 'Test package cleanup failed')
        check(development_install() == before, 'Development installation changed')
    print('PASS development installation unchanged')


def build(app, key):
    target = key+'_test.dart'
    tools = sorted((Path(env['ANDROID_HOME'])/'build-tools').glob('*/aapt'))
    check(tools, 'Missing Android SDK build tools')

    run('flutter', 'build', 'apk', '--flavor', 'dev', '--debug', '--no-pub', '-t', 'integration_test/'+target,
        DEFINE if key == "booking" else DEFINE.replace("18080","18081"), cwd=app, timeout=480)
    apk = app/'build/app/outputs/flutter-apk/app-dev-debug.apk'
    manifest = run(str(tools[-1]), 'dump', 'badging', apk)
    check(manifest.startswith("package: name='" + PACKAGE + "'"), 'Unsafe APK identity')
    artifact = work/(key+'.apk')
    shutil.copyfile(apk,artifact)
    return artifact


def scenario(adb, key, markers, timeout):
    # install -r retains Firebase state. Reset only our verified test package,
    # once per group so the second auth launch still exercises persistence.
    check(adb('shell', 'pm', 'clear', PACKAGE).strip() == 'Success',
          'Automated session reset failed')

    @tracker.timed('runtime', group=key, device=adb('get-serialno'))
    def phase(marker):
        adb('shell', 'am', 'force-stop', PACKAGE)
        if marker == 'PI_NOTICES_OK':
            adb('shell','pm','revoke',PACKAGE,'android.permission.POST_NOTIFICATIONS')
        if marker == 'PI_NOTICE_LOGIN_OK':
            adb('shell','pm','grant',PACKAGE,'android.permission.POST_NOTIFICATIONS')
        if key == 'sharing':
            from sharing_checks import ReportDriver
            driver = ReportDriver(adb, PACKAGE, report_clinics)
            driver.launch(driver.link)
        else:
            adb('shell', 'am', 'start', '-W', '-n', PACKAGE+'/vn.pidental.pi_dental_clinic.MainActivity')
        pid = adb('shell', 'pidof', PACKAGE)
        check(pid.isdigit(), 'Test app failed to start')

        captured = False
        reports_seen = payments_seen = history_seen = billing_seen = False
        def finished():
            nonlocal captured, history_seen, billing_seen, payments_seen, reports_seen

            lines = adb('logcat', '--pid='+pid, '-d', '-t', '500')
            if key == 'parity':
                check(peer.poll() in (None, 0), 'Parity browser failed')
                for stage in ('READ','STARTED'):
                    if 'PI_PARITY_'+stage in lines:
                        (barrier/stage).touch()
            if key == 'sharing':
                driver.poll(lines)
            if marker == 'PI_NOTICE_LOGIN_OK' and not captured and 'PI_NOTICE_BACKGROUND_OK' in lines:
                captured = True
                adb('shell','am','start','-W','-n',PACKAGE+'/vn.pidental.pi_dental_clinic.MainActivity')
                print('PASS Android PI_NOTICE_BACKGROUND_OK')
            if marker=='PI_NO_GRANT_OK' and 'PI_REPORTS_OK' in lines and not reports_seen:
                reports_seen=True
                print('PASS Android PI_REPORTS_OK')
            if marker=='PI_BOOKING_OK' and 'PI_PAYMENTS_OK' in lines and not payments_seen:
                payments_seen = True
                print('PASS Android PI_PAYMENTS_OK')
            if marker=='PI_BOOKING_OK' and 'PI_BILLING_OK' in lines and not billing_seen:
                print('PASS Android PI_BILLING_OK')
                billing_seen=True
            if marker=='PI_BOOKING_OK' and 'PI_HISTORY_OK' in lines and not history_seen:
                print('PASS Android PI_HISTORY_OK')
                history_seen=True
            if re.search('FATAL EXCEPTION|Unhandled Exception|EXCEPTION CAUGHT|Test failed', lines):
                # Only fixed categories and source positions, never exception text.
                kinds = re.findall(r'\b(?:TimeoutException|SocketException|PlatformException|StateError|TestFailure|FirebaseAuthException|MissingPluginException|ClientException|FormatException|RangeError|AssertionError|FATAL EXCEPTION|Unhandled Exception|EXCEPTION CAUGHT|Test failed)\b', lines)
                print('Android failure categories', ', '.join(dict.fromkeys(kinds)))
                locations=re.findall(r'\b(?:booking_test|sharing_test|notifications_test|history)\.dart:\d+',lines)
                if locations:
                    print('Android source locations',', '.join(dict.fromkeys(locations))[:280])
            check(not re.search('FATAL EXCEPTION|Unhandled Exception|EXCEPTION CAUGHT|Test failed', lines),
                  'Android runtime error: '+marker)
            capture = {'PI_ACCESS_OK':'family', 'PI_SERVICES_OK':'catalog','PI_SCHEDULE_OK':'schedule','PI_BOOKING_OK':'booking'}.get(marker)
            if capture and 'PI_'+capture.upper()+'_SCREEN' in lines and not captured:
                check(PACKAGE in adb('shell','dumpsys','activity','activities').split('mResumedActivity:')[-1].splitlines()[0] or
                      any(PACKAGE in line and 'mCurrentFocus' in line for line in adb('shell','dumpsys','window').splitlines()), 'Unexpected foreground')
                serial = adb('get-serialno')
                image = sp.check_output(['adb','-s',serial,'exec-out','screencap','-p'],timeout=10)
                check(image.startswith(b'\x89PNG'),'Invalid capture')
                with tempfile.NamedTemporaryFile(prefix='pi-'+capture+'-',suffix='.png',dir=work,delete=False) as out:
                    out.write(image)
                    print('Synthetic',capture,'screenshot',out.name)
                captured = True
            return marker in lines and 'All tests passed!' in lines

        wait('Android '+marker, finished, timeout or {'PI_SERVICES_OK': 240, 'PI_BOOKING_OK': 900}.get(marker, 150))
        if marker == 'PI_NOTICE_LOGIN_OK':
            check(captured, 'Missing background notification')
        if marker=='PI_NO_GRANT_OK':
            check(reports_seen,'Missing Android report verification')
        if marker=='PI_SHARING_OK':
            check(len(driver.done)==len(driver.events)+2,'Missing report intents or chooser')
        if marker=='PI_BOOKING_OK':
            check(payments_seen,'Missing Android payment verification')
            check(billing_seen,'Missing Android billing verification')
            check(history_seen,'Missing Android history verification')
        if audit_active:
            import ui_audit
            ui_audit.collect(adb('get-serialno').strip(), PACKAGE, key)
        print('PASS Android', marker)

    if key == 'parity':
        # Files are empty synchronization signals in an isolated per-attempt directory.
        with tempfile.TemporaryDirectory(dir=work) as temp, tracker.timed('cross-platform',group='parity'):
            barrier=Path(temp).resolve()
            peer=sp.Popen(['node','verification/parity.mjs'],cwd=BACKEND,
                          env=dict(env,TEST_DATABASE_URL=parity_database,PARITY_DIR=str(barrier)),
                          stdout=sp.DEVNULL,stderr=sp.PIPE,start_new_session=True)
            try:
                def ready():
                    check(peer.poll() is None, 'Parity setup failed')
                    return (barrier/'BOOKED').exists()
                wait('Parity booking',ready,120)
                phase('PI_PARITY_OK')
                check(peer.wait(timeout=45)==0 and (barrier/'SETTLED').exists(),
                      'Missing parity settlement')
            finally:
                if peer.poll() is None:
                    os.killpg(peer.pid,signal.SIGTERM)
                    try:
                        peer.wait(timeout=10)
                    except sp.TimeoutExpired:
                        os.killpg(peer.pid,signal.SIGKILL)
                        peer.wait(timeout=5)
                for line in peer.stderr.read().splitlines():
                    if re.fullmatch(rb"Parity source line [0-9]+",line):
                        print(line.decode())
                peer.stderr.close()
        return

    if key == 'booking':
        booking_setup()
    if key != 'schedule':
        for marker in markers:
            phase(marker)
        if key == 'booking':
            booking_checks()
        return
    original = adb('shell','getprop','persist.sys.timezone')
    check(original, 'Cannot restore emulator timezone')
    try:
        if original == 'Asia/Ho_Chi_Minh':
            adb('shell','cmd','alarm','set-timezone','America/New_York')
        check(adb('shell','getprop','persist.sys.timezone') != 'Asia/Ho_Chi_Minh',
              'Different device timezone required')
        phase('PI_SCHEDULE_OK')
    finally:
        if original == 'Asia/Ho_Chi_Minh':
            adb('shell','cmd','alarm','set-timezone',original)
            check(adb('shell','getprop','persist.sys.timezone') == original,
                  'Emulator timezone restoration failed')


@tracker.timed('fixtures')
def booking_setup():
    # The access suite exhausts the unassigned account's link request quota.
    with tracker.timed('authentication',group='booking'):
        booking_tokens = {w:authenticate(w) for w in (*FIXTURES, 'booking-owner')}
    with tracker.timed('integration',group='appointments'):
        verify_appointments(API, request, booking_tokens, check, sql, work/"clock")
    env['TEST_DATABASE_URL'] = isolated_booking_url
    try:
        run('node','--test','dist/tests/test/appointment.integration.js',cwd=BACKEND)
    finally:
        del env['TEST_DATABASE_URL']
    print('PASS appointment rollback')
    verify_booking_upgrade()
    from billing_checks import verify as verify_billing
    with tracker.timed('integration',group='billing'):
        verify_billing(API, request, booking_tokens, check, sql)
    from report_checks import verify as verify_reports
    with tracker.timed('integration',group='reports'):
        verify_reports(API,request,booking_tokens,check,sql)
    from payment_upgrade import verify as verify_payment_upgrade
    with tracker.timed('upgrade',group='payments'):
        verify_payment_upgrade(run, (work/"cid").read_text().strip(),
        BACKEND/"prisma/migrations/20261231110000_payments/migration.sql", checkpoint, check)


def booking_checks():
    check(sql("""SELECT count(*) FROM appointments a JOIN services s ON a.service_id=s.id
        WHERE s.name='Mobile Booking' AND a.start < now()+interval '3 days'""")=='6','Duplicate mobile booking')
    check(sql("""SELECT count(*) FROM patient_grants g JOIN patients p ON g.patient_id=p.id
        WHERE p.full_name='Booking Guest'""")=='0','Unexpected booking grant')


def verify(args, evidence):
    global BACKEND
    for tool in ('adb', 'flutter', 'dart', 'docker', 'node', 'npm', 'java'):
        check(shutil.which(tool), 'Missing '+tool)
    run('docker', 'info', timeout=25)
    check(json.loads((ROOT/'firebase.json').read_text())['emulators']['auth'] ==
          {'host': '127.0.0.1', 'port': 9099}, 'Unexpected emulator config')
    print('Installing pinned Firebase CLI and Nest dependencies')
    cli = work/'cli'
    cli.mkdir()
    for file in ('package.json', 'package-lock.json'):
        shutil.copy(ROOT/'scripts'/file, cli)
    BACKEND = work/'backend'
    shutil.copytree(ROOT/'backend', BACKEND, ignore=shutil.ignore_patterns(
        'node_modules', 'dist', 'coverage', 'generated', '.env*', '*.log',
        'secrets', '*firebase*.json', '*.pem', '*.key', '*.p12', '*.jks'))
    for project in (cli, BACKEND):
        run('npm', 'ci', '--ignore-scripts', '--no-audit', '--no-fund', cwd=project, timeout=300)
    if not args.release:
        for task in ('generate','build:generated','test:compile'):
            run('npm','run',task,cwd=BACKEND,timeout=240)
    else:
        shutil.copytree(ROOT/'scripts/notifications', work/'scripts/notifications')
        release_backend()
    if args.release or not args.groups or 'parity' in args.groups:
        web = work/'admin-web'
        shutil.copytree(ROOT/'admin-web', web, ignore=shutil.ignore_patterns(
            'node_modules','dist','.env*','test-results','playwright-report'))
        run('npm','ci','--ignore-scripts','--no-audit','--no-fund',cwd=web,timeout=240)
    if args.release:
        for task, category in [('lint','web-lint'), ('typecheck','web-typecheck'),
                               ('unit','web-unit'), ('bundle','web-build')]:
            with tracker.timed(category,scope='full'):
                run('npm','run',task,cwd=web)
        checkpoint()
        run('python3','-B','scripts/run_web_tests.py','--workspace',str(work),timeout=660)
        print('PASS staff Web build and Playwright')
        checkpoint()
        with tracker.timed('database-tests', scope='full'):
            run('bash', 'scripts/notifications/verify.sh', cwd=work, timeout=120)
        print('PASS notification upgrade, schedule and delivery checks')
    checkpoint()
    start = time.monotonic()
    stack()
    evidence.data['backend_s'] = time.monotonic()-start
    checkpoint()
    if args.release:
        release_flutter()
    checkpoint()
    with tracker.timed('android-tests', requested=evidence.data['requested'],
                       evidence=str(evidence.path/'result.json'),
                       scope='targeted' if args.groups or args.resume else 'full',
                       reason='resume' if args.resume else None) as summary:
        try:
            runner.execute(sys.modules[__name__],evidence,args)
        except BaseException as error:
            summary['failure'] = runner.classify(error)
            raise
        finally:
            summary.update(runner.measurements(evidence.data))
    runtime_logs()


def release_backend():
    # One fresh client for the unchanged schema in this private copy.
    for task in ('generate', 'lint:generated', 'build:generated', 'db:validate',
                 'openapi', 'test:generated'):
        checkpoint()
        result = run('npm', 'run', task, cwd=BACKEND, timeout=240)
    counts = dict(re.findall(r'\b(pass|fail|skipped|cancelled|todo) (\d+)\s*$', result, re.M))
    check(int(counts.get('pass', 0)) > 0 and
          all(counts.get(k) == '0' for k in ('fail', 'skipped', 'cancelled', 'todo')),
          'Incomplete backend tests')
    check((BACKEND/'openapi.json').read_bytes() == (ROOT/'backend/openapi.json').read_bytes(),
          'OpenAPI drift')
    run('node_modules/.bin/prettier', '--check', 'src', 'test', 'prisma.config.ts', cwd=BACKEND)
    print('PASS backend lint, build, schema, OpenAPI, format and tests:', counts['pass'])
    checkpoint()
    run('docker', 'build', '.', cwd=BACKEND, timeout=480)
    print('PASS Docker build')
    checkpoint()
    run("node", "verification/payments.mjs", cwd=BACKEND, timeout=120)
    checkpoint()
    print("PASS populated payment upgrade and concurrent transactions")
    run("node", "verification/staff.mjs", cwd=BACKEND, timeout=120)
    checkpoint()


def release_flutter():
    run('flutter', 'pub', 'get', timeout=180)
    run('dart', 'format', '--output=none', '--set-exit-if-changed', 'lib', 'test',
        'integration_test')
    run('flutter', 'analyze', '--no-pub', timeout=240)
    checkpoint()
    tests = run('flutter', 'test', '--no-pub', '--reporter', 'failures-only', timeout=300)
    check(tests and re.fullmatch(r'\+[1-9]\d*: All tests passed!', tests.splitlines()[-1]),
          'Incomplete Flutter tests (missing success summary or skipped tests)')
    print('PASS Flutter format, analysis and tests', tests.splitlines()[-1])


def runtime_logs():
    check(all(p.poll() is None for p in services), 'Test service exited early')
    log = (work/'api').read_text() + (work/'mobile-api').read_text()
    check((work/'mobile-clock').read_text().endswith('T06:00:00+07:00'), 'Mobile clock drift')
    cid = (work/'mobile-cid').read_text().strip()
    check(run('docker','exec',cid,'psql','-U','postgres','-d','auth_test','-Atc',
              "SELECT count(*) FROM services WHERE name='Mobile Booking'") == '0',
          'Booking fixtures leaked into mobile database')
    # Report only the static rule number, never the match, URL or request.
    rules = r'"status":5|Unhandled|Exception|Bearer |startup_failed|@example\.test|Kiểm Thử|0912345678|Synthetic plan|Synthetic rationale|Synthetic procedure|Synthetic complaint|Synthetic addition|Synthetic desk note|/patients|\b\d{12}\b|fingerprint|cccd'.split('|')
    hits = [i for i, rule in enumerate(rules, 1) if re.search(rule, log)]
    check(not hits, 'Backend runtime error, rule IDs ' + str(hits))
    print('PASS runtime logs')


@tracker.timed('cleanup',group='devices')
def finish_devices(lease):
    lease.finish()


def main():
    global full_run
    args = runner.options()
    full_run = args.release
    cfg = devices.config()
    if args.inventory or args.dry_run:
        runner.validate()
    if args.inventory:
        print(json.dumps(devices.inventory(run),indent=2))
        return
    if args.dry_run:
        selected = args.groups or runner.MANIFEST
        print(runner.plan(selected,runner.concurrency(cfg,selected,[]),runner.history()))
        return
    with android_lifecycle.exclusive():
        args.lease = android_lifecycle.Lease(run)
        if args.finish_release:
            finish_devices(args.lease)
            return
        try:
            runner.validate()
            with tracker.timed('regression',scope='full' if args.release else 'targeted'):
                batch(args,cfg)
        except BaseException as error:
            if not args.debug_batch or isinstance(error,KeyboardInterrupt):
                finish_devices(args.lease)
            raise



def batch(args,cfg):
    global work
    checkpoint()
    evidence = runner.Evidence(args,runner.fingerprint(run),cfg)
    d = evidence.data
    if os.getenv('PI_UI_AUDIT') == '1':
        os.environ['PI_UI_BATCH'] = env['PI_UI_BATCH'] = d['id']
    try:
        with tempfile.TemporaryDirectory(prefix='pi-tests-') as directory:
            work = Path(directory)
            try:
                verify(args,evidence)
            finally:
                start = time.monotonic()
                cleanup()
                d['cleanup_s'] = time.monotonic()-start
                d['cleanup'] = 'passed'
        checkpoint()
        if args.release or not cfg['KEEP_EMULATORS']:
            d['release_cleanup'] = 'pending'
            finish_devices(args.lease)
            d['release_cleanup'] = 'passed'
        d['status'] = 'passed' if len(d['selected']) == len(runner.MANIFEST) else 'selected-only'
    except BaseException as error:
        d['status'] = 'interrupted' if isinstance(error,KeyboardInterrupt) else 'failed'
        if d['status'] == 'failed':
            d['failures'].append(runner.classify(error))
        raise
    finally:
        d['finished_at'] = runner.timestamp()
        evidence.save()
    print('PASS',d['status'],len(d['passed']),'Android groups, stack removed')


if __name__ == '__main__':
    def interrupt(*_):
        raise KeyboardInterrupt
    signal.signal(signal.SIGTERM, interrupt)
    try:
        main()
    except (Exception, KeyboardInterrupt) as error:
        print('FAIL', str(error) if isinstance(error, RuntimeError) else type(error).__name__)
        sys.exit(error.code if isinstance(error, CommandFailure) else 1)
