"""Match explicit OSV affected versions locally. Review ranges separately."""
from pathlib import Path
import json
import re
import zipfile
import subprocess

root = Path('.test-logs/osv22')
items = {}
def add(eco, package, version, scope):
    items.setdefault((eco, package, version), set()).add(scope)

for folder in ('backend', 'admin-web', 'scripts'):
    packages = json.loads(Path(folder, 'package-lock.json').read_text())['packages']
    for path, spec in packages.items():
        if path:
            add('npm', spec.get('name', path.split('node_modules/')[-1]),
                spec['version'], folder + ('-dev' if spec.get('dev') else ''))
for name, version in re.findall(r'^  (\w+):\n(?:(?:    .*\n)+?)    version: "([^"]+)"',
                                Path('pubspec.lock').read_text(), re.M):
    add('Pub', name, version, 'flutter')
if (root/'gradle.txt').exists():
    for name, version in re.findall(r'([\w.-]+:[\w.-]+):(?:[^ \n]+ -> )?([\w.+-]+)', (root/'gradle.txt').read_text()):
        add('Maven', name, version, 'prodRelease')
(root/'inventory.json').write_text(json.dumps([dict(ecosystem=e,name=n,version=v,scope=sorted(s))
    for (e,n,v),s in sorted(items.items())],indent=2))
ranges = []
for eco in ('Pub','Maven','npm'):
    local = {}
    for (e,n,v) in items:
        if e == eco:
            local.setdefault(n,set()).add(v)
    print(eco, len(local), 'packages')
    with zipfile.ZipFile(root/(eco+'.zip')) as db:
        for entry in db.infolist():
            if not entry.filename.endswith('.json'):
                continue
            doc = json.loads(db.read(entry))
            if doc.get('withdrawn'):
                continue
            for affected in doc.get('affected',[]):
                package = affected.get('package',{})
                name = package.get('name')
                if package.get('ecosystem') != eco or name not in local:
                    continue
                for version in local[name]:
                    for span in affected.get('ranges', []):
                        if span['type'] == 'SEMVER':
                            ranges.append([doc['id'], name, version, span['events']])
                    if version in affected.get('versions',[]):
                        print(doc['id'],name,version,sorted(items[eco,name,version]))
subprocess.run(['node', '-e', """
const semver = require('./backend/node_modules/semver');
for (const [id,name,v,events] of JSON.parse(require('fs').readFileSync(0))) {
  if (!semver.valid(v)) { console.log('unresolved',name,v); continue; }
  let hit=false;
  for (const event of events) {
    const [kind,at]=Object.entries(event)[0];
    if(at!=='0' && !semver.valid(at)){console.log('review',id);break;}
    if(at==='0'||semver.gte(v,at))
      hit=kind==='introduced'||(kind==='last_affected'&&semver.eq(v,at));
  }
  if(hit) console.log('range',id,name,v);
}
"""], input=json.dumps(ranges), text=True, check=True)
