"""Dependency barriers and durable, allowlisted Android evidence."""
import argparse
import release_tracker as tracker
import hashlib
import json
import math
import os
import re
import subprocess
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack, contextmanager
from datetime import datetime, timezone
from pathlib import Path

import android_devices as devices

# Each entry is indivisible, including both launches of auth and all billing transitions.
# A shared mutable resource binds groups to one device in manifest order.
MANIFEST = {
    'parity': ('Shared Web and Android visit through settlement', 120, ['PI_PARITY_OK']),
    'staff': ('Web onboarding, linked Google accounts and revoked access', 38, ['PI_STAFF_OK']),
    'backend': ('health', 5, ['Android reaches both NestJS probes']),
    'auth_emulator': ('memberships', 55, ['PI_TEST_AUTHENTICATED','PI_TEST_SWITCHED']),
    'patient': ('registration', 40, ['PI_PATIENTS_OK']),
    'access': ('family grants', 55, ['PI_ACCESS_OK']),
    'services': ('catalog', 50, ['PI_SERVICES_OK']),
    'schedule': ('doctor calendar', 45, ['PI_SCHEDULE_OK']),
    'no_grant': ('unlinked booking and report denial', 25, ['PI_NO_GRANT_OK']),
    'notifications': ('A-L inbox, grants, schedule, devices and native taps', 95,
                      ['PI_NOTICE_LOGIN_OK','PI_NOTICES_OK']),
    'sharing': ('report intents, cold restore and chooser', 65, ['PI_SHARE_LOGIN_OK','PI_SHARING_OK']),
    'booking': ('clock, appointments, clinical, history, invoices', 240, ['PI_BOOKING_OK']),
}
# Precondition for every entry is the verified stack snapshot. The two
# namespaces share only immutable provider claims. Sessions are device local.
WRITES = {
    'parity': {'parity-clinic','parity-accounts','parity-barriers','origin-5173'},
    'staff': {'staff-clinic','staff-accounts','staff-sessions'},
    'backend': set(),
    'auth_emulator': {'roles'},
    'patient': {'patients'},
    'access': {'patients', 'grants'},
    'services': {'catalog'},
    'schedule': {'calendar'},
    'no_grant': {'unlinked'},
    'notifications': {'notice-clinic','notice-clock','notice-accounts','notice-installation'},
    'sharing': {'report-cache','chooser','report-session'},
    'booking': {'clinic-db', 'clinic-clock'},
}
READS = {k: {'roles'} for k in ('patient','access','services','schedule','no_grant','sharing')}
SAFE = tuple(WRITES)
ROOT = Path('.test-logs/android')
MEASURED_LIMIT = 2


def plan(selected, count, history=None):
    ordered = [k for k in MANIFEST if k in selected]
    if not ordered:
        return []
    if count == 1 or any(k not in WRITES for k in ordered):
        return [[ordered]]
    # Merge transitive read/write conflicts. A component keeps its original
    # order even on serial fallback. Only independent components can move.
    components = []
    for key in ordered:
        members = {key}
        for component in components.copy():
            if any(WRITES[key] & (WRITES[k] | READS.get(k,set())) or
                   WRITES[k] & READS.get(key,set()) for k in component):
                members.update(component)
                components.remove(component)
        components.append(members)

    def cost(component):
        return sum((history or {}).get(k, MANIFEST[k][1]) for k in component)

    lanes = [[] for _ in range(min(len(components),count))]
    for component in sorted(components,key=cost,reverse=True):
        lane = min(lanes,key=cost)
        lane.extend(k for k in ordered if k in component)
    return [lanes]


def history():
    durations = {}
    for path in sorted(ROOT.glob('*/result.json'),key=lambda p:p.stat().st_mtime,reverse=True):
        try:
            data = json.loads(path.read_text())
            if (data['status'] in ('passed','selected-only') and data['cleanup']=='passed'
                    and not data['failures'] and data.get('actual') in (1,2)):
                for key,row in data['tests'].items():
                    if key in SAFE and passed(row) and key not in data.get('previous',[]):
                        seconds = float(row['seconds'])
                        if math.isfinite(seconds) and seconds > 0:
                            durations.setdefault(key,seconds)
        except (OSError,ValueError,KeyError,TypeError):
            continue
        if len(durations)==len(SAFE):
            break
    return durations


def concurrency(cfg, pending, reasons):
    count = min(2, cfg['TARGET_EMULATORS'], cfg['MAX_PARALLEL_EMULATORS'])
    if 'TARGET_EMULATORS' not in os.environ and count > MEASURED_LIMIT:
        reasons.append('measured default')
        count = MEASURED_LIMIT
    if not cfg['AUTO_SHARD_TESTS'] or not pending or len(plan(pending,count)[0]) < 2:
        count = 1
    return count


def validate():
    files = {str(p.relative_to('integration_test')) for p in Path('integration_test').rglob('*_test.dart')}
    if files != {k+'_test.dart' for k in MANIFEST}:
        raise RuntimeError('Unregistered or missing Android test')


def fingerprint(run):
    digest = hashlib.sha256()
    names = run('git','ls-files','-co','--exclude-standard','--','android','lib','integration_test',
                'backend','scripts','pubspec.yaml','pubspec.lock','firebase.json')
    for name in sorted(names.splitlines()):
        digest.update(name.encode()+b'\0'+hashlib.sha256(Path(name).read_bytes()).digest())
    for command in [('flutter','--version'),('node','--version'),('java','-version'),('adb','version')]:
        digest.update(run(*command).encode())
    digest.update(devices.ABI.encode())
    return digest.hexdigest()


def timestamp():
    return datetime.now(timezone.utc).isoformat()


def digest_apk(path):
    with path.open('rb') as file:
        sha = hashlib.sha256()
        for chunk in iter(lambda: file.read(1048576), b''):
            sha.update(chunk)
        return sha.hexdigest()


def passed(row):
    return (row.get('status') == 'passed' and bool(re.fullmatch('[0-9a-f]{64}',row.get('apk','')))
            and row.get('finished') and row.get('serial'))


def resume(old, source, selected):
    if (old['source'] != source or old['selected'] != selected or old['status'] != 'interrupted'
            or old.get('cleanup') != 'passed' or old.get('failures')
            or any(k not in selected or r.get('owner') != k or r['status']=='failed'
                   for k,r in old['tests'].items())):
        raise RuntimeError('Unsafe resume evidence')
    return {k:r for k,r in old['tests'].items() if k in selected and passed(r)}


def complete(report):
    return (set(report['selected']) == set(report['tests'])
            and all(passed(r) and r.get('owner') == k for k,r in report['tests'].items())
            and len({r['apk'] for r in report['tests'].values()}) == len(report['tests']))


class Evidence:
    def __init__(self, args, source, cfg):
        self.lock = threading.RLock()
        self.start = time.monotonic()
        selected = list(dict.fromkeys(args.groups or MANIFEST))
        rid = uuid.uuid4().hex
        self.path = ROOT/rid
        self.path.mkdir(parents=True)
        previous = {}
        if args.resume:
            if not re.fullmatch('[a-f0-9]{32}', args.resume):
                raise ValueError('Invalid run')
            folder = ROOT/args.resume
            old = json.loads((folder/'result.json').read_text())
            previous = resume(old,source,selected)
            if old['id'] != args.resume or cfg != old['config']:
                raise RuntimeError('Changed run configuration')
            for key,row in previous.items():
                proof = (folder/(key+'.json')).read_text()
                if json.loads(proof) != row:
                    raise RuntimeError('Incomplete shard evidence')
                (self.path/(key+'.json')).write_text(proof)
        self.data = dict(id=rid, source=source, selected=selected, started_at=timestamp(),
                         status='running', tests=previous, resumed_from=args.resume, config=cfg,
                         requested=cfg['TARGET_EMULATORS'], actual=0, retries=[], failures=[],
                         fallback=[], created=[], started={}, samples=[], cleanup='pending',
                         provision_s=0, startup_s=0, build_s=0, execution_s=0, skipped=[])
        print('Android evidence', self.path)
        self.save()

    def record(self, key, row):
        with self.lock:
            self.data['tests'][key] = row.copy()
            self.save()

    def save(self):
        with self.lock:
            d = self.data
            d['wall_s'] = time.monotonic()-self.start
            for state in ('passed','failed'):
                d[state] = [k for k,r in d['tests'].items() if r['status']==state]
            d['unexecuted'] = [k for k in d['selected'] if k not in d['passed']+d['failed']]
            tmp = self.path/'tmp'
            tmp.write_text(json.dumps(d, indent=2))
            tmp.replace(self.path/'result.json')


@contextmanager
def monitor(run, data):
    done = threading.Event()
    def watch():
        while not done.wait(5):
            try:
                data['samples'].append(devices.sample(run))
            except Exception:
                data['fallback'].append('resource monitor unavailable')
                return
    thread = threading.Thread(target=watch)
    thread.start()
    try:
        yield
    finally:
        done.set()
        thread.join()


def dispatch_pressure(run, data):
    # Cold boot and Gradle can page out dormant memory. Distinguish that from
    # ongoing contention by requiring a stable interval after any spike.
    base = data['inventory']['resources']
    now = devices.sample(run)
    data['samples'].append(now)
    reason = devices.pressure(now,base)
    if not reason:
        return None
    if now['pressure'] >= 4 or now['free_pct'] < 20 or now['disk_gib'] < 12:
        return reason
    stable = 0
    for _ in range(6):
        earlier = now
        time.sleep(5)
        now = devices.sample(run)
        data['samples'].append(now)
        if now['pressure'] >= 4 or now['free_pct'] < 20:
            return reason
        if devices.pressure(now,earlier) or now['swapouts']-earlier['swapouts'] > 4096:
            stable = 0
        else:
            stable += 1
            if stable == 2:
                return None
    return reason


def measurements(data):
    devices_used = data.get('devices', [])
    started = set(data['started'])
    tests = data['tests']
    current = [tests[k] for k in tests if k not in data.get('previous', [])]
    # Read only a count, never retain process command lines.
    headless = None
    try:
        processes=subprocess.check_output(['ps','-axo','args'],text=True,timeout=5).splitlines()
        avds={data.get('inventory',{}).get('running',{}).get(s,{}).get('name') or data['started'].get(s) for s in devices_used}
        matches=[line for line in processes if 'qemu-system' in line and
                 any(name and ('-avd '+name+' ') in line+' ' for name in avds)]
        if len(matches)==len(devices_used):
            headless=sum('-no-window' in line.split() for line in matches)
    except (OSError,subprocess.SubprocessError):
        pass
    return dict(provisioned=len(data['created']),headless=headless,effective=data['actual'], devices=devices_used,
                existing=len(set(devices_used)-started), launched=len(started),
                headless_started=data.get('headless_started',0),
                serial_only=[k for k in data['selected'] if k not in SAFE],
                fallback=data['fallback'], reused_results=data.get('previous',[]),
                build_s=data['build_s'], provision_s=data['provision_s'],
                readiness_s=data['startup_s'], cleanup_s=data.get('device_cleanup_s'),
                counts={'groups':len(current), 'pass':sum(r['status']=='passed' for r in current),
                        'fail':sum(r['status']=='failed' for r in current),
                        'skipped':len(data['skipped']), 'pending':len(data['selected'])-len(tests)})


def execute(api, evidence, args):
    d = evidence.data
    d['previous'] = list(d['tests'])
    cfg = d['config']
    pending = [k for k in d['selected'] if k not in d['tests']]
    count = concurrency(cfg,pending,d['fallback'])
    pool = devices.Pool(api.run,cfg,d,args.lease)
    ok = False
    try:
        serials, targets = [], []
        with ExitStack() as stack:
            app = api.android_copy()
            api.run('flutter','pub','get',cwd=app)
            if args.release:
                api.checkpoint()
                start = time.monotonic()
                api.run('flutter','build','apk','--flavor','dev','--debug','--no-pub',api.DEFINE,cwd=app,timeout=480)
                d['build_s'] += time.monotonic()-start
            with monitor(api.run,d):
                d['estimates'] = history()
                d['plan'] = plan(pending,count,d['estimates'])
                for wave in d['plan']:
                    artifacts = {}
                    for lane in wave:
                        for key in lane:
                            api.checkpoint()
                            start = time.monotonic()
                            apk = api.build(app,key)
                            sha = digest_apk(apk)
                            api.check(apk.name == key+'.apk' and not apk.is_symlink()
                                      and all(sha != other for _,other in artifacts.values()),
                                      'Wrong or duplicate APK owner')
                            artifacts[key] = (apk,sha)
                            d['build_s'] += time.monotonic()-start
                    api.checkpoint()
                    if len(wave) > len(serials):
                        serials = pool.acquire(len(wave),serials)
                        d['devices'] = serials
                        evidence.save()
                        api.checkpoint()
                    if len(wave)>1:
                        reason = (dispatch_pressure(api.run,d) if len(serials)>1
                                  else 'single ready emulator')
                        if reason or 'resource monitor unavailable' in d['fallback']:
                            if not cfg['AUTO_FALLBACK_TO_SERIAL']:
                                raise RuntimeError('resource limit')
                            d['fallback'].append(reason or 'missing metrics')
                            wave = [[k for lane in wave for k in lane]]
                    for serial in serials[len(targets):len(wave)]:
                        targets.append(stack.enter_context(api.installed(serial)))
                    d['actual'] = max(d['actual'],len(wave))
                    d['mode'] = 'parallel' if d['actual']>1 else 'serial'
                    def worker(i, lane):
                        for key in lane:
                            apk, sha = artifacts[key]
                            row = dict(status='running', owner=key, serial=serials[i], apk=sha,
                                       started=timestamp(),shard=i, stage='install')
                            evidence.record(key,row)
                            start = time.monotonic()
                            try:
                                api.check(digest_apk(apk)==sha,'Changed APK')
                                with tracker.timed('install',group=key,device=serials[i],lane=i):
                                    api.check('Success' in targets[i]('install','-r',apk),'APK install failed')
                                row['install_s'] = time.monotonic()-start
                                row['stage'] = 'runtime'
                                with tracker.timed('shard', group=key, device=serials[i], lane=i,
                                                   build_reused=False):
                                    api.scenario(targets[i],key,MANIFEST[key][2],args.timeout)
                                row['status'] = 'passed'
                            except BaseException as error:
                                row['status'] = 'interrupted' if isinstance(error,KeyboardInterrupt) else 'failed'
                                row['failure'] = classify(error)
                                raise
                            finally:
                                row.update(finished=timestamp(), seconds=time.monotonic()-start)
                                (evidence.path/(key+'.json')).write_text(json.dumps(row))
                                evidence.record(key,row)
                    start = time.monotonic()
                    if len(wave)==1:
                        worker(0,wave[0])
                    else:
                        with ThreadPoolExecutor(len(wave)) as executor:
                            jobs = [executor.submit(worker,i,lane) for i,lane in enumerate(wave)]
                            for job in jobs:
                                job.result()
                    d['execution_s'] += time.monotonic()-start
                    api.checkpoint()
        api.check(complete(d),'Missing Android tests')
        if args.release and os.getenv('VERIFY_ANDROID_LIFECYCLE') == 'true':
            api.checkpoint()
            lifecycle_probe(api,d,args.lease)
            api.checkpoint()
        ok = True
    finally:
        start = time.monotonic()
        pool.close(bool(cfg['KEEP_EMULATORS'] and not args.release and (ok or args.debug_batch)))
        d['device_cleanup_s'] = time.monotonic()-start
        d['retained'] = [s for s,c in pool.owned.items() if c.poll() is None]
        evidence.save()


def lifecycle_probe(api, data, lease):
    # Optional infrastructure acceptance on the running disposable stack.
    # No APK, tests, account changes or extra migrations.
    from android_lifecycle import Lease
    cfg = data['config']
    report = dict(fallback=[],started={},created=[],failures=[],provision_s=0,startup_s=0)
    data['lifecycle_probe'] = report
    first = devices.Pool(api.run,cfg,report,lease)
    try:
        serials = first.acquire(min(2,cfg['MAX_PARALLEL_EMULATORS']))
        restored = Lease(api.run)
        for serial in serials:
            adb = devices.adb_for(api.run,serial)
            name = adb('emu','avd','name').splitlines()[0]
            cached = restored.matches(serial,name)
            if serial in first.owned:
                api.check(cached,'Emulator identity changed between batches')
            devices.ready(adb,name,15,cached=cached)
        report['verified'] = serials
        print('PASS lightweight emulator recheck',serials)
    finally:
        first.close()


def classify(error):
    if isinstance(error,KeyboardInterrupt):
        return 'interrupted'
    for pattern,label in [('Android runtime|Missing Android','application assertion/runtime'),
                          ('adb|connectivity|Android ready|Android PI','device'),
                          ('build|APK|flutter','build/install'), ('Firebase|Auth','authentication'),
                          ('database|PostgreSQL|docker|prisma','database'),('NestJS|HTTP|Backend','backend'),
                          ('resource','resources')]:
        if re.search(pattern,str(error),re.I):
            return label
    return 'orchestration'


def options():
    parser = argparse.ArgumentParser()
    parser.add_argument('--groups',nargs='+',choices=MANIFEST)
    parser.add_argument('--inventory',action='store_true')
    parser.add_argument('--dry-run',action='store_true')
    parser.add_argument('--release',action='store_true')
    parser.add_argument('--finish-release',action='store_true',
                        help='Close only verified runner-owned emulators')
    parser.add_argument('--debug-batch',action='store_true',
                        help='A test failure is recoverable and another debug batch follows')
    parser.add_argument('--resume')
    parser.add_argument('--timeout',type=int)
    args = parser.parse_args()
    if args.timeout is not None and args.timeout < 1:
        parser.error('Timeout must be positive')
    if args.release and (args.groups or args.resume or args.debug_batch or args.finish_release or args.inventory or args.dry_run):
        parser.error('Release requires fresh full coverage')
    return args
