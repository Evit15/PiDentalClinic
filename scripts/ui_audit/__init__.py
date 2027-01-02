"""Observe only the runner's isolated synthetic application, never a DEV install."""
import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import uuid

ROOT = Path(__file__).resolve().parents[2]
def output():
    batch = os.environ['PI_UI_BATCH']
    if not re.fullmatch('[a-z0-9-]{1,64}', batch):
        raise ValueError('Invalid audit batch')
    return ROOT / '.test-logs/ui-audit' / batch



def instrument(app):
    if app.resolve().is_relative_to(ROOT) or app.name != 'mobile':
        raise ValueError('A disposable Android workspace is required')
    source = app / 'lib/app/clinic_app.dart'
    text = source.read_text()
    assert text.count('builder: (context, child) => DecoratedBox(') == 1
    text = text.replace('=> DecoratedBox(', '=> auditRoot(DecoratedBox(')
    close = 'child: child,\n      ),'
    assert text.count(close) == 1
    text = text.replace(close, """child: child,
      ), () => ref.read(_routerProvider).routerDelegate.currentConfiguration.last.route.path,
      () => ref.read(accessProvider).value?.role?.name ?? 'unassigned'),""")
    source.write_text("import 'probe.dart';\n" + text)
    shutil.copy(Path(__file__).with_name('probe.dart'), source.parent / 'probe.dart')
    for file in (app / 'lib/features').rglob('*.dart'):
        text = file.read_text()
        def identify(match):
            key = dialog_id(file, text, match.start())
            return f"{match[1]}(key: ValueKey('{key}'),"
        pattern = r'(AlertDialog|SimpleDialog|showDatePicker|showTimePicker|showDateRangePicker)\((?!\s*key:)'
        def mark(match):
            if not match[1].startswith('show'):
                return identify(match)
            key = dialog_id(file, text, match.start())
            return match[0] + f"routeSettings: const RouteSettings(name: '{key}'),"
        marked = re.sub(pattern, mark, text)
        if marked != text:
            file.write_text(marked)


def dialog_id(file, text, offset):
    return 'audit-' + '-'.join(file.parts[file.parts.index('features')+1:]).split('.')[0] + '-' + str(text.count('\n',0,offset)+1)


def collect(serial, package, group):
    if package != 'vn.pidental.pi_dental_clinic.automated':
        raise ValueError('Unexpected Android target')
    cmd = ['adb','-s',serial,'exec-out','run-as',package,'sh','-c',
           "cd code_cache && tar -cf - ui-audit-*.json ui-audit-*.png"]
    result = subprocess.run(cmd, capture_output=True, timeout=25)
    dest = output() / 'android' / (group + '-' + uuid.uuid4().hex)
    dest.mkdir(parents=True)
    try:
        with tarfile.open(fileobj=io.BytesIO(result.stdout), mode='r:') as archive:
            for entry in archive:
                if not (entry.isfile() and re.fullmatch(r'ui-audit-\d+\.(png|json)', entry.name)
                        and entry.size < 4000000):
                    raise ValueError('Unexpected evidence file')
                blob = archive.extractfile(entry).read()
                if entry.name.endswith('.json'):
                    json.loads(blob)
                elif not blob.startswith(b'\x89PNG'):
                    raise ValueError('Invalid image')
                (dest / entry.name).write_bytes(blob)
    except tarfile.ReadError:
        print('UI audit unavailable for',group)
    print('UI audit frames',group,len(list(dest.glob('*.json'))))
