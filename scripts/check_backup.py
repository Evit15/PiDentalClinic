"""Read-only presence and mode checks. Never assert backup completion."""
from pathlib import Path
import stat
import subprocess

FILES = {
    '02': '.release-tracking/active',
    '05': '~/.android/debug.keystore',
    '06': '~/.config/pidental/production/android-upload/pidental-upload.p12',
    '08': '~/.config/pidental/production/android-upload/upload.der',
    '09a': 'android/app/google-services.json',
    '09b': 'android/app/src/dev/google-services.json',
    '10': 'android/app/src/prod/google-services.json',
    '11d': 'admin-web/.env.development.local',
    '11p': 'admin-web/.env.production.local',
    '13': 'backend/.env',
    '15': 'backend/.env.link',
    '17': '~/.config/pidental/production/runtime.keys',
    '20': 'config/development.json',
}


def review(root, home, ignored):
    result = {}
    known = set(FILES.values())
    for key, name in FILES.items():
        path = home / name[2:] if name.startswith('~/') else root / name
        try:
            info = path.lstat()
            if not stat.S_ISREG(info.st_mode) or path.resolve() != path or not info.st_size:
                result[key] = 'INVALID'
            elif not name.startswith('~/') and name not in ignored:
                result[key] = 'NOT IGNORED'
            elif key not in ('02', '20') and info.st_mode & 0o077:
                result[key] = 'REVIEW MODE'
            else:
                result[key] = 'PRESENT'
        except (OSError, RuntimeError):
            result[key] = 'MISSING OR INACCESSIBLE'
    # Resolve only the project-local Admin reference. Never display its value.
    result['14'] = 'CHECK ADMIN REFERENCE'
    if result['13'] == 'PRESENT':
        try:
            for line in (root / 'backend/.env').read_text().splitlines():
                if line.startswith('GOOGLE_APPLICATION_CREDENTIALS='):
                    ref = Path('backend') / line.split('=', 1)[1].strip().strip(chr(34)+chr(39))
                    if ref.parent != Path('backend/secrets'):
                        break
                    path = root / ref
                    info = path.lstat()
                    if (path.resolve() == path and stat.S_ISREG(info.st_mode) and
                            info.st_size and not info.st_mode & 0o077 and str(ref) in ignored):
                        known.add(str(ref))
                        result['14'] = 'PRESENT'
                    break
        except (OSError, UnicodeError, ValueError, RuntimeError):
            pass
    for name in ignored - known:
        p = Path(name)
        if name.startswith('.release-tracking/'):
            continue
        if (p.name.startswith('.env') or p.suffix.lower() in
                ('.json', '.pem', '.p12', '.jks', '.keystore', '.keys', '.key', '.env')
                or 'secret' in p.parts or 'secrets' in p.parts):
            result['inventory review'] = 'NEW OR UNMAPPED IGNORED CONFIG'
    return result


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[1]
    try:
        names = subprocess.check_output(
            ['git', 'ls-files', '-oi', '--exclude-standard', '--directory', '-z'],
            cwd=root, stderr=subprocess.DEVNULL).decode().split('\0')
    except (OSError, subprocess.SubprocessError, UnicodeError):
        raise SystemExit('Git inventory unavailable')
    try:
        names.extend(subprocess.check_output(
            ['git','ls-files','-oi','--exclude-standard','-z','--','backend/secrets','config','android/app/src'],
            cwd=root, stderr=subprocess.DEVNULL).decode().split('\0'))
    except (OSError, subprocess.SubprocessError, UnicodeError):
        raise SystemExit('Configuration inventory unavailable')
    report = review(root, Path.home().resolve(), {n for n in names if not n.endswith('/')})
    for item, status in report.items():
        print(item, status)
    print('Manual checks required: Admin pointer, vault, provider access, journals and offline restore')
    raise SystemExit(int(any(s != 'PRESENT' for s in report.values())))
