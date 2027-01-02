"""Run disposable staff workflows. The strict Origin fixture owns port 5173."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
import uuid

import release_tracker as tracker

ROOT = Path(__file__).resolve().parents[1]
MATRIX = {
    'desktop': [('chromium', '1440x900'), ('webkit', '1440x900')],
    'mobile': [('chromium', '360x800'), ('webkit', '390x844')],
    'tablet': [('webkit', '768x1024')],
}
STEPS = ('fixtures', 'authentication', 'responsive', 'patients', 'catalog',
         'directory', 'family', 'scheduling', 'appointments', 'clinical', 'billing', 'dashboard', 'security', 'cleanup')


def checkpoint():
    usage = subprocess.check_output([sys.executable, '-B', ROOT/'scripts/check_codex_usage.py'])
    if json.loads(usage)['checkpoint_mode'] in ('SAFE_STOP', 'HANDOFF_PREPARATION'):
        raise KeyboardInterrupt


def release_web(workspace):
    # A bounded selection is explicit and fail-closed. Inspect transitive impact
    # separately before invoking this mode. The full runner remains the default.
    with tracker.journal() as (rows, _):
        if not rows or rows[-1]['event'] in ('complete', 'interrupt') or rows[0]['version'] == 'v0.20.5':
            raise SystemExit('An active non-milestone release is required')
        base = rows[0]['revision']
    def files(*args):
        return set(subprocess.check_output(['git', *args, '-z'], cwd=ROOT).decode().split('\0')) - {''}
    changed = files('diff', '--name-only', '--no-renames', base) | files('ls-files', '--others', '--exclude-standard')
    for name in changed:
        if not (name.startswith('admin-web/') or
                (name.endswith('.md') and (name.startswith('docs/') or name in ('CHANGELOG.md','PROGRESS.md')))):
            raise SystemExit('Unbounded inputs require broader verification')
    for task, category in [('lint','web-lint'), ('typecheck','web-typecheck'),
                           ('unit','web-unit'), ('bundle','web-build')]:
        with tracker.timed(category, scope='full'):
            subprocess.run(['npm','run',task],cwd=workspace/'admin-web',check=True,timeout=120)
        checkpoint()


def cleanup(name):
    # Only the label generated for this specific attempt is eligible.
    ids = subprocess.check_output(['docker','ps','-aq','--filter','label=pidental.web='+name],
                                  text=True,timeout=10).split()
    for cid in ids:
        subprocess.run(['docker','stop',cid],check=True,timeout=20)


def profile(workspace, device, engine, size, target, attempt):
    name = uuid.uuid4().hex
    env = {k:v for k,v in os.environ.items() if not k.startswith(
        ('STAFF_', 'DATABASE_', 'PG', 'GOOGLE_', 'FIREBASE_', 'LINK_', 'MIGRATION_', 'TEST_DATABASE_'))}
    if os.getenv('APP_ENV') not in (None, 'test'):
        raise RuntimeError('Disposable Web configuration required')
    env.update(APP_ENV='test',NODE_ENV='test',WEB_ENGINE=engine, WEB_SIZE=size, WEB_DEVICE=device, WEB_RUN=name)
    if os.getenv('PI_UI_AUDIT') == '1':
        import ui_audit
        env['PI_UI_FOLDER'] = str(ui_audit.output())
    group = f'staff-{device}-{engine}'
    with tracker.timed('browser-tests', group=group, reason='retry' if attempt else os.getenv('RELEASE_REASON'),
                       engine=engine, viewport=size, target=target,
                       effective=1, constraint='exclusive-origin') as result:
        try:
            process = subprocess.run(['node', 'verification/staff.mjs', '--browser'],
                                     cwd=workspace/'backend', env=env, timeout=150,
                                     stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        except BaseException:
            cleanup(name)
            raise
        output = process.stdout.decode(errors='replace')
        for step in STEPS:
            match = re.search(r'^METRIC '+step+r' (\d+)$', output, re.M)
            if match:
                result[step+'_s'] = int(match[1])/1000
        if 'authentication_s' in result:
            result['observed'] = 1
        if process.returncode:
            infra = any(token in output for token in
                        ('Cannot connect to the Docker daemon', 'ECONNRESET while pulling'))
            failure = 'infrastructure' if infra else 'workflow'
            result.update(code=process.returncode,classification=failure)
            line = re.search(r'browser\.mjs:(\d{3,}):', output) or re.search(r'browser\.mjs:(\d+):', output)
            if line:
                result['line'] = int(line[1])
            print(json.dumps(dict(group=group, **result)),flush=True)
            if infra:
                raise ConnectionError('Disposable stack unavailable')
            raise RuntimeError('Web workflow failed')
        if not all(step+'_s' in result for step in STEPS):
            raise RuntimeError('Incomplete Web timing evidence')
        print(json.dumps(dict(group=group,status='PASS',**result)),flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--device', choices=MATRIX)
    parser.add_argument('--engine', choices=['chromium', 'webkit'])
    parser.add_argument('--workspace', type=Path, default=ROOT)
    parser.add_argument('--web-only',action='store_true')
    args = parser.parse_args()
    target = int(os.getenv('TARGET_WEB_WORKERS', '2'))
    jobs = [(device, engine, size) for device, profiles in MATRIX.items()
            for engine, size in profiles if args.device in (None, device)
            and args.engine in (None, engine)]
    if not jobs or target < 1:
        parser.error('No applicable profiles or invalid worker target')
    if args.web_only:
        if args.device or args.engine or args.workspace != ROOT:
            parser.error('Web release selection requires the whole matrix')
        release_web(ROOT)
    for device, engine, size in jobs:
        checkpoint()
        for attempt in range(2):
            try:
                profile(args.workspace, device, engine, size, target, attempt)
                break
            except ConnectionError:
                if attempt:
                    raise
                with tracker.timed('external',group='docker'):
                    time.sleep(2)
            finally:
                checkpoint()


if __name__ == '__main__':
    main()
