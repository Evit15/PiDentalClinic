"""Join a local dpkg source inventory against the public Debian tracker."""
from collections import Counter
import sys
import json
from pathlib import Path

root = Path('.test-logs/osv22')
db = json.loads((root/'debian.json').read_text())
packages = dict(line.split() for line in (root/'debian-packages.txt').read_text().splitlines())
rows = []
for package, version in packages.items():
    for issue, info in db.get(package, {}).items():
        release = info.get('releases', {}).get('bookworm', {})
        if release.get('status') == 'open':
            rows.append([package, issue, release.get('urgency', 'unknown')])
        elif release.get('fixed_version') not in [None, '0', version]:
            fixed = release['fixed_version']
            if all(part and all(c.isalnum() or c in '.:~+-_' for c in part)
                   for part in (version, fixed)):
                print(version, fixed, package, issue)
(root/'debian-open.json').write_text(json.dumps(rows, indent=2))
print(len(packages), Counter(row[2] for row in rows), file=sys.stderr)
