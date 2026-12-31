"""Project journal events into an exclusive interval ledger and chronological report."""
from collections import Counter
from datetime import datetime
from zoneinfo import ZoneInfo

ICT = ZoneInfo('Asia/Ho_Chi_Minh')
WAIT = {'approval','user','external'}
CODE = {'database','schema','migration-design','backend','web','flutter','infrastructure'}
FIX = {'fix','backend-fix','flutter-fix'}
BACKEND = {'backend-tests','integration','concurrency','database-tests','upgrade','replay'}
WEB = {'web-lint','web-typecheck','web-build','web-unit','browser-tests','responsive','cross-platform'}
TESTS = BACKEND | WEB | {'android-tests','flutter-tests','widget-tests','verification','regression'}
HIDDEN = {'time','event','session','category','status','seconds','end','begin','duration'}


def duration(seconds):
    if seconds is None:
        return '—'
    minutes, ms = divmod(round(seconds*1000),60000)
    hours, minutes = divmod(minutes,60)
    return f'{hours}h {minutes:02}m {ms/1000:06.3f}s'


def stamp(t):
    return datetime.fromtimestamp(t,ICT).strftime('%Y-%m-%d %H:%M:%S.%f')[:-3] if t is not None else '—'


def reconstruct(rows):
    timeline, pending, warnings = [], {}, []
    previous = None
    for event in rows:
        now = datetime.fromisoformat(event['time']).timestamp()
        if previous is not None and now < previous:
            warnings.append('Clock moved backwards. Calendar breakdown unavailable.')
        kind = event['event']
        if kind == 'resume':
            if timeline[-1]['event'] == 'interrupt':
                timeline[-1].update(end=now,duration=now-previous if now>=previous else None)
            pending.clear()
        if kind == 'interrupt':
            pending.clear()
        previous = now
        if kind == 'finish':
            task = pending.pop(event['id'],None)
            if task is None:
                warnings.append('Unmatched finish '+event['id'])
                continue
            wall = now-task['begin']
            elapsed = event.get('seconds',wall)
            if wall < 0 or elapsed < 0 or elapsed-wall>1:
                warnings.append('Clock mismatch '+event['id'])
                task.update(status='CLOCK ERROR')
                continue
            # A suspended host can advance UTC while its monotonic clock stops.
            # Preserve both observations without inventing a position for the gap.
            if wall-elapsed>1:
                task['clock_gap_s'] = wall-elapsed
            task.update(event, end=now,duration=elapsed)
            if task.get('reason')=='unspecified' and task.get('scope')=='full':
                task['reason']='full verification'
            continue
        task = dict(event,begin=now,category=event.get('category',kind))
        if kind == 'start':
            pending[event['id']] = task
            task['status'] = 'INCOMPLETE'
        timeline.append(task)
    notes={t['target']:t['summary'] for t in timeline if t['event']=='annotation'}
    for t in timeline:
        if t.get('id') in notes:
            t['summary']=notes[t['id']]
    return timeline,warnings


def slices(tasks):
    edges = []
    for i,t in enumerate(tasks):
        if 'clock_gap_s' not in t and t.get('end',0)>t['begin']:
            edges.extend([(t['begin'],1,i),(t['end'],0,i)])
    live = {}
    previous = None
    for point,enter,i in sorted(edges):
        if live and point>previous:
            yield point-previous, list(live.values())
        if enter:
            live[i] = tasks[i]
        else:
            del live[i]
        previous = point


def ledger(tasks):
    totals = Counter()
    for seconds,live in slices(tasks):
        # A running command takes precedence over a concurrent wait.
        active = [t for t in live if t['category'] not in WAIT]
        chosen = (active or live)[-1]
        totals[chosen['category']] += seconds
        if any(t['category'] in TESTS and t.get('reason') in
               ('retry','fix','resume','environment') for t in live):
            totals['_retry'] += seconds
    return totals


def concurrency(tasks):
    # Host API probes and provider calls stay in the ledger, outside device overlap.
    tasks = [t for t in tasks if t.get('device') is not None]
    total = sum(t.get('duration',0) for t in tasks)
    union = overlap = peak = 0
    for seconds,live in slices(tasks):
        union += seconds
        devices = len({t['device'] for t in live})
        peak = max(peak,devices)
        if devices>1:
            overlap += seconds
    return f'sum {duration(total)}, union {duration(union)}, overlap {duration(overlap)}, peak {peak}'


def details(t):
    return ' · '.join(f'{k}={duration(v) if k.endswith("_s") else v}' for k,v in t.items()
                      if k not in HIDDEN and v not in (None,{},[])).replace('|','/').replace('\n',' ')


def render(rows):
    tasks,warnings = reconstruct(rows)
    first,last = tasks[0],tasks[-1]
    done = last['event']=='complete'
    totals = ledger(tasks)
    # A finish closes its original timeline item. Its time may be later
    # than the start of the last item, especially for nested operations.
    through = datetime.fromisoformat(rows[-1]['time']).timestamp()
    calendar = through-first['begin']
    waiting = sum(totals[k] for k in WAIT)
    gap = totals['interrupt']
    active = sum(v for k,v in totals.items() if not k.startswith('_'))-waiting-gap
    unknown = max(0,calendar-active-waiting-gap)
    if warnings:
        calendar = active = waiting = gap = unknown = None
    gaps=[]
    cursor=first['begin']
    for t in tasks:
        if 'end' not in t or 'clock_gap_s' in t:
            continue
        if t['begin']>cursor:
            gaps.append((cursor,t['begin']))
        cursor=max(cursor,t['end'])
    if through>cursor:
        gaps.append((cursor,through))
    lines = [f"# {first['version']} execution report", '', '## A. Executive summary','',
             f"Status **{last['status'] if done else 'OPEN'}** · {len(set(t['session'] for t in tasks))} sessions · Asia/Ho_Chi_Minh (ICT)",
             '', f"Start {stamp(first['begin'])} · Finish {stamp(last['begin']) if done else 'pending'} · Evidence through {stamp(through)}",
             '', f'Calendar {duration(calendar)} · Active {duration(active)} · Waiting {duration(waiting)} · Interruptions {duration(gap)} · Unknown {duration(unknown)}',
             '', 'Only closed spans count. Open or abandoned work has no inferred duration. Unmarked session gaps remain unknown. Elapsed phases do not measure inference or CPU time. Quotas are remaining percentages, not token counts. Missing fields are unknown.',
             'clock_gap_s marks excess UTC time over measured duration. These spans retain outcomes and elapsed measurements but are excluded from interval totals. Independently measured nested spans still count.', '',
             *warnings, '', '## B. Timeline','',
             '|#|Session|Start ICT|End ICT|Duration|Activity|Description|Result|Evidence|',
             '|---|---|---|---|---|---|---|---|---|']
    for i,t in enumerate(tasks,1):
        lines.append(f"|{i}|{t['session']}|{stamp(t['begin'])}|{stamp(t.get('end'))}|{duration(t.get('duration'))}|{t['category']}|{t.get('summary') or t.get('group') or t.get('reason') or t['event']}|{t.get('status','—')}|{details(t)}|")
    quota = [t for t in tasks if t['event']=='checkpoint']
    if quota:
        lines += ['',f"Usage observations — {len(quota)}. Columns five_hour, weekly and context show remaining percentages. Missing fields are unavailable."]
        for field in ('five_hour','weekly','context'):
            samples = [t[field] for t in quota if t.get(field) is not None]
            if samples:
                lines.append(f"- {field} first to last — {samples[0]:.2f}% to {samples[-1]:.2f}% remaining")
                if field=='context':
                    lines.append(f"- Last context utilization — {100-samples[-1]:.2f}%")
    lines += ['', '## C. Exclusive time by activity','',
              'Latest starting active span wins each interval. Waits count only outside active work. Missing categories have no closed measurements.','']
    if not warnings:
        lines.extend(f'- {k} — {duration(v)}' for k,v in totals.items() if not k.startswith('_'))
    for title,kinds in [('D. Backend and database attempts',BACKEND),('E. Infrastructure attempts',{'verification','docker-build','regression'}),('F. Flutter attempts',{'flutter-analysis','flutter-tests','widget-tests'}),('G. Android attempts',{'android-tests'}),('G.1 Web and cross-platform attempts',WEB)]:
        lines += ['', '## '+title,'']
        attempts = [t for t in tasks if t['category'] in kinds]
        if not attempts:
            lines.append('No attempts recorded.')
        for t in attempts:
            lines.append(f"- {t['category']} · {stamp(t['begin'])} → {stamp(t.get('end'))} · {duration(t.get('duration'))} · {t['status']} · {details(t)}")
            if t['category']=='android-tests':
                parts = [p for p in tasks if p['session']==t['session'] and
                         t['begin']<=p['begin']<=t.get('end',through) and
                         p['category'] in {'install','authentication','fixtures','shard','runtime','readiness','startup','android-build','provisioning'}]
                for p in parts:
                    lines.append(f"  - {p['category']} {duration(p.get('duration'))} · {p['status']} · {details(p)}")
                for category in ('install','fixtures','shard'):
                    spans=[p for p in parts if p['category']==category]
                    if spans:
                        lines.append('  - '+category+' wall coverage '+duration(sum(s for s,_ in slices(spans))))
                lines.append('  - Runtime '+concurrency([p for p in parts if p['category']=='runtime']))
    lines += ['','## H. Defects and fixes','']
    for t in tasks:
        if t.get('status')=='FAIL' or t['category'] in FIX|{'investigation','android-investigation'}:
            lines.append(f"- {stamp(t['begin'])} → {stamp(t.get('end'))} · {t['category']} · {duration(t.get('duration'))} · {details(t)}")
    lines += ['','## I. Waiting and interruptions','',
              'No time is assigned to a wait unless measured. Session breaks require an explicit interruption and resume.','']
    for t in tasks:
        if t['category'] in WAIT|{'interrupt','resume'}:
            lines.append(f"- {stamp(t['begin'])} · {t['category']} · {duration(t.get('duration'))} · {details(t)}")
    if not warnings:
        lines.extend(f'- Unclassified {stamp(a)} → {stamp(b)} · {duration(b-a)}' for a,b in gaps if b-a>=1)
        lines.append('- Subsecond gaps are included in the unknown total.')
    lines += ['','## J. Performance observations','']
    failures = [t for t in tasks if t.get('status')=='FAIL' and t['category']!='regression']
    lines.append('- Failed leaf commands and phases, union — '+duration(sum(n for n,_ in slices(failures))))
    android = [t for t in tasks if t['category']=='android-tests' and t.get('duration')]
    if android:
        slow=max(android,key=lambda t:t['duration'])
        lines.append(f"- Slowest Android attempt {slow['attempt']} — {duration(slow['duration'])}")
    for label,kinds in [('Development',CODE|FIX|{'architecture','repository','documentation','investigation'}),('Test',TESTS-{'regression'})]:
        longest = max((t for t in tasks if t['category'] in kinds and 'duration' in t),
                      key=lambda t:t['duration'],default=None)
        if longest:
            lines.append(f"- Longest {label.lower()} phase — {longest['category']} {duration(longest['duration'])}")
    if not warnings:
        for label,kinds in [('Implementation',CODE),('Fixes',FIX),('Explicit reruns',{'_retry'}),('Boot readiness',{'startup'})]:
            lines.append(f'- {label} — {duration(sum(totals[k] for k in kinds))} measured')
    failed = [t for t in tasks if t['category'] in TESTS and t.get('status')=='FAIL']
    if failed:
        lines.append(f'- {len(failed)} failed test or enclosing verification spans. Run focused failures before repeating full gates.')
    builds = [t for t in tasks if t['category']=='android-build' and t.get('duration')]
    if builds:
        lines.append('- Compare incremental build caching against '+duration(sum(b['duration'] for b in builds))+f' across {len(builds)} measured APK commands before changing build policy.')
    lines += ['- '+concurrency([t for t in tasks if t['category']=='runtime'])+' across runtime intervals.',
              f"- Existing device selections — {sum(t.get('existing',0) for t in tasks)}. Headless counts cover new launches only.",
              '- No inferred critical path or speedup. Check repeated builds and failed attempts before optimizing. Group counts exclude reused passes.',
              '', '## K. Release verification','']
    for t in tasks:
        if t['category'] in {'regression','migration','post-migration','commit','cleanup'}:
            lines.append(f"- {t['category']} · {t['status']} · {details(t)}")
    lines.extend(['- '+details(t) for t in tasks if t['event']=='acceptance'])
    lines.append(('Completion snapshot · '+details(last)) if done else 'Pre-commit snapshot. See local final journal summary for commit and final tree.')
    return '\n'.join(lines)+'\n'
