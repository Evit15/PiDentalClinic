"""Exercise Gradle configuration only. No APK, distribution signing or real client files."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def check_flavors():
    if os.getenv('APP_ENV') not in (None, 'test'):
        raise RuntimeError('Isolated flavor checks only')
    with tempfile.TemporaryDirectory() as directory:
        work = Path(directory)
        android = work / 'android'
        shutil.copytree(ROOT / 'android', android, ignore=shutil.ignore_patterns(
            '.gradle', '.kotlin', 'build', '*.keystore', '*.jks', '*.p12',
            'key.properties', 'google-services.json', 'GeneratedPluginRegistrant.java'))
        for name in ['pubspec.yaml', 'pubspec.lock', '.flutter-plugins-dependencies']:
            shutil.copy(ROOT / name, work)
        app = android / 'app'
        with (app / 'build.gradle.kts').open('a') as file:
            file.write("""
androidComponents.onVariants { v ->
    if (v.buildType == "release") {
        val packageId = v.applicationId
        val label = v.manifestPlaceholders
        tasks.register("inspect" + v.name.replaceFirstChar { it.uppercase() }) {
            doLast { println(listOf(packageId.get(), label.get()["appLabel"],
                label.get()["reportScheme"]).joinToString("|")) }
        }
    }
}
""")
        env = {k: v for k, v in os.environ.items() if not k.startswith(
            ('ANDROID_KEY','ANDROID_PACKAGE_NAME','PIDENTAL_', 'GOOGLE_', 'FIREBASE_', 'DATABASE_', 'STAFF_', 'LINK_'))}

        def run(*tasks, rejection=None):
            result = subprocess.run(['./gradlew', '-q', '--offline', *tasks],
                                    cwd=android, env=env, capture_output=True,
                                    text=True, timeout=180)
            if rejection:
                if not result.returncode or rejection not in result.stderr:
                    raise RuntimeError('Expected rejection missing for ' + tasks[0])
            elif result.returncode:
                raise RuntimeError('Gradle metadata unavailable. Build DEV first.')
            return result.stdout.splitlines()

        lines = run(':app:inspectDevRelease', ':app:inspectProdRelease')
        for expected in ['vn.pidental.pi_dental_clinic|PiDental DEV|pidental-dev',
                         'vn.pidental.pi_dental_clinic.prod|PiDental|pidental']:
            if expected not in lines:
                raise RuntimeError('Unexpected product identity')
        run(':app:processProdReleaseGoogleServices',
            rejection='Expected flavor-specific Firebase configuration')
        prod = app / 'src/prod/google-services.json'
        prod.parent.mkdir(exist_ok=True)
        prod.write_text(json.dumps({'project_info': {'project_id': 'examplegcm123'}}))
        run(':app:processProdReleaseGoogleServices', rejection='Check failed')
        prod.write_text(json.dumps({'project_info': {'project_id': 'first-scarab-454506-e4'}}))
        run(':app:processProdReleaseGoogleServices', rejection='Firebase project number mismatch')
        config = app / 'src/dev/google-services.json'
        config.parent.mkdir(exist_ok=True)
        config.write_text(json.dumps({'project_info': {'project_id': 'demo-pidental-test'}}))
        run(':app:processDevDebugGoogleServices', rejection='Check failed')
        print('PASS distinct identities, missing PROD and wrong DEV project rejected')


if __name__ == '__main__':
    check_flavors()
