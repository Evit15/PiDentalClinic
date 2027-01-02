"""Read a release ledger and existing journal. Never update the tracker."""
import argparse
import json
import re
import sys
from datetime import datetime
import subprocess
import time

from release_report import ICT, reconstruct
from release_tracker import ROOT, STORE, opened

UNKNOWN = 'UNKNOWN'
VERSION = r'v\d+\.\d+\.\d+'


def ledger(text):
    """Only an explicit Gate | Scope | Evidence table defines the denominator."""
    gates = {}
    table = re.search(r'^\|Gate\|Scope\|Evidence[^\n]*\n\|[-:| ]+\|\n((?:\|[^\n]+(?:\n|$))+)', text, re.M)
    if not table:
        return {}
    for line in table[1].splitlines():
        fields = [field.strip() for field in line.strip('|').split('|')]
        if len(fields) != 3 or not re.fullmatch(r'[A-Z]+\d+', fields[0]):
            return {}
        key, title, evidence = fields
        if key in gates:
            return {}
        gates[key] = (title, evidence.split(' ', 1)[0].upper())
    return gates


def read(path):
    data = path.read_bytes()
    # A writer may still be appending its last event.
    return [json.loads(line) for line in data.rpartition(b'\n')[0].splitlines()]


def final_time(version):
    path = f'.release-tracking/{version}-final.md'
    result = subprocess.run(['git', 'log', '-1', '--diff-filter=A', '--format=%ct',
                             '--', path], cwd=ROOT, capture_output=True, text=True)
    return int(result.stdout) if result.stdout.strip().isdigit() else None


def full(tasks):
    return next((t for t in reversed(tasks) if t['category'] == 'regression'
                 and t.get('scope') == 'full'), None)


def history(rows):
    """One final successful full run per earlier release on the same host."""
    for path in STORE.glob('v*.jsonl'):
        if not re.fullmatch(VERSION, path.stem) or path.stem == rows[0]['version']:
            continue
        try:
            past = read(path)
            if (not past or past[-1]['event'] != 'complete'
                    or past[0]['host'] != rows[0]['host'] or past[-1]['time'] >= rows[0]['time']):
                continue
            tasks, warnings = reconstruct(past)
            run = full(tasks)
            if (warnings or not run or run['status'] != 'PASS' or 'clock_gap_s' in run
                    or run['duration'] <= 0):
                continue
            end = final_time(path.stem) if run['session'] == past[-1]['session'] else None
            sample = {'regression': run['duration']}
            commit = next((t for t in reversed(tasks) if t['category'] == 'commit'
                           and t['status'] == 'PASS' and 'clock_gap_s' not in t), None)
            # Older finalizations predate the mandatory custody hook.
            custody = tuple(map(int, path.stem[1:].split('.'))) >= (0, 22, 0)
            if custody and commit:
                sample['commit'] = commit['duration']  # Includes the mandatory backup hook.
            if custody and end and end > tasks[-1]['begin']:
                sample['final'] = end - tasks[-1]['begin']
            yield sample
        except (ValueError, KeyError, OSError):
            continue


def duration(seconds):
    hours, rest = divmod(int(seconds), 3600)
    minutes, seconds = divmod(rest, 60)
    return (f'{hours:02}h ' if hours else '') + f'{minutes:02}m {seconds:02}s'


def clock(timestamp):
    return datetime.fromtimestamp(timestamp, ICT).strftime('%H:%M')


def estimate(samples, elapsed, now):
    values = [v for v in samples if v is not None]
    if len(values) < 2 or elapsed < 0 or elapsed >= max(values):
        return UNKNOWN
    low, high = max(0, min(values) - elapsed), max(values) - elapsed
    return (f'{duration(low)} – {duration(high)} remaining, ETA '
            f'{clock(now+low)} – {clock(now+high)} ICT ({len(values)} prior releases)')


def plan(text):
    """Each wave runs after the previous wave. Tasks within it run in parallel."""
    header = '|Wave|Remaining work|Tracker|Planning minutes|State|'
    if header not in text:
        return []
    result = []
    for line in text.split(header, 1)[1].splitlines()[2:]:
        if not line.startswith('|'):
            break
        fields = line.strip('|').split('|')
        if len(fields) != 5 or not fields[0].isdigit():
            return []
        result.append(fields)
    return result


def forecast(work, tasks, samples, now, committed, final, blocked):
    if not work:
        return UNKNOWN
    waves = {}
    missing = planned = 0
    confidence = 'HIGH'
    active = opened(tasks)
    for wave, title, key, fallback, state in work:
        if state == 'DONE' or (key == 'commit' and committed) or (key == 'final' and final):
            continue
        category, scope = ('regression', 'targeted') if key == 'targeted' else (key, 'full')
        task = next((t for t in reversed(tasks) if t['category'] == category
                     and t.get('scope') == scope), None)
        if task and key == 'regression' and task['id'] in active and any(
                t['category'] == 'shard' and t.get('status') == 'FAIL'
                and t['begin'] >= task['begin'] for t in tasks):
            # The failed attempt still needs cleanup before a fresh full pass.
            missing += 1
            task = None
        if task and task.get('status') == 'PASS' and state == 'AUTO':
            continue
        elapsed = now-task['begin'] if task and task['id'] in active else 0
        values = [s[key] for s in samples if key in s]
        if len(values) >= 2:
            low, high = min(values), max(values)
            if len(values) < 5 or high > low * 1.5:
                confidence = 'MEDIUM'
        elif re.fullmatch(r'\d+-\d+', fallback):
            low, high = [60 * int(n) for n in fallback.split('-')]
            planned += 1
        else:
            missing += 1
            continue
        if elapsed < 0 or high <= elapsed or low > high:
            missing += 1
            continue
        previous = waves.get(wave, (0, 0))
        waves[wave] = max(previous[0], low-elapsed), max(previous[1], high-elapsed)
    low = sum(pair[0] for pair in waves.values())
    high = sum(pair[1] for pair in waves.values())
    if not high and not missing:
        return UNKNOWN
    if planned or missing or blocked:
        confidence = 'LOW'
    span = f'{duration(low)} – {duration(high)}'
    basis = f'{confidence} · {planned} planning estimates'
    if missing or blocked:
        return f'UNKNOWN · {span} known work + {missing} unestimated · {basis}'
    return f'{span} remaining · {clock(now+low)} – {clock(now+high)} ICT · {basis}'


def summary(rows, gates, final, samples, now, work=()):
    tasks, warnings = reconstruct(rows)
    active = opened(rows)
    done = rows[-1]['event'] == 'complete'
    paused = rows[-1]['event'] == 'interrupt'
    run = full(tasks)
    passed = [key for key, (_, status) in gates.items() if status == 'PASS']
    remaining = [f'{key} {title}' for key, (title, _) in gates.items() if key not in passed]
    blockers = [key for key, (_, status) in gates.items() if status in ('BLOCKED', 'FAIL')]
    if paused:
        blockers.append('interrupted')
    if run and run['id'] in active and any(t['category'] == 'shard' and
            t.get('status') == 'FAIL' and t['begin'] >= run['begin'] for t in tasks):
        blockers.append('failed shard, retry required')
    if run and run['status'] == 'FAIL':
        blockers.append('last full regression failed')
    check = next((t for t in reversed(tasks) if t['event'] == 'checkpoint'), None)
    if check and check.get('mode') in ('SAFE_STOP', 'HANDOFF_PREPARATION'):
        blockers.append(check['mode'])
    if warnings:
        blockers.append('journal timing inconsistent')
    committed = done or any(t['category'] == 'commit' and t.get('status') == 'PASS' for t in tasks)
    if not committed:
        remaining.append('Stage A')
    if not final:
        remaining.append('Stage B')
    total = len(gates) + 2
    count = total - len(remaining)
    progress = (f'{100*count/total:.1f}% ({count}/{total} complete, {len(remaining)} remaining)'
                if gates else UNKNOWN)
    filled = count * 20 // total
    bar = '[' + '#' * filled + '-' * (20 - filled) + ']' if gates else ''
    print(rows[0]['version'], '· Acceptance-based progress (equal gates + commits, excludes effort)')
    print(bar, progress)
    print('Acceptance gates:', f'{len(passed)}/{len(gates)}' if gates else UNKNOWN, *passed)
    print('Remaining tasks:', (', '.join(remaining) or 'none') if gates else UNKNOWN)
    print('Active tasks')
    for task in tasks:
        if task.get('id') in active:
            elapsed = now - task['begin']
            print('  -', task['category'], task.get('group') or '',
                  duration(elapsed) if elapsed >= 0 else UNKNOWN)
    if not active:
        print('  -', 'complete' if done and final else 'paused' if paused else UNKNOWN)
    regression = UNKNOWN
    if run and run['id'] in active and not warnings:
        elapsed = now - run['begin']
        regression = estimate([s['regression'] for s in samples], elapsed, now)
    elif run and run['status'] == 'PASS':
        regression = 'complete'
    print('Regression ETA:', regression)
    eta = forecast(work, tasks, samples, now, committed, final,
                   paused or warnings or any(b != 'last full regression failed' for b in blockers))
    print('Overall release ETA:', 'complete' if done and final else eta)
    if check:
        print('Usage remaining at', datetime.fromtimestamp(check['begin'], ICT).strftime('%Y-%m-%d %H:%M'), 'ICT', check.get('mode', UNKNOWN),
              *(f'{k}={check[k]:.1f}%' if check.get(k) is not None else f'{k}={UNKNOWN}'
                for k in ('five_hour', 'weekly', 'context')))
    else:
        print('Usage remaining:', UNKNOWN)
    print('Recorded blockers:', ', '.join(blockers) or 'none recorded')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--release', required=True)
    parser.add_argument('--watch', action='store_true', help='refresh an interactive terminal every five seconds')
    args = parser.parse_args()
    if not re.fullmatch(VERSION, args.release):
        parser.error('Expected vX.Y.Z')
    path = STORE / (args.release + '.jsonl')
    spec = ROOT / 'docs/releases' / (args.release + '.md')
    if not path.is_file():
        parser.error('Release journal unavailable')
    rows = read(path)
    if not rows or rows[0].get('version') != args.release:
        parser.error('Release journal mismatch')
    samples = list(history(rows))
    watch = args.watch and sys.stdout.isatty()
    while True:
        text = spec.read_text() if spec.exists() else ''
        gates = ledger(text)
        final = final_time(args.release) if rows[-1]['event'] == 'complete' else None
        if watch:
            print('\033[H\033[2J', end='')
        summary(rows, gates, final, samples, time.time(), plan(text))
        if not watch or rows[-1]['event'] in ('complete', 'interrupt'):
            return
        sys.stdout.flush()
        time.sleep(5)
        rows = read(path)


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        pass
