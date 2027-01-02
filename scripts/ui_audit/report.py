"""Generate an offline gallery from a single isolated batch. Never infer a pass from a PNG."""
import argparse
from collections import Counter
import json
import os
from pathlib import Path

from . import ROOT, output
from .inventory import FEATURES, WEB, inventory


def source_checks():
    checks = {}
    for file in sorted(FEATURES.rglob('*.dart')):
        source = file.read_text()
        checks[str(file.relative_to(ROOT))] = {
            'Scaffold': source.count('Scaffold('), 'PiScrollView': source.count('PiScrollView('),
            'PiColumn':source.count('PiColumn('), 'PiList':source.count('PiList('),
            'piCard':source.count('piCard('), 'piExpansion':source.count('piExpansion('),
            'Wrap':source.count('Wrap('),'runSpacing':source.count('runSpacing: PiBrand.gap'),
            'opaque overrides':source.count('backgroundColor: Colors.white'),
            'raw dropdown':source.count('DropdownButton<')+source.count('DropdownButtonFormField<')}
    for file in sorted(WEB.glob('*.tsx')):
        source = file.read_text()
        checks[str(file.relative_to(ROOT))] = {
            'forms':source.count('<form'), 'Select':source.count('<Select'),
            'raw select':source.count('<select') if file.name!='select.tsx' else 0,
            'confirm':source.count('confirm(')}
    return checks


def identify(row):
    if 'dialog' in row:
        yield row['dialog']
    elif 'section' in row:
        section = row['section']
        # Inbox renders its destination inline without changing the staff tab.
        if section == 'inbox' and row.get('panel') in ('Ngày','detail'):
            section = 'appointments'
        yield 'w:'+section+(':'+row['panel'] if row.get('panel') else '')
    else:
        path = row['route']
        # Modal observations belong to the active dialog only.
        dialogs = [p for p in row['panels'] if p.startswith('audit-')]
        if dialogs:
            yield from dialogs
            return
        yield 'a'+path
        for panel in row['panels']:
            if panel.startswith('view-'):
                base = '/appointments' if path in ('/book','/my-appointments') else path
                yield base+':'+panel[5:]
            elif panel.endswith('Dialog') or (panel == 'History' and path == '/history'):
                continue
            else:
                yield 'p:'+panel


def classify(item):
    rows = item['observations']
    if not rows:
        return 'NOT VERIFIED', 'No matching runtime sample. Conditional access, native picker or fixture branch not observed.'
    if item['kind']=='dialog' and item['platform']=='Web':
        return 'NEEDS REVIEW','Native confirm invoked. Browser chrome is outside DOM inspection.'
    usable = [r for r in rows if 'loading' not in r.get('states',[])]
    if not usable:
        return 'NEEDS REVIEW','Loading only'
    problems = sorted({p for r in usable for p in r['issues']})
    if problems:
        return ('FAIL' if any(p.startswith("transparent-field") for p in problems) or set(problems) & {'opaque-screen','palette','pattern','horizontal-overflow','transparent-field'} else 'NEEDS REVIEW'), ', '.join(problems)
    measured = [r for r in usable if r.get('controls',0)]
    if not measured:
        return 'NEEDS REVIEW','No measurable controls'
    matrix = {('chromium','1440x900'),('webkit','1440x900'),('chromium','360x800'),
              ('webkit','390x844'),('webkit','768x1024')}
    if item['platform']=='Web':
        missing = matrix - {(r['engine'],r['viewport']) for r in measured}
        if missing:
            return 'NEEDS REVIEW','Missing measurements: ' + ', '.join(
                ' '.join(profile) for profile in sorted(missing))
    if not any(r.get('image') for r in measured):
        return 'NEEDS REVIEW','Image withheld on sensitive or transient surfaces'
    return 'PASS','Observed controls passed automated checks. Other states and roles not inferred.'


def generate(folder, comparisons=False):
    screens = inventory()
    unknown = set()
    for file in sorted(folder.glob('*/*/*.json')):
        row = json.loads(file.read_text())
        if file.with_suffix('.png').exists():
            row['image'] = str(file.with_suffix('.png').relative_to(folder))
        for key in identify(row):
            if key in screens:
                screens[key]['observations'].append(row)
            else:
                unknown.add(key)
    for key,item in screens.items():
        item['status'],item['reason']=classify(item)
        item['id']=key
    counts=Counter(s['status'] for s in screens.values())
    stats=dict(total=len(screens),visited=len(screens)-counts['NOT VERIFIED'],
        verified=counts['PASS'], flagged=sum(any(o.get('issues') for o in s['observations']) for s in screens.values()),
        statuses=counts, unmatched=sorted(unknown))
    data=dict(batch=folder.name,stats=stats,screens=list(screens.values()),source=source_checks())
    if comparisons:
        base=ROOT/'.test-logs/ui221'
        assert (base/'comparison.html').exists()
        data['pairs']=list(json.loads((base/'baseline.json').read_text()))
    payload=json.dumps(data,ensure_ascii=False,indent=2)
    (folder/'inventory.json').write_text(payload)
    html=Path(__file__).with_name('gallery.html').read_text()
    (folder/'index.html').write_text(html.replace('/*DATA*/',payload.replace('<','\\u003c')))
    print(json.dumps(stats,ensure_ascii=False))
    return data


if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('batch')
    parser.add_argument('--comparisons',action='store_true')
    args=parser.parse_args()
    os.environ['PI_UI_BATCH']=args.batch
    folder=output()
    if not folder.is_dir():parser.error('Missing local audit folder')
    generate(folder,args.comparisons)
