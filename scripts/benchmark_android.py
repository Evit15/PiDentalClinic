"""Compare fresh isolated stacks with equivalent entrypoints."""
import json
import os
import subprocess
import sys
from android_runner import ROOT, SAFE


def measure(count):
    before = set(ROOT.glob('*/result.json'))
    subprocess.run(['python3','-B','scripts/check_codex_usage.py'],check=True)
    result = subprocess.run(['./scripts/run_android_tests.sh','--groups',*SAFE],
                            env=dict(os.environ,TARGET_EMULATORS=str(count)))
    subprocess.run(['python3','-B','scripts/check_codex_usage.py'],check=True)
    if result.returncode:
        sys.exit(result.returncode)
    path, = set(ROOT.glob('*/result.json')) - before
    return json.loads(path.read_text())


if __name__ == '__main__':
    a,b = measure(1),measure(2)
    if a['source'] != b['source'] or a['selected'] != b['selected'] or b['actual'] != 2:
        subprocess.run(['./scripts/run_android_tests.sh','--finish-release'],check=True)
        sys.exit('No comparable parallel result')
    for key in ('wall_s','execution_s'):
        print(key,round(a[key],2),round(b[key],2),'speedup',round(a[key]/b[key],3),
              'saved %',round(100*(1-b[key]/a[key]),2))
