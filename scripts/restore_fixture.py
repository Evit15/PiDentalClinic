"""macOS synthetic encrypted-volume drill. No caller data or input paths."""
import hashlib
import json
from pathlib import Path
import secrets
import subprocess
import tempfile


def run(*args, cwd=None, password=None):
    result = subprocess.run(args, cwd=cwd, input=password, stdout=subprocess.PIPE,
                            stderr=subprocess.DEVNULL, timeout=90)
    if result.returncode:
        raise RuntimeError(f'{args[0]} {args[1]} failed ({result.returncode})')
    return result.stdout.strip()


def drill(root):
    # Keep both ephemeral custody factors out of argv, files and logs.
    encrypted = []
    for name in ['backup', 'restore']:
        mount = root / name
        mount.mkdir(mode=0o700)
        image = root / (name + '.dmg')
        password = secrets.token_urlsafe(36).encode()
        run('hdiutil', 'create', '-size', '128m', '-fs', 'APFS',
            '-volname', 'pi-fixture', '-encryption', 'AES-256',
            '-stdinpass', image, password=password)
        encrypted.append((image, mount, password))
    mounted = []

    def attach(entry, readonly=False):
        image, mount, password = entry
        run('hdiutil', 'attach', '-nobrowse', '-mountpoint', mount,
            '-stdinpass', *(['-readonly'] if readonly else []), image, password=password)
        mounted.append(mount)

    def detach():
        run('hdiutil', 'detach', mounted[-1])
        mounted.pop()

    try:
        attach(encrypted[0])
        vault = mounted[-1]
        repo = root / 'synthetic'
        run('git', 'init', '-b', 'main', repo)
        (repo / 'sample').write_text('synthetic only')
        run('git', 'add', 'sample', cwd=repo)
        run('git', '-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid',
            '-c', 'commit.gpgsign=false', 'commit', '-m', 'fixture', cwd=repo)
        head = run('git', 'rev-parse', 'HEAD', cwd=repo)
        run('git', 'bundle', 'create', vault / 'refs.bundle', '--all', cwd=repo)
        (vault / 'keys').write_bytes(secrets.token_bytes(64))
        digests = {name: hashlib.sha256((vault / name).read_bytes()).hexdigest()
                   for name in ['refs.bundle', 'keys']}
        (vault / 'manifest.json').write_text(json.dumps(digests))
        detach()
        attach(encrypted[0], True)
        attach(encrypted[1])
        dest = mounted[-1]
        if json.loads((vault / 'manifest.json').read_text()) != digests:
            raise RuntimeError('Manifest mismatch')
        for name, digest in digests.items():
            with (dest / name).open('xb') as target:
                target.write((vault / name).read_bytes())
            if hashlib.sha256((dest / name).read_bytes()).hexdigest() != digest:
                raise RuntimeError('Restore mismatch')
        run('git', 'clone', dest / 'refs.bundle', dest / 'repo')
        run('git', 'fsck', '--full', cwd=dest / 'repo')
        if run('git', 'rev-parse', 'HEAD', cwd=dest / 'repo') != head:
            raise RuntimeError('Revision mismatch')
    finally:
        while mounted:
            detach()


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as directory:
        drill(Path(directory))
    print('PASS synthetic encrypted APFS backup, separate restore, Git and byte continuity')
