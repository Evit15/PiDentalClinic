"""Cross-batch emulator ownership. Never infer ownership from an AVD name."""
import fcntl
import json
import os
import re
import signal
import time
from contextlib import contextmanager
from pathlib import Path

ROOT = Path('.test-logs/android')


@contextmanager
def exclusive():
    ROOT.mkdir(parents=True, exist_ok=True)
    with (ROOT/'release.lock').open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise RuntimeError('Android batch already active') from None
        yield


class Lease:
    def __init__(self, run):
        self.path = ROOT/'owned.json'
        self.run = run
        self.entries = json.loads(self.path.read_text()) if self.path.exists() else {}

    def save(self):
        temp = self.path.with_suffix('.tmp')
        temp.write_text(json.dumps(self.entries))
        temp.replace(self.path)

    def identity(self, serial, pid):
        if not re.fullmatch('emulator-[0-9]+', serial) or type(pid) is not int or pid <= 1:
            return None
        try:
            # Match the launched process group leader and emulator console socket.
            if os.getpgid(pid) != pid:
                return None
            proc = self.run('ps','-p',str(pid),'-o','lstart=,comm=',timeout=5)
            if '/qemu-system-' not in proc:
                return None
            port = serial.split('-')[1]
            owners = self.run('lsof','-nP','-t','-iTCP:'+port,'-sTCP:LISTEN',timeout=5)
            if set(owners.split()) != {str(pid)}:
                return None
            return ' '.join(proc.split()[:5])
        except (RuntimeError, OSError):
            return None

    def remember(self, serial, process, name):
        start = self.identity(serial, process.pid)
        if not start:
            raise RuntimeError('Cannot confirm emulator process identity')
        self.entries[serial] = dict(pid=process.pid, start=start, name=name)
        self.save()

    def matches(self, serial, name):
        row = self.entries.get(serial)
        return bool(row and row['name'] == name and row['start']
                    and self.identity(serial,row['pid']) == row['start'])

    def finish(self):
        for serial, row in list(self.entries.items()):
            pid = row['pid']
            if self.matches(serial,row['name']):
                os.kill(pid,signal.SIGTERM)
                for _ in range(60):
                    try:
                        os.kill(pid,0)
                    except ProcessLookupError:
                        break
                    time.sleep(.25)
                else:
                    if self.matches(serial,row['name']):
                        raise RuntimeError('Owned emulator failed to exit')
            del self.entries[serial]
            self.save()
