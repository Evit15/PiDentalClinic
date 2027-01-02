"""Local Git inventory check. Report counts only. No raw matches or filenames."""
from pathlib import Path
import os
import re
import subprocess
import sys


def git(*args):
    return subprocess.check_output(['git', *args])


def paths(*args):
    return set(filter(None, git(*args, '-z').split(b'\0')))


files = paths('ls-files', '--cached', '--others', '--exclude-standard')
changed = paths('diff', '--name-only', 'HEAD') | paths('ls-files', '--others', '--exclude-standard')
private = re.compile(rb'-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|'
                     rb'\b(?:ghp_|github_pat_)[a-zA-Z0-9_]{30,}|'
                     rb'\bAKIA[A-Z0-9]{16}\b|'
                     rb'postgres(?:ql)?://[^\s:/]+:[^\s@]+@[^\s/]+\.neon\.tech|'
                     rb'(?:STAFF_TOTP_KEY|LINK_HMAC_KEY)\s*=\s*[0-9a-fA-F]{64}')
forbidden = re.compile(r'(?i)(?:\.(?:pem|p12|key|jks|keystore|dmg|zip|dump|log|jsonl)|'
                       r'(?:^|/)(?:runtime\.keys|\.env(?:\..*)?|google-services\.json))$')
issues = 0
for raw in files:
    file = Path(os.fsdecode(raw))
    if not file.is_file() or file.is_symlink():
        issues += 1
        continue
    if forbidden.search(str(file)) and not file.name.endswith('.example'):
        issues += 1
    if raw in changed and file.stat().st_uid != os.getuid():
        issues += 1
    issues += int(bool(private.search(file.read_bytes())))
issues += int(bool(private.search(git('diff', '--cached', '--no-ext-diff'))))
print('Git candidate files', len(files), 'changed', len(changed), 'flags', issues)
sys.exit(int(bool(issues)))
