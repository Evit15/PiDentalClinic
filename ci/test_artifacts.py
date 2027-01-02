"""Offline synthetic Azure artifact checks, no credentials or deploy commands."""
import os
from pathlib import Path
import subprocess
import tempfile


def run(script, success=True, **values):
    result = subprocess.run(['bash', 'ci/' + script + '.sh'], env={**env, **values},
                            timeout=15)
    if (result.returncode == 0) != success:
        raise RuntimeError('Unexpected ' + script + ' gate result')


with tempfile.TemporaryDirectory() as root:
    rev = subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
    env = dict(PATH=os.environ['PATH'], PIPELINE_WORKSPACE=root,
               BUILD_SOURCEVERSION=rev, BUILD_SOURCEBRANCH='refs/heads/main',
               API_RUN='11', ANDROID_RUN='12', WEB_RUN='13')
    for folder, build, files in [
        ('build/api', '11', ['api.tar']),
        ('signed/android', '12', ['app-prod-release.apk', 'app-prod-release.aab']),
        ('site/web', '13', ['dist/index.html']),
    ]:
        base = Path(root, folder)
        for name in files:
            path = base / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text('synthetic')
        run('metadata', BUILD_ARTIFACTSTAGINGDIRECTORY=str(base), BUILD_BUILDID=build)
    run('verify')
    run('verify', False, ANDROID_RUN='14')
    run('verify', False, BUILD_SOURCEBRANCH='refs/heads/feature')
    run('verify', False, BUILD_SOURCEVERSION='0'*40)
    extra = Path(root, 'site/web/unlisted')
    extra.write_text('extra')
    run('verify', False)
    extra.unlink()
    path.write_text('modified')
    run('verify', False)
    # No API origin is approved and no signing command may run.
    run('sign', False, API_BASE_URL='')
    print('PASS fixture and six negative gates')
