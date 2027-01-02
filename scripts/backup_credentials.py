"""macOS credential custody. Standard ZIP at the explicitly approved iCloud path."""
import argparse
import hashlib
import io
import os
from pathlib import Path
import re
import stat
import subprocess
import tempfile
from zipfile import ZipFile, ZIP_DEFLATED

from check_signing_fixture import check as sign, PIN

ROOT = Path(__file__).resolve().parents[1]
HOME = Path.home()
CLOUD = HOME / 'Library/Mobile Documents/com~apple~CloudDocs/PiDentalClinic'
PROD = HOME / '.config/pidental/production'
FILES = {
    '05': HOME / '.android/debug.keystore',
    '06': PROD / 'android-upload/pidental-upload.p12',
    '08': PROD / 'android-upload/upload.der',
    '09a': ROOT / 'android/app/google-services.json',
    '09b': ROOT / 'android/app/src/dev/google-services.json',
    '10': ROOT / 'android/app/src/prod/google-services.json',
    '11d': ROOT / 'admin-web/.env.development.local',
    '11p': ROOT / 'admin-web/.env.production.local',
    '13': ROOT / 'backend/.env',
    '15': ROOT / 'backend/.env.link',
    '17': PROD / 'runtime.keys',
    '20': ROOT / 'config/development.json',
}
KEYCHAIN = {
    '07': ('PiDental PROD Android Upload', 'pidental-upload'),
    '18r': ('PiDental PROD Neon', 'pidental_runtime'),
    '18i': ('PiDental PROD Neon', 'pidental_inspect'),
    '18m': ('PiDental PROD Neon', 'pidental_migrate'),
}
LIMIT = 8 * 1024 * 1024


def require(value):
    if not value:
        raise ValueError('Custody check failed')


def read(path, limit=LIMIT):
    require(path.resolve(strict=True) == path)
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as stream:
        meta = os.fstat(stream.fileno())
        require(stat.S_ISREG(meta.st_mode) and meta.st_uid == os.getuid()
                and meta.st_nlink == 1 and 0 < meta.st_size <= limit)
        data = stream.read(limit + 1)
        require(len(data) == meta.st_size)
        return data


def collect():
    paths = dict(FILES)
    candidates = list((ROOT / 'backend/secrets').glob('*.json'))
    require(len(candidates) == 1)
    paths['14'] = candidates[0]
    # Fail closed on tracked or newly redirected inputs.
    for path in paths.values():
        if ROOT in path.parents:
            subprocess.run(['/usr/bin/git', 'check-ignore', '-q', '--', path],
                           cwd=ROOT, check=True, capture_output=True, timeout=10)
    data = {key: read(path) for key, path in paths.items()}
    pointer = re.findall(rb'^GOOGLE_APPLICATION_CREDENTIALS=(.+)$', data['13'], re.M)
    require(len(pointer) == 1 and ROOT / 'backend' / pointer[0].strip().strip(b"'\x22").decode()
            == paths['14'])
    require(hashlib.sha256(data['08']).hexdigest() == PIN)
    for key, (service, account) in KEYCHAIN.items():
        result = subprocess.run(['/usr/bin/security', 'find-generic-password', '-s',
                                 service, '-a', account, '-w'],
                                capture_output=True, timeout=90, check=True)
        require(result.stdout.endswith(b'\n') and len(result.stdout) > 1)
        data[key] = result.stdout[:-1]
    require(len({data[key] for key in KEYCHAIN}) == len(KEYCHAIN))
    keys = re.findall(rb'^(STAFF_TOTP_KEY|LINK_HMAC_KEY)=([0-9a-fA-F]{64})$', data['17'], re.M)
    require(len(dict(keys)) == 2 and len({v.lower() for _, v in keys}) == 2)
    return data


def encode(data):
    buf = io.BytesIO()
    with ZipFile(buf, 'w', compression=ZIP_DEFLATED) as archive:
        for key, value in data.items():
            archive.writestr(key, value)
    return buf.getvalue()


def restore(blob, expected):
    # Never extract paths supplied by a ZIP. Restore to a separate in-memory map.
    with ZipFile(io.BytesIO(blob)) as archive:
        require(len(archive.filelist) == len(expected) and set(archive.namelist()) == set(expected))
        require(all(item.file_size == len(expected[item.filename]) and not item.flag_bits & 1
                    for item in archive.filelist))
        require(archive.testzip() is None)
        result = {key: archive.read(key) for key in expected}
        require(result == expected)
        return result


def exclusive(path, blob):
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW,
                           0o600), 'wb') as stream:
        stream.write(blob)
        stream.flush()
        os.fsync(stream.fileno())
    require(stat.S_IMODE(path.lstat().st_mode) == 0o600)


def save(folder, version, data, verify_only=False):
    require(re.fullmatch(r'v\d+\.\d+\.\d+', version))
    require(folder.resolve(strict=True) == folder and folder.is_dir()
            and folder.stat().st_uid == os.getuid() and not folder.stat().st_mode & 0o022)
    name = 'bk_credential_' + version + '.zip'
    path = folder / name
    index = 0
    def generation_path(number):
        directory = folder / ('change-%04d' % number)
        if os.path.lexists(directory):
            require(directory.resolve() == directory and directory.is_dir()
                    and directory.stat().st_uid == os.getuid() and not directory.stat().st_mode & 0o077)
        return directory / name

    if os.path.lexists(path):
        while os.path.lexists(generation_path(index + 1)):
            index += 1
            path = generation_path(index)
        require(stat.S_IMODE(path.lstat().st_mode) == 0o600)
        blob = read(path)
        with ZipFile(io.BytesIO(blob)) as archive:
            require(sum(i.file_size for i in archive.filelist) <= LIMIT
                    and archive.testzip() is None)
        try:
            restored = restore(blob, data)
        except ValueError:
            index += 1
            path = generation_path(index)
        else:
            return restored, len(blob), index, False
    require(not verify_only)
    if index:
        path.parent.mkdir(mode=0o700, exist_ok=True)
        require(path.parent.resolve() == path.parent and path.parent.stat().st_uid == os.getuid()
                and not path.parent.stat().st_mode & 0o077)
    blob = encode(data)
    require(sum(map(len, data.values())) <= LIMIT and len(blob) <= LIMIT)
    restore(blob, data)
    exclusive(path, blob)
    return restore(read(path), data), path.stat().st_size, index, True


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument('--verify-only', action='store_true')
    parser.add_argument('--sign-restored', action='store_true')
    args = parser.parse_args()
    version = (ROOT / '.release-tracking/active').read_text().strip()
    print('Checking allowlisted inputs', flush=True)
    data = collect()
    print('Checking destination and ZIP', flush=True)
    restored, size, generation, created = save(CLOUD, version, data, args.verify_only)
    print('Created' if created else 'Verified', version, 'generation', generation,
          'bytes', size, 'verified entries', len(restored), 'iCloud sync unconfirmed', flush=True)
    if args.sign_restored:
        # Only the restored PKCS12 needs a file for Gradle. No extraction of config or vault entries.
        with tempfile.TemporaryDirectory(dir='/private/tmp') as temp:
            work = Path(temp)
            store = work / 'fixture.p12'
            exclusive(store, restored['06'])
            sign(work, restored_store=store, restored_password=restored['07'].decode())


if __name__ == '__main__':
    try:
        main()
    except Exception:
        raise SystemExit('Credential operation blocked. Preserve originals and existing archives.')
