"""Local API 35 emulators. Only terminate processes we launched."""
import os
import platform
import re
import shutil
import signal
import socket
import subprocess as sp
import time
from pathlib import Path

DEFAULTS = dict(TARGET_EMULATORS=2, MAX_PARALLEL_EMULATORS=2, EMULATOR_RAM_MB=2048,
                EMULATOR_CPU_CORES=2, AUTO_CREATE_EMULATORS=True, AUTO_START_EMULATORS=True,
                AUTO_SHARD_TESTS=True, AUTO_FALLBACK_TO_SERIAL=True,
                HEADLESS_ADDITIONAL_EMULATORS=True, KEEP_EMULATORS=True, BOOT_TIMEOUT=240)
ABI = 'arm64-v8a' if platform.machine() in ('arm64', 'aarch64') else 'x86_64'
IMAGES = [f'system-images/android-35/{tag}/{ABI}' for tag in ('google_apis_playstore', 'google_apis')]


def config():
    result = {}
    for key, default in DEFAULTS.items():
        raw = str(os.getenv(key, default)).lower()
        if isinstance(default, bool):
            result[key] = {'true': True, 'false': False}[raw]
        else:
            result[key] = int(raw)
            if result[key] < 1:
                raise ValueError(key)
    return result


def sample(run):
    free_disk = shutil.disk_usage('.').free >> 30
    ps = run('ps', '-axo', 'rss,pcpu,comm').splitlines()[1:]
    rows = [line.split(None, 2) for line in ps if len(line.split()) >= 3]
    usage = {name: sum(int(r) for r, _, p in rows if name in p.lower()) // 1024
             for name in ('java', 'dart', 'node', 'qemu', 'docker', 'postgres')}
    return dict(disk_gib=free_disk, rss_mb=usage,
                cpu=round(sum(float(c) for _, c, _ in rows) / (os.cpu_count() or 1)),
                pressure=int(run('sysctl', '-n', 'kern.memorystatus_vm_pressure_level')),
                free_pct=int(re.search(r'(\d+)%', run('memory_pressure', '-Q'))[1]),
                swap_mb=int(float(re.search(r'used =\s*([\d.]+)M', run('sysctl', 'vm.swapusage'))[1])),
                swapouts=int(re.search(r'Swapouts:\s*(\d+)', run('vm_stat'))[1]))


def pressure(now, base):
    # Warning can persist long after a spike. Check active paging as well.
    if now['disk_gib'] < 12 or now['cpu'] >= 95:
        return 'disk or CPU limit'
    growth = now['swap_mb'] - base['swap_mb']
    if (now['pressure'] >= 4 or now['free_pct'] < 20 or growth > 512
            or now['swapouts'] - base['swapouts'] > 32768
            or (now['pressure'] > 1 and (growth > 128 or now['free_pct'] < 30))):
        return 'memory pressure or paging'


def serials(output):
    return re.findall(r'^(emulator-\d+)\s+device\b', output, re.M)


def adb_for(run, serial):
    def adb(*args):
        return run('adb', '-s', serial, *args, timeout=45)
    return adb


import release_tracker as tracker


@tracker.timed('discovery')
def inventory(run):
    sdk = Path(os.environ['ANDROID_HOME'])
    root = Path(os.getenv('ANDROID_AVD_HOME', Path(os.getenv('ANDROID_USER_HOME', Path.home()/'.android'))/'avd'))
    names = run('emulator', '-list-avds').splitlines()
    compatible = []
    for name in names:
        ini = root/(name+'.ini')
        if ini.exists():
            match = re.search(r'^path=(.+)$', ini.read_text(), re.M)
            if match:
                path = Path(match[1])/'config.ini'
                if path.exists() and any('image.sysdir.1='+i+'/' in path.read_text() for i in IMAGES):
                    compatible.append(name)
    devices = run('adb', 'devices')
    running = {}
    for serial in serials(devices):
        adb = adb_for(run, serial)
        try:
            running[serial] = dict(name=adb('emu', 'avd', 'name').splitlines()[0],
                                   api=adb('shell', 'getprop', 'ro.build.version.sdk'),
                                   abi=adb('shell', 'getprop', 'ro.product.cpu.abi'))
        except (RuntimeError, IndexError):
            continue
    return dict(host=platform.machine(), mac=platform.mac_ver()[0], cpus=os.cpu_count(),
                ram=int(run('sysctl', '-n', 'hw.memsize')), resources=sample(run),
                acceleration='0' in run('emulator', '-accel-check').splitlines(),
                tools={t: bool(shutil.which(t)) for t in ('adb','emulator','avdmanager','sdkmanager','flutter')},
                images=[i for i in IMAGES if (sdk/i/'system.img').exists()],
                avds=names, compatible=compatible, running=running,
                unavailable=len(re.findall(r'^emulator-\d+\s+(?!device)', devices, re.M)))


def candidates(info):
    active = {d['name'] for d in info['running'].values()}
    live = [s for s, d in info['running'].items() if d['api']=='35' and d['abi']==ABI]
    stopped = sorted(set(info['compatible']) - active, key=lambda n: (not n.startswith('PiDental'), n))
    return live, stopped


@tracker.timed('provisioning')
def create(run, info):
    if not info['images']:
        sp.run(['sdkmanager', IMAGES[0].replace('/', ';')], stdin=sp.DEVNULL,
               stdout=sp.DEVNULL, stderr=sp.DEVNULL, timeout=600, check=True)
        info['images'].append(IMAGES[0])
    name = next(f'PiDental_API35_{n}' for n in range(1, 100)
                if f'PiDental_API35_{n}' not in info['avds'])
    sp.run(['avdmanager','create','avd','-n',name,'-k',info['images'][0].replace('/', ';'),
            '-d','pixel_6'], input=b'no\n', timeout=90, check=True,
           stdout=sp.DEVNULL, stderr=sp.DEVNULL)
    info['avds'].append(name)
    return name


def port_pair():
    for port in range(5554, 5682, 2):
        try:
            with socket.socket() as a, socket.socket() as b:
                a.bind(('127.0.0.1', port))
                b.bind(('127.0.0.1', port+1))
                return port
        except OSError:
            continue
    raise RuntimeError('No emulator ports')


def ready(adb, name, timeout, child=None, cached=False):
    deadline = time.monotonic()+timeout
    while time.monotonic() < deadline:
        if child and child.poll() is not None:
            break
        try:
            if (adb('shell','getprop','sys.boot_completed') == '1'
                    and (cached or (adb('emu','avd','name').splitlines()[0] == name
                    and adb('shell','getprop','ro.build.version.sdk') == '35'
                    and adb('shell','getprop','ro.product.cpu.abi') == ABI
                    and adb('shell','pm','path','com.google.android.gms').startswith('package:')))
                    and adb('shell','pm','path','android').startswith('package:')):
                for port, path in [(18080,'/api/v1/health/ready'), (18081,'/api/v1/health/ready'),
                                   (9099,'/emulator/v1/projects/demo-pidental-test/config')]:
                    response = adb('shell', f"(printf 'GET {path} HTTP/1.0\\r\\nHost: localhost\\r\\n\\r\\n'; sleep 1) | nc -w 4 10.0.2.2 {port}")
                    if ' 200 ' not in response.splitlines()[0]:
                        raise RuntimeError('network')
                return
        except (RuntimeError, IndexError):
            pass
        time.sleep(2)
    raise RuntimeError('boot or connectivity timeout')


def stop(child):
    if child.poll() is None:
        os.killpg(child.pid, signal.SIGTERM)
        try:
            child.wait(15)
        except sp.TimeoutExpired:
            os.killpg(child.pid, signal.SIGKILL)
            child.wait(10)


class Pool:
    def __init__(self, run, cfg, report, lease=None):
        self.lease = lease
        self.run, self.cfg, self.report = run, cfg, report
        self.owned = {}

    def close(self, keep=False):
        for child in self.owned.values():
            if not keep:
                stop(child)

    def acquire(self, count, existing=()):
        run, cfg, report = self.run, self.cfg, self.report
        info = inventory(run)
        report['inventory'] = info
        live, stopped = candidates(info)
        info = dict(info,avds=info['avds'][:], images=info['images'][:])
        chosen = list(existing)
        live = [s for s in live if s not in existing]
        while len(chosen) < count:
            if chosen:
                reason = pressure(sample(run), info['resources'])
                if reason:
                    report['fallback'].append(reason)
                    break
            child = None
            start = time.monotonic()
            try:
                if live:
                    serial = live.pop(0)
                    name = info['running'][serial]['name']
                else:
                    if not cfg['AUTO_START_EMULATORS'] or not info['acceleration'] or info['unavailable']:
                        raise RuntimeError('startup unavailable')
                    if stopped:
                        name = stopped.pop(0)
                    elif cfg['AUTO_CREATE_EMULATORS']:
                        name = create(run, info)
                        report['created'].append(name)
                        report['provision_s'] += time.monotonic()-start
                        start = time.monotonic()
                    else:
                        raise RuntimeError('missing compatible AVD')
                    port = port_pair()
                    serial = f'emulator-{port}'
                    args = ['emulator','-avd',name,'-port',str(port),'-no-metrics','-no-snapshot',
                            '-accel','on','-no-audio']
                    if name.startswith('PiDental_API35_'):
                        args += ['-memory',str(cfg['EMULATOR_RAM_MB']),'-cores',str(cfg['EMULATOR_CPU_CORES'])]
                    else:
                        args += ['-read-only']
                    if chosen and cfg['HEADLESS_ADDITIONAL_EMULATORS']:
                        args += ['-no-window']
                    if '-no-window' in args:
                        report['headless_started'] = report.get('headless_started',0)+1
                    child = sp.Popen(args, start_new_session=True, stdout=sp.DEVNULL, stderr=sp.DEVNULL)
                    self.owned[serial] = child
                    report['started'][serial] = name
                cached = bool(not child and self.lease and self.lease.matches(serial,name))
                with tracker.timed('startup' if child else 'readiness', device=serial):
                    ready(adb_for(run, serial), name, cfg['BOOT_TIMEOUT'] if child else 30, child, cached)
                if child and self.lease:
                    self.lease.remember(serial,child,name)
                if cached:
                    report.setdefault('reused_owned',[]).append(serial)
                chosen.append(serial)
            except (RuntimeError, OSError, sp.SubprocessError) as exc:
                if child:
                    stop(child)
                report['failures'].append(str(exc) if isinstance(exc, RuntimeError) else type(exc).__name__)
                if not live and not stopped:
                    break
                if isinstance(exc,RuntimeError) and str(exc)=='startup unavailable':
                    break
            finally:
                report['startup_s'] += time.monotonic()-start
        if len(chosen) < count:
            report['fallback'].append('insufficient ready devices')
            if not chosen or not cfg['AUTO_FALLBACK_TO_SERIAL']:
                raise RuntimeError('Insufficient ready devices')
        return chosen
