"""Vietnamese owner view of the existing release journal. No new event store."""
import argparse
import json
import re
import subprocess
from datetime import datetime
from pathlib import Path

import release_report as report

ROOT = Path(__file__).resolve().parents[1]
STORE = ROOT / '.release-tracking'
LETTERS = 'ABCDEFGHIJKLMNOPQ'
NA = 'Không đo riêng'


def sec(value):
    return NA if value is None else f'{value:.3f}'


def table(header, rows):
    lines = [header, '|'.join(['---'] * len(header.split('|')))]
    lines.extend('|'.join(str(x).replace('|','/').replace('\n',' ') for x in row) for row in rows)
    return '\n'.join('|'+line+'|' for line in lines)


def union(tasks):
    return sum(n for n,_ in report.slices(tasks))


def android(tasks):
    attempts = []
    for a in tasks:
        if a['category'] != 'android-tests':
            continue
        parts = [t for t in tasks if t['session']==a['session'] and
                 a['begin'] <= t['begin'] < a.get('end',float('inf'))]
        runs = [t for t in parts if t['category']=='runtime' and t.get('device') is not None and 'end' in t]
        slices = list(report.slices(runs))
        elapsed = union(runs)
        overlap = sum(n for n,live in slices if len({t['device'] for t in live})>1)
        def span(kind):
            items = [t for t in parts if t['category']==kind and 'end' in t]
            if not items:
                return None
            return union(items) if kind=='install' else sum(t['duration'] for t in items)
        devices = [] if 'clock_gap_s' in a else a.get('devices',[])
        wall = a.get('duration')
        busy = {d:union([t for t in runs if t['device']==d]) for d in devices}
        flows = []
        for shard in (t for t in parts if t['category']=='shard'):
            group = shard['group']
            own = [t for t in runs if t['group']==group]
            peers = sorted({p['group'] for t in own for p in runs if 'clock_gap_s' not in t and 'clock_gap_s' not in p and t['device']!=p['device']
                            and max(t['begin'],p['begin'])<min(t['end'],p['end'])})
            flows.append((group,shard['device'],a['attempt'],
                          sec(sum(t['duration'] for t in own) if own else None),
                          ', '.join(peers) or '—',shard['status']))
        attempts.append(dict(event=a,flows=flows,wall=wall,busy=busy,union=elapsed,
                             overlap=overlap,ratio=100*overlap/elapsed if elapsed else None,
                             install=span('install'),fixtures=span('fixtures'),
                             auth=span('authentication'),build=a.get('build_s')))
    return attempts


def timing(tasks):
    ledger = report.ledger(tasks)
    calendar = tasks[-1]['begin']-tasks[0]['begin']
    wait = sum(ledger[k] for k in report.WAIT)
    gap = ledger['interrupt']
    active = sum(v for k,v in ledger.items() if not k.startswith('_'))-wait-gap
    rows = [('Lịch',sec(calendar)),('Hoạt động',sec(active)),
            ('Gián đoạn',sec(gap) if gap else 'N/A'),('Chờ có ghi nhận',sec(wait) if wait else 'N/A'),
            ('Chưa phân loại',sec(max(0,calendar-active-gap-wait)))]
    for label, keys in [
        ('Kho mã','repository'),('Yêu cầu và kiến trúc','decisions architecture'),
        ('Backend','backend'),('Web','web'),('Build Web','web-build'),('Trình duyệt','browser-tests responsive'),('Phân tích tác động','impact'),('Web tĩnh và đơn vị','web-unit web-lint web-typecheck'),('Liên nền tảng','cross-platform'),('Flutter','flutter'),('Hạ tầng','infrastructure'),
        ('Cơ sở dữ liệu','database migration-design'),('Điều tra','investigation android-investigation'),
        ('Sửa lỗi','fix backend-fix flutter-fix'),('Xác minh backend','backend-tests lint integration'),
        ('Xác minh Flutter','flutter-tests flutter-analysis widget-tests'),
        ('PostgreSQL','database-tests replay upgrade concurrency post-migration migration'),
        ('Android','android-tests discovery readiness startup provisioning runtime install shard authentication'),
        ('Build','android-build backend-build docker-build'),('Tài liệu','documentation'),
        ('Git','commit'),('Thu dọn','cleanup'),('Rà soát','review'),
        ('Kiểm tra chung, schema và dữ liệu mẫu','verification regression fixtures schema')]:
        values = [ledger[k] for k in keys.split() if k in ledger]
        rows.append((label,sec(sum(values)) if values else 'N/A'))
    return table('Thời gian độc quyền|Giây',rows)


def checks(tasks, categories):
    rows = []
    for t in tasks:
        if t['category'] not in categories:
            continue
        counts = t.get('counts',{})
        rows.append((t['category']+' '+(t.get('group') or ''),t.get('attempt','—'),t.get('scope','—'),
                     report.stamp(t['begin'])[11:],report.stamp(t.get('end'))[11:] or '—',
                     sec(t.get('duration')),'/'.join(str(counts.get(k,'—')) for k in ('pass','fail','skipped')),
                     t['status'],t.get('summary') or t.get('failure','—')))
    return table('Kiểm tra|Lần|Phạm vi|Bắt đầu ICT|Kết thúc ICT|Giây|Đạt/lỗi/bỏ|Kết quả|Lý do',rows) if rows else 'N/A'


def session_rows(tasks):
    for n,s in enumerate(dict.fromkeys(t['session'] for t in tasks),1):
        group = [t for t in tasks if t['session']==s]
        measured = [t for t in group if t['category']!='interrupt']
        ledger = report.ledger(measured)
        wait = sum(ledger[k] for k in report.WAIT)
        last = group[-1]
        yield (n,s,report.stamp(group[0]['begin']),report.stamp(last['begin']),
               sec(union(measured)-wait),sec(wait) if wait else '—',
               last.get('reason',last['event']),sec(last.get('duration')) if last['event']=='interrupt' else 'N/A')


def render(rows, notes, generated):
    tasks,warnings = report.reconstruct(rows)
    first,last = tasks[0],tasks[-1]
    if warnings or last['event']!='complete':
        raise ValueError('Journal incomplete or clocks inconsistent')
    headings = re.findall(r'^## ([A-Q])\. .+$',notes,re.M)
    if headings!=list(LETTERS) or any(not body.partition('\n')[2].strip() for body in re.split(r'(?m)^## ',notes)[1:]):
        raise ValueError('Expected sections A–Q')
    commits = [t for t in tasks if t['category']=='commit' and t['status']=='PASS']
    impl = commits[-1]
    sections = re.split(r'(?m)(?=^## [A-Q]\. )',notes)
    def add(letter,text):
        sections[LETTERS.index(letter)+1] += '\n'+text+'\n\n'
    add('A',f"Trạng thái **{last['status']}** · {len(set(t['session'] for t in tasks))} phiên. "
        f"Bắt đầu {report.stamp(first['begin'])} ICT ({rows[0]['time']} UTC). "
        f"Chốt triển khai {report.stamp(impl['end'])} ICT. Khóa số liệu {report.stamp(last['begin'])} ICT. "
        f"Lập báo cáo {generated} ICT.")
    add('C',timing(tasks))
    ledger = report.ledger(tasks)
    dev = sum(ledger[k] for k in ('backend','web','flutter','infrastructure','database','migration-design'))
    verification = union([t for t in tasks if t['category'] in report.TESTS |
                          {'web-build','browser-tests','flutter-analysis','lint','post-migration','docker-build','backend-build'}])
    add('C',f"Tổng các nhãn triển khai {sec(dev) if dev else NA} s. "
        f"Hợp các khoảng kiểm tra và build {sec(verification) if verification else NA} s. "
        "Đây là hai góc nhìn có thể chồng nhau, không cộng với bảng trên.")
    sanitized = [{k:v for k,v in row.items() if k!='host'} for row in rows]
    timeline = report.render(sanitized).split('## B. Timeline')[1].split('## C.')[0]
    add('D',timeline.replace('|#|','|Step|').strip())
    add('E',table('Phiên|Mã|Bắt đầu ICT|Kết thúc ICT|Hoạt động (s)|Chờ (s)|Dừng|Đến lần tiếp tục (s)',session_rows(tasks)))
    add('F',checks(tasks,report.WEB | {'backend-tests','backend-build','lint','integration','verification','regression'}))
    add('G',checks(tasks,{'flutter-analysis','flutter-tests','widget-tests'}))
    add('H',checks(tasks,{'migration','replay','post-migration','upgrade','database-tests','concurrency'}))
    for a in android(tasks):
        t = a['event']
        counts = t.get('counts',{})
        add('I',f"### Lần {t['attempt']} · {t.get('scope','—')} · {t['status']}\n\n"
            f"Máy yêu cầu/thực tế {t.get('requested','—')}/{t.get('effective','—')}. "
            f"Cấp máy {sec(t.get('provision_s'))} s, khởi động mới {t.get('launched','—')} máy, "
            f"sẵn sàng {sec(t.get('readiness_s'))} s. Fallback {t.get('fallback') or 'không ghi nhận'}. "
            f"Đạt/lỗi/bỏ/chờ " + '/'.join(str(counts.get(k,'—')) for k in ('pass','fail','skipped','pending'))+
            '.\n\n'+table('Build|Cài|Fixture|Auth|Hợp|Song song|% hợp|Tổng',[
                [sec(a[k]) for k in ('build','install','fixtures','auth','union','overlap','ratio','wall')]])+
            '\n\n'+table('Máy|Có kịch bản (s)|Ngoài kịch bản (s)|% tổng',[
                (d,sec(n),sec(t['end']-t['begin']-n),sec(n*100/(t['end']-t['begin']))) for d,n in a['busy'].items() if a['wall']]))
        add('J',table('Workflow|Máy|Lần|Giây|Thực chạy cùng|Kết quả',a['flows']))
    add('O',f"Triển khai `{last['commit']}` trong {sec(impl['duration'])} s. "
        f"Git khi khóa sổ **{last['tree']}**. Migration **{last['migration']}**.")
    return ''.join(sections).strip()+'\n'


def validate(rows, text):
    version = rows[0]['version']
    if not re.fullmatch(r'v\d+\.\d+\.\d+',version) or version not in text.splitlines()[0]:
        raise ValueError('Incorrect report version')
    canonical = text.split('\n# Phụ lục lưu trữ')[0]
    if re.findall(r'^## ([A-Q])\. ',canonical,re.M)!=list(LETTERS):
        raise ValueError('Missing or reordered sections')
    if re.search(r'(?i)postgres(?:ql)?://|bearer\s+\S+|-----BEGIN .*KEY|/Users/|@example\.|AIza[\w-]{20}|[\w.-]+@[\w.-]+\.[a-z]{2,}|(?:password|secret|token)=[^ ]+',text):
        raise ValueError('Unsafe report content')
    commit = rows[-1]['commit']
    if not re.fullmatch('[0-9a-f]{40}',commit) or commit not in canonical:
        raise ValueError('Missing implementation commit')
    subprocess.run(['git','merge-base','--is-ancestor',commit,'HEAD'],check=True)
    tasks,warnings = report.reconstruct(rows)
    if warnings or rows[-1]['event']!='complete' or timing(tasks) not in canonical:
        raise ValueError('Inconsistent timing ledger')
    lines = {line.split('|',2)[1]:line for line in canonical.splitlines()
             if re.match(r'^\|[0-9]+\|[a-f0-9]{8}\|',line) and len(line.split('|'))==11}
    for i,t in enumerate(tasks,1):
        line = lines.get(str(i),'')
        if not line.startswith(f"|{i}|{t['session']}|{report.stamp(t['begin'])}|"):
            raise ValueError('Missing chronological evidence')
        if f"|{t['category']}|" not in line or f"|{t.get('status','—')}|" not in line:
            raise ValueError('Missing result or event')
        if t.get('id') and f"id={t['id']}" not in line:
            raise ValueError('Missing attempt')
        if 'attempt' in t and f"attempt={t['attempt']}" not in line:
            raise ValueError('Incorrect attempt number')
    for a in android(tasks):
        if not 0 <= a['overlap'] <= a['union'] or any(sec(a[k]) not in canonical for k in ('overlap','union','ratio')):
            raise ValueError('Inconsistent Android intervals')
    for name,ignored in [(version+'-final.md',False),(version+'.jsonl',True),('active',True),('lock',True)]:
        code = subprocess.run(['git','check-ignore','-q','--no-index',STORE/name]).returncode
        if code != int(not ignored):
            raise ValueError('Incorrect Git ignore boundary')


def generate(rows, generated=None):
    version = rows[0]['version']
    notes = (ROOT/'docs/releases'/(version+'-owner.md')).read_text()
    text = render(rows,notes,generated or report.stamp(datetime.now().timestamp()))
    validate(rows,text)
    return text


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check',required=True)
    version = parser.parse_args().check
    if not re.fullmatch(r'v\d+\.\d+\.\d+',version):
        parser.error('Expected vX.Y.Z')
    rows = list(map(json.loads,(STORE/(version+'.jsonl')).read_text().splitlines()))
    text = (STORE/(version+'-final.md')).read_text()
    validate(rows,text)
    notes = ROOT/'docs/releases'/(version+'-owner.md')
    if notes.exists():
        generated = re.search(r'Lập báo cáo (.*?) ICT\.',text).group(1)
        if text != generate(rows,generated):
            raise ValueError('Report differs from reviewed content')
    print('PASS canonical report', version)
