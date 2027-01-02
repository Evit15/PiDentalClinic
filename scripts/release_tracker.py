"""Local append-only release journal. Never persist argv, output or exception text."""
import argparse
import fcntl
import json
import os
import platform
import re
import subprocess
import sys
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STORE = ROOT / '.release-tracking'
CATEGORIES = """repository architecture decisions database schema migration-design replay upgrade
impact web-lint web-typecheck web-unit responsive cross-platform backend web web-build browser-tests flutter infrastructure investigation fix backend-fix flutter-fix verification
backend-build lint backend-tests integration concurrency database-tests flutter-analysis
flutter-tests widget-tests discovery provisioning startup readiness android-build install
fixtures android-tests runtime shard android-investigation migration post-migration
documentation review commit cleanup regression approval user external credential-change""".split()
REASONS = 'initial regression retry fix resume environment targeted usage session authorization dependency'.split()


def uid():
    return uuid.uuid4().hex[:8]


@contextmanager
def journal():
    STORE.mkdir(exist_ok=True)
    with (STORE / 'lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        pointer = STORE / 'active'
        path = STORE / (pointer.read_text().strip() + '.jsonl') if pointer.exists() else None
        rows = [json.loads(line) for line in path.read_text().splitlines()] if path else []
        yield rows, path


def append(path, rows, event, **fields):
    entry = dict(time=datetime.now(timezone.utc).isoformat(), event=event, **fields)
    entry.setdefault('session', rows[-1]['session'] if rows else uid())
    with path.open('a') as stream:
        stream.write(json.dumps(entry, allow_nan=False) + '\n')
        stream.flush()
        os.fsync(stream.fileno())
    rows.append(entry)


def opened(rows):
    active = {}
    for row in rows:
        if row['event'] == 'start':
            active[row['id']] = row
        elif row['event'] == 'finish':
            active.pop(row['id'], None)
        elif row['event'] in ('interrupt', 'resume'):
            active.clear()
    return active


def initialize(version):
    if not re.fullmatch(r'v\d+\.\d+\.\d+', version):
        raise ValueError('Expected vX.Y.Z')
    with journal() as (rows, _):
        if rows and rows[-1]['event'] != 'complete':
            raise ValueError('Resume active release')
        path = STORE / (version + '.jsonl')
        path.touch(exist_ok=False)
        append(path, [], 'init', version=version, host=platform.system() + ' ' +
               platform.release() + ' ' + platform.machine(),
               revision=subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip())
        (STORE / 'active').write_text(version)


def record(event, **fields):
    with journal() as (rows, path):
        if not rows or rows[-1]['event'] == 'complete':
            return
        if rows[-1]['event'] == 'interrupt' and event != 'resume':
            return
        if event == 'resume':
            fields['session'] = uid()
        if event in ('interrupt', 'resume'):
            fields['unfinished'] = list(opened(rows))
        if event == 'complete':
            if opened(rows):
                raise ValueError('Close open phases first')
            fields.update(commit=subprocess.check_output(['git','rev-parse','HEAD'], cwd=ROOT,text=True).strip(),
                          tree='dirty' if subprocess.check_output(['git','status','--porcelain'], cwd=ROOT) else 'clean')
        append(path, rows, event, **fields)


def usage(metrics):
    record('checkpoint', mode=metrics['checkpoint_mode'],
           **{k: metrics.get(k + '_remaining_percent') for k in ('five_hour','weekly','context')})


def start(category, **fields):
    with journal() as (rows, path):
        if not rows or rows[-1]['event'] in ('interrupt', 'complete'):
            return None
        key = uid()
        group = fields.get('group')
        prior = [r for r in rows if r.get('category') == category and r.get('group') == group]
        reason = fields.pop('reason', None) or os.getenv('RELEASE_REASON')
        if reason in ('fix','retry','environment') and not prior:
            reason = 'initial'
        if reason not in REASONS:
            reason = 'unspecified' if prior else 'initial'
        fix = next((r['id'] for r in reversed(rows) if r.get('category','').endswith('fix')), None)
        append(path, rows, 'start', category=category, id=key, attempt=len(prior)+1,
               reason=reason, fix=fix if reason == 'fix' else None, **fields)
        return key


def finish(key, status, **fields):
    if not key:
        return
    with journal() as (rows, path):
        if key not in opened(rows):
            raise ValueError('Unknown or interrupted phase')
        append(path, rows, 'finish', id=key, status=status, **fields)


@contextmanager
def timed(category, **fields):
    key = start(category, **fields)
    result = {}
    begin = time.monotonic()
    try:
        yield result
    except BaseException as error:
        result.setdefault('code', getattr(error, 'code', None))
        result.setdefault('failure', type(error).__name__)
        result['status'] = 'INTERRUPTED' if isinstance(error, KeyboardInterrupt) else 'FAIL'
        raise
    finally:
        finish(key, result.pop('status', 'PASS'), seconds=time.monotonic()-begin, **result)


def counts(output):
    data = {k:int(v) for k,v in re.findall(r'\b(tests|pass|fail|skipped|cancelled|todo) (\d+)\s*$',output,re.M)}
    match = re.search(r'\+(\d+)(?: ~(\d+))?(?: -(\d+))?: (?:All tests passed|Some tests failed)',output)
    if match:
        passed, skipped, failed = map(int,match.groups('0'))
        data.update(tests=passed+skipped+failed, **{'pass':passed,'fail':failed,'skipped':skipped})
    suite = re.search(r'^Ran (\d+) tests? in ',output,re.M)
    if suite:
        data['tests'] = int(suite[1])
    return data


def credential_backup():
    # Only the trusted local release workflow may invoke the private custody tool.
    return subprocess.run(
        ['/usr/bin/python3', '-I', '-B', '-c',
         'import sys,runpy;sys.path.insert(0,"scripts");'
         'runpy.run_path("scripts/backup_credentials.py",run_name="__main__")'],
        cwd=ROOT, timeout=420, check=False).returncode


def command(category, args, scope, reason, group=None):
    with timed(category, scope=scope, reason=reason, group=group) as result:
        if category == 'commit':
            if credential_backup():
                result.update(status='FAIL', code=1, failure='credential backup')
                return 1
        if category == 'credential-change':
            # No command output enters the journal or terminal. Never pass values in argv.
            # Reconcile even after partial failure of an approved change.
            try:
                code = subprocess.run(args, stdout=subprocess.DEVNULL,
                                      stderr=subprocess.DEVNULL).returncode
            finally:
                backup_code = credential_backup()
            if code or backup_code:
                result.update(status='FAIL', code=1, failure='credential change or backup')
                return 1
            result.update(code=0)
            return 0
        with subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT) as child:
            totals = {}
            for line in child.stdout:
                sys.stdout.buffer.write(line)
                sys.stdout.buffer.flush()
                decoded = line.decode(errors='replace')
                totals.update(counts(decoded))
                if 'tests' in totals and decoded.strip() == 'OK':
                    totals.update({'pass':totals['tests'],'fail':0,'skipped':0})
            code = child.wait()
            result.update(code=code, counts=totals)
            if code:
                result.update(status='INTERRUPTED' if code in (-2,-15,130,143) else 'FAIL',
                              failure='command exit '+str(code))
            return code if code >= 0 else 128-code


def main(argv):
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices='init start finish run interrupt resume report complete checkpoint'.split())
    parser.add_argument('value', nargs='?')
    parser.add_argument('--group', choices=['tracker','usage','runner','reports','api','ledger','android','flutter','contract'])
    parser.add_argument('--reason', choices=REASONS)
    parser.add_argument('--scope', choices=['full','targeted'], default='full')
    parser.add_argument('--status', choices=['PASS','FAIL','INTERRUPTED','INCOMPLETE'], default='PASS')
    parser.add_argument('--migration', choices=['none','verified','pending'])
    args = parser.parse_args(argv[:argv.index('--')] if '--' in argv else argv)
    action, value = args.action, args.value
    if action == 'init':
        initialize(value)
    elif action in ('start','run'):
        if value not in CATEGORIES:
            parser.error('Invalid category')
        if action == 'run':
            return command(value, argv[argv.index('--')+1:], args.scope, args.reason,args.group)
        print(start(value, reason=args.reason))
    elif action == 'finish':
        finish(value, args.status)
    elif action == 'report':
        from release_report import render
        with journal() as (rows, path):
            target = ROOT / 'docs/releases' / (rows[0]['version']+'-execution-report.md')
            if rows[-1]['event']=='complete':
                target=STORE / (rows[0]['version']+'-final.md')
                from owner_report import generate
                if target.exists():
                    raise ValueError('Preserve the existing final report')
                target.write_text(generate(rows))
            else:
                target.write_text(render(rows))
            print(target)
    elif action == 'complete':
        if not args.migration:
            parser.error('Supply migration status')
        record(action, migration=args.migration, status=args.status)
    elif action in ('interrupt','resume'):
        record(action, reason=args.reason or 'session')
    if action in ('init','resume','checkpoint'):
        subprocess.run([sys.executable,'-B',str(ROOT/'scripts/check_codex_usage.py')], check=True)


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
