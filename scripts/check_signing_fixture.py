"""Local macOS acceptance only. Build inert, disposable signing fixtures offline."""
import os
from pathlib import Path
import re
import subprocess
import tempfile
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
ANDROID = ROOT / 'android'
SDK = Path.home() / 'Library/Android/sdk'
TOOLS = SDK / 'build-tools/36.0.0'
PACKAGE = 'vn.pidental.pi_dental_clinic.prod'
PIN = '81e2cf70e04f66b7c4863577fa2c9187dce868f30eeb01a9ab21ed097830dd26'


def run(*cmd, env=None, cwd=None):
    result = subprocess.run(cmd, cwd=cwd, env=env, capture_output=True,
                            timeout=240, text=True)
    if result.returncode:
        raise RuntimeError(f'{Path(cmd[0]).name} failed ({result.returncode})')
    return result.stdout


def check(work, *, restored_store=None, restored_password=None):
    (work / "gradle.properties").write_text("android.builtInKotlin=false\nkotlin.stdlib.default.dependency=false\n")
    source = (ANDROID / 'app/build.gradle.kts').read_text()
    plugin = re.search(r'id\("com.android.application"\) version "[\d.]+"',
                       (ANDROID / 'settings.gradle.kts').read_text()).group()
    (work / 'settings.gradle.kts').write_text(
        'pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }\n'
        'rootProject.name = "offline-signature-fixture"\n')
    flavors = source[source.index('    flavorDimensions'):source.index('\nkotlin {')]
    verify = source[source.index('val prodSigningSha256'):source.index('androidComponents.onVariants')]
    (work / 'build.gradle.kts').write_text(
        source[:source.index('plugins {')] + 'plugins { ' + plugin + ' }\nrepositories { google(); mavenCentral() }\n'
        'android {\n namespace = "vn.pidental.pi_dental_clinic"\n compileSdk = 36\n'
        ' defaultConfig { applicationId = "vn.pidental.pi_dental_clinic"\n'
        ' minSdk = 24\n targetSdk = 36\n versionCode = 1\n versionName = "0.0.0-fixture" }\n'
        ' buildTypes { getByName("release") { isMinifyEnabled = false } }\n' +
        flavors + verify + '\ntasks.matching { it.name == "preProdReleaseBuild" }'
        '.configureEach { dependsOn(verifyUploadKey) }\n')
    main = work / 'src/main'
    main.mkdir(parents=True)
    (main / 'AndroidManifest.xml').write_text(
        '<manifest xmlns:android="http://schemas.android.com/apk/res/android">'
        '<application android:enabled="false" android:hasCode="false" '
        'android:label="OFFLINE FIXTURE"/></manifest>')
    env = {k: os.environ[k] for k in ['PATH', 'HOME', 'JAVA_HOME', 'LANG', 'TMPDIR']
           if k in os.environ}
    if (restored_store is None) != (restored_password is None):
        raise RuntimeError('Incomplete restored signing pair')
    if restored_store is None:
        restored_store = Path.home() / '.config/pidental/production/android-upload/pidental-upload.p12'
        restored_password = run('/usr/bin/security', 'find-generic-password', '-s',
                                'PiDental PROD Android Upload', '-a', 'pidental-upload', '-w').rstrip('\n')
    password = restored_password
    env.update(ANDROID_HOME=str(SDK), ANDROID_KEYSTORE_PATH=str(restored_store),
        ANDROID_KEY_ALIAS='pidental-upload', ANDROID_PACKAGE_NAME=PACKAGE,
        ANDROID_KEYSTORE_PASSWORD=password, ANDROID_KEY_PASSWORD=password)
    run(ANDROID / 'gradlew', '--offline', '--no-daemon', '--no-configuration-cache',
        '--no-build-cache', '--max-workers=2', 'assembleProdRelease',
        'bundleProdRelease', cwd=work, env=env)
    outputs = work / 'build/outputs'
    apk, = outputs.rglob('*.apk')
    aab, = outputs.rglob('*.aab')
    cert = run(TOOLS / 'apksigner', 'verify', '--verbose', '--print-certs', apk)
    badging = run(TOOLS / 'aapt', 'dump', 'badging', apk)
    if (PIN not in cert.lower() or f"package: name='{PACKAGE}'" not in badging
            or "versionCode='1'" not in badging or "versionName='0.0.0-fixture'" not in badging
            or 'android.permission.INTERNET' in badging or 'application-debuggable' in badging):
        raise RuntimeError('APK identity mismatch')
    report = run('jarsigner', '-J-Duser.language=en', '-verify', '-verbose', '-certs', aab)
    bundle_cert = run('keytool', '-printcert', '-jarfile', aab)
    if ('jar verified.' not in report or 'unsigned entries' in report
            or PIN not in bundle_cert.lower().replace(':', '')):
        raise RuntimeError('AAB signature mismatch')
    with ZipFile(aab) as z:
        manifest = z.read('base/manifest/AndroidManifest.xml')
        if PACKAGE.encode() not in manifest or b'0.0.0-fixture' not in manifest:
            raise RuntimeError('AAB identity mismatch')
    for file in [apk, aab]:
        with ZipFile(file) as z:
            for entry in z.namelist():
                data = z.read(entry)
                if entry.endswith('.dex'):
                    dex = work / 'generated.dex'
                    dex.write_bytes(data)
                    classes = re.findall(r"Class descriptor\s*: '([^']+)'", run(TOOLS / 'dexdump', dex))
                    if any(not re.fullmatch(r'Lvn/pidental/pi_dental_clinic/R(\$\w+)?;', c) for c in classes):
                        raise RuntimeError('Unexpected classes in generated DEX')
                if (entry.endswith(('.p12', '.jks', '.so', '.env')) or
                        any(x in data for x in [password.encode(), b'PRIVATE KEY',
                            b'postgresql:', b'examplegcm123', b'10.0.2.2', b'API_BASE_URL'])):
                    raise RuntimeError('Unexpected fixture contents')
    print('PASS inert APK and AAB signing fixtures only. No product code or endpoint.')


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as directory:
        check(Path(directory))
