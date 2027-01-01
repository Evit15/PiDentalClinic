"""Only used in the disposable test package. No recipient is selected."""
from pathlib import Path


def instrument(module):
    root = module/'src/main'
    kotlin = root/'kotlin/vn/pidental/pi_dental_clinic'
    bridge = kotlin/'ReportBridge.kt'
    start = 'activity.startActivity(Intent.createChooser'
    code = bridge.read_text()
    assert code.count(start) == 1
    bridge.write_text(code.replace(start, 'inspectReport(activity, intent, text, png)\n                                    '+start))
    (kotlin/'InspectReport.kt').write_text(Path(__file__).with_name('InspectReport.kt').read_text())
    manifest = root/'AndroidManifest.xml'
    manifest.write_text(manifest.read_text().replace('</application>', """
        <activity android:name=".ReportSink" android:exported="true">
          <intent-filter>
            <action android:name="android.intent.action.SEND"/>
            <category android:name="android.intent.category.DEFAULT"/>
            <data android:mimeType="text/plain"/>
            <data android:mimeType="image/png"/>
          </intent-filter>
        </activity></application>"""))


class ReportDriver:
    def __init__(self, adb, package, clinics):
        self.adb, self.package = adb, package
        self.done = set()
        primary, other = clinics
        self.link = f'pidental-dev://reports/open?version=1&clinic={primary}&type=finance&from=2026-01-01&to=2026-01-02'
        base = self.link
        invalid = [base.replace('finance','unknown'),base.replace('01-01','02-30'),
                   base.replace(primary,'bad'),base.replace('version=1','version=2'),
                   base+'&route=admin',base+'&type=finance']
        self.events = {
            'PI_WARM':base.replace('finance','operations').replace('01-01','01-03').replace('01-02','01-04'),
            **{f'PI_INVALID_{i}':value for i,value in enumerate(invalid)},
            'PI_CROSS':base.replace(primary,other),'PI_RESTRICT':base,
            'PI_SELF':base.replace('finance','personal'),'PI_PEER':base.replace('finance','doctors'),
            'PI_REVOKED':base,
        }

    def launch(self, link):
        import shlex
        self.adb('shell','am','start','-W','-a','android.intent.action.VIEW',
                 '-d',shlex.quote(link),'-p',self.package)

    def poll(self, lines):
        for event in ['PI_NATIVE_TEXT','PI_NATIVE_PNG']:
            if event in lines and event not in self.done:
                focus = self.adb('shell','dumpsys','window')
                if any('mCurrentFocus' in row and 'ChooserActivity' in row for row in focus.splitlines()):
                    self.adb('shell','input','keyevent','BACK')
                    self.done.add(event)
                    print('PASS',event,'chooser and cancellation')
                return
        for event, link in self.events.items():
            if event in lines and event not in self.done:
                self.done.add(event)
                print('Android intent',event)
                self.launch(link)
                return
