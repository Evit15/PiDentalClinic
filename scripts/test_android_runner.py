import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import android_lifecycle as lifecycle
import android_devices as dev
import android_runner as runner
import test_all as api
from unittest.mock import patch as tracker_patch

def setUpModule():
    import contextlib
    guard = tracker_patch("release_tracker.journal", lambda: contextlib.nullcontext(([], None)))
    guard.start()
    unittest.addModuleCleanup(guard.stop)



def inventory(n, running=0):
    names = [f'PiDental_API35_{i+1}' for i in range(n)]
    return dict(avds=names, compatible=names, images=dev.IMAGES[:1],
                resources={}, acceleration=True, unavailable=0,
                running={f'emulator-{5554+2*i}':dict(api='35',abi=dev.ABI,name=names[i])
                         for i in range(running)})


class Devices(unittest.TestCase):
    def test_avds(self):
        for n in range(3):
            for live in range(n+1):
                with self.subTest(n=n,live=live):
                    active, stopped = dev.candidates(inventory(n,live))
                    self.assertEqual((len(active),len(stopped)),(live,n-live))

    def test_incompatible(self):
        info = inventory(1,1)
        info['running']['emulator-5554']['api'] = '30'
        self.assertEqual(dev.candidates(info),([],[]))

    @patch('android_devices.sp.run')
    def test_create(self, command):
        info = inventory(1)
        self.assertEqual(dev.create(Mock(),info),'PiDental_API35_2')
        self.assertNotIn('--force',command.call_args.args[0])
        self.assertIn(dev.IMAGES[0].replace('/',';'),command.call_args.args[0])

    def test_offline_and_physical(self):
        self.assertEqual(dev.serials('emulator-1 offline\nUSB device\nemulator-4 device\n'
                                     'emulator-6 unauthorized'),['emulator-4'])

    def test_target(self):
        run = Mock()
        dev.adb_for(run,'emulator-4')('shell','id')
        run.assert_called_once_with('adb','-s','emulator-4','shell','id',timeout=45)

    def test_timeout(self):
        with self.assertRaises(RuntimeError):
            dev.ready(Mock(),'avd',0)

    def test_pressure(self):
        base = dict(cpu=30,disk_gib=50,pressure=1,free_pct=40,swap_mb=700,swapouts=500)
        self.assertIsNone(dev.pressure(base,base))
        for key,v in dict(cpu=99,disk_gib=1,pressure=4,free_pct=8,swap_mb=2000,swapouts=50000).items():
            self.assertTrue(dev.pressure(dict(base,**{key:v}),base))

    @patch('android_runner.time.sleep')
    def test_settle(self, sleep):
        base = dict(cpu=30,disk_gib=50,pressure=2,free_pct=40,swap_mb=700,swapouts=500)
        report = dict(inventory=dict(resources=base),samples=[])
        with patch.object(dev,'sample',return_value=dict(base,swap_mb=1500)):
            self.assertIsNone(runner.dispatch_pressure(Mock(),report))
        self.assertEqual(sleep.call_count,2)
        with patch.object(dev,'sample',return_value=dict(base,pressure=4)):
            self.assertTrue(runner.dispatch_pressure(Mock(),report))
        with patch.object(dev,'sample',side_effect=[dict(base,swapouts=50000+i*6000) for i in range(7)]):
            self.assertTrue(runner.dispatch_pressure(Mock(),report))

    def test_boot_failure_fallback(self):
        report = dict(fallback=[],created=[],started={},startup_s=0,provision_s=0,failures=[])
        pool = dev.Pool(Mock(),dev.DEFAULTS,report)
        with patch.object(dev,'inventory',return_value=inventory(2,2)), patch.object(dev,'sample'), \
             patch.object(dev,'pressure',return_value=None), \
             patch.object(dev,'ready',side_effect=[None,RuntimeError('boot timeout')]):
            self.assertEqual(pool.acquire(2),['emulator-5554'])
            self.assertEqual(report['failures'],['boot timeout'])
            self.assertTrue(report['fallback'])

    def test_pool(self):
        for live, installed, pressure, expected in [(0,0,None,2),(1,2,None,2),(2,2,None,2),(1,1,'RAM',1)]:
            report = dict(fallback=[],created=[],started={},startup_s=0,provision_s=0,failures=[])
            pool = dev.Pool(Mock(),dev.DEFAULTS,report)
            with patch.object(dev,'inventory',return_value=inventory(installed,live)), \
                 patch.object(dev,'ready'), patch.object(dev,'sample',return_value={}), \
                 patch.object(dev,'pressure',return_value=pressure),patch.object(dev,'stop') as stop, \
                 patch.object(dev,'port_pair',side_effect=[5558,5560]), \
                 patch.object(dev.sp,'Popen'), patch.object(dev.sp,'run'):
                self.assertEqual(len(pool.acquire(2)),expected)
                pool.close()
                self.assertEqual(stop.call_count,expected-live)
                self.assertEqual(len(report['created']),max(0,expected-installed))

    @patch('test_all.os.killpg')
    def test_service_cleanup(self, kill):
        service = Mock(pid=123)
        service.poll.return_value = None
        with patch.object(api,'services',[service]),patch.object(api,'work',Path('/unused'),create=True):
            api.cleanup()
        kill.assert_called_once_with(123,api.signal.SIGTERM)


class Lifecycle(unittest.TestCase):
    def test_guard(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(lifecycle,'ROOT',Path(tmp)):
            with lifecycle.exclusive(), self.assertRaises(RuntimeError), lifecycle.exclusive():
                pass

    def test_ownership(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(lifecycle,'ROOT',Path(tmp)), \
             patch.object(lifecycle.Lease,'identity',return_value='boot1') as identity, \
             patch.object(lifecycle.os,'kill',side_effect=[None,ProcessLookupError]) as kill:
            lease = lifecycle.Lease(Mock())
            lease.remember('emulator-5556',Mock(pid=123),'managed')
            other = lifecycle.Lease(Mock())
            self.assertFalse(other.matches('emulator-5554','user'))
            self.assertTrue(other.matches('emulator-5556','managed'))
            other.finish()
            self.assertEqual(kill.call_args_list[0].args,(123,api.signal.SIGTERM))
            kill.reset_mock()
            lease.remember('emulator-5556',Mock(pid=123),'managed')
            identity.return_value = 'boot2'
            lease.finish()
            kill.assert_not_called()

    def test_reuse(self):
        self.assertTrue(dev.DEFAULTS['KEEP_EMULATORS'])
        child = Mock()
        pool = dev.Pool(Mock(),dev.DEFAULTS,{})
        pool.owned['emulator-5556'] = child
        with patch.object(dev,'stop') as stop:
            pool.close(True)
            stop.assert_not_called()
            pool.close()
            stop.assert_called_once_with(child)

    def test_light_health(self):
        adb = Mock(side_effect=['1','package:android','HTTP/1.1 200 OK','HTTP/1.1 200 OK','HTTP/1.1 200 OK'])
        dev.ready(adb,'managed',5,cached=True)
        self.assertEqual(adb.call_count,5)

    def test_terminal_cleanup(self):
        for debug,error,expected in [(True,KeyboardInterrupt,1),(False,RuntimeError,1),(True,RuntimeError,0)]:
            args = Mock(debug_batch=debug,inventory=False,dry_run=False,finish_release=False)
            with patch.object(runner,'options',return_value=args),patch.object(api,'batch',side_effect=error), \
                 patch.object(lifecycle,'Lease') as lease,patch.object(lifecycle,'exclusive'):
                with self.assertRaises(error):
                    api.main()
                self.assertEqual(lease.return_value.finish.call_count,expected)


class BookingCoverage(unittest.TestCase):
    def test_auth_relaunch(self):
        markers = runner.MANIFEST['auth_emulator'][2]
        logs = iter(markers)

        def shell(cmd, *args):
            if cmd == 'logcat':
                return next(logs) + ' All tests passed!'
            return 'Success' if args[:2] == ('pm', 'clear') else '123'

        adb = Mock(side_effect=shell)
        with patch.object(api, 'wait', lambda label, poll, timeout: self.assertTrue(poll())):
            api.scenario(adb, 'auth_emulator', markers, None)
        resets = [call.args for call in adb.call_args_list if call.args[1:3] == ('pm', 'clear')]
        self.assertEqual(resets, [('shell', 'pm', 'clear', api.PACKAGE)])
        with self.assertRaisesRegex(RuntimeError, 'session reset failed'):
            api.scenario(Mock(return_value='Failed'), 'auth_emulator', markers, None)

    def test_required_markers(self):
        groups = {
            'booking': ['PI_HISTORY_OK', 'PI_BILLING_OK', 'PI_PAYMENTS_OK'],
            'no_grant': ['PI_REPORTS_OK'],
        }

        def poll(label, predicate, timeout):
            self.assertTrue(predicate())

        with patch.object(api, 'wait', poll), patch.object(api, 'booking_setup') as setup, \
                patch.object(api, 'booking_checks') as checks:
            for key, required in groups.items():
                markers = runner.MANIFEST[key][2]
                for missing in [None, *required]:
                    with self.subTest(group=key, missing=missing):
                        lines = ' '.join(m for m in required + markers if m != missing)
                        adb = Mock(side_effect=lambda cmd, *args:
                                   lines + ' All tests passed!' if cmd == 'logcat'
                                   else 'Success' if args[:2] == ('pm', 'clear') else '123')
                        if missing:
                            with self.assertRaisesRegex(RuntimeError, 'Missing Android'):
                                api.scenario(adb, key, markers, None)
                        else:
                            api.scenario(adb, key, markers, None)
            self.assertEqual(setup.call_count, 1 + len(groups['booking']))
            checks.assert_called_once_with()


class Planning(unittest.TestCase):
    def test_coverage(self):
        runner.validate()
        for count in (1,2):
            waves = runner.plan(runner.MANIFEST,count)
            self.assertCountEqual([k for wave in waves for lane in wave for k in lane],runner.MANIFEST)
            self.assertEqual(len(waves[0]),count)
            mobile = next(l for l in waves[0] if 'auth_emulator' in l)
            shared = ['auth_emulator','patient','access','services','schedule','no_grant','sharing']
            self.assertEqual([k for k in mobile if k in shared], shared)
            self.assertIn('notifications', runner.MANIFEST)
            self.assertTrue(runner.WRITES['notifications'].isdisjoint(
                set().union(*(runner.WRITES[k] for k in runner.MANIFEST if k != 'notifications'))))
            self.assertEqual(len(runner.plan(['auth_emulator','notifications'],count)[0]),count)
            if count == 2:
                self.assertNotIn('booking',mobile)
        self.assertEqual(runner.plan(['services','schedule'],2,{'schedule':100}),[[['schedule'],['services']]])
        self.assertEqual(runner.plan(['patient','access'],2),[[['patient','access']]])
        self.assertEqual(runner.plan(['services','schedule','backend'],2,{'schedule':100}),
                         [[['schedule'],['services','backend']]])
        with patch.dict(runner.MANIFEST,{'new':()}):
            self.assertEqual(runner.plan(['new','booking'],2),[[['booking','new']]])

    def test_history(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(runner,'ROOT',Path(tmp)):
            folder = Path(tmp)/'batch'
            folder.mkdir()
            row = dict(status='passed',apk='a'*64,serial='emulator-1',finished='now',seconds=81)
            data = dict(status='passed',cleanup='passed',actual=2,failures=[],
                        tests={'services':row,'booking':dict(row,seconds=-3)})
            for status,expected in [('passed',{'services':81}),('failed',{})]:
                (folder/'result.json').write_text(json.dumps(dict(data,status=status)))
                self.assertEqual(runner.history(),expected)

    def test_missing(self):
        with patch.dict(runner.MANIFEST,{'unknown':()}), self.assertRaises(RuntimeError):
            runner.validate()

    def test_resume(self):
        row = dict(status='passed',owner='services',apk='a'*64,serial='emulator-1',finished='now')
        d = dict(source='a',status='interrupted',cleanup='passed',selected=['services','schedule'],
                 tests={'services':row})
        self.assertFalse(runner.complete(d))
        self.assertEqual(runner.resume(d,'a',d['selected']),d['tests'])
        with self.assertRaises(RuntimeError):
            runner.resume(d,'b',d['selected'])
        d['tests']['schedule'] = dict(row,status='failed')
        with self.assertRaises(RuntimeError):
            runner.resume(d,'a',d['selected'])
        self.assertFalse(runner.complete(d))
        d['tests']['schedule'] = dict(row,apk='')
        self.assertFalse(runner.complete(d))
        d['tests']['schedule'] = row
        with self.assertRaises(RuntimeError):
            runner.resume(d,'a',d['selected'])
        d['tests']['schedule'] = dict(row,owner='schedule')
        self.assertFalse(runner.complete(d))
        d['tests']['schedule'] = dict(row,owner='schedule',apk='c'*64)
        self.assertTrue(runner.complete(d))

    def test_cli_failure(self):
        import subprocess
        result = subprocess.run(['./scripts/run_android_tests.sh','--release','--groups','services'],
                                capture_output=True,timeout=10)
        self.assertNotEqual(result.returncode,0)

    def test_interrupted(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(runner,'ROOT',Path(tmp)):
            args = Mock(groups=['services','schedule'],resume=None)
            evidence = runner.Evidence(args,'abc',dev.DEFAULTS)
            evidence.data.update(status='interrupted',cleanup='passed')
            row = dict(status='passed',owner='services',apk='b'*64,serial='emulator-1',finished='now')
            evidence.record('services',row)
            args.resume = evidence.data['id']
            with self.assertRaises(FileNotFoundError):
                runner.Evidence(args,'abc',dev.DEFAULTS)
            (evidence.path/'services.json').write_text(json.dumps(row))
            recovered = runner.Evidence(args,'abc',dev.DEFAULTS)
            self.assertEqual(recovered.data['unexecuted'],['schedule'])
            self.assertFalse(runner.complete(recovered.data))

    def test_workers(self):
        for fail in (True,False):
            with tempfile.TemporaryDirectory() as tmp, patch.object(runner,'ROOT',Path(tmp)), \
                 patch.object(dev,'Pool') as pool, patch.object(dev,'sample',return_value={}), \
                 patch.object(dev,'pressure',return_value=None),patch.dict('os.environ',TARGET_EMULATORS='2'):
                args = Mock(release=False,groups=["services","schedule"],resume=None,timeout=None)
                evidence = runner.Evidence(args,'source',dev.config())
                evidence.data['inventory'] = dict(resources={})
                pool.return_value.acquire.return_value = ['emulator-1','emulator-2']
                fake = Mock(check=api.check)
                from contextlib import nullcontext
                fake.installed.side_effect = lambda s:nullcontext(Mock(return_value='Success'))
                def build(app,k):
                    path = Path(tmp)/(k+'.apk')
                    path.write_text(k)
                    return path
                fake.build.side_effect = build
                if fail:
                    fake.scenario.side_effect = RuntimeError('Android runtime error secret')
                    with self.assertRaises(RuntimeError):
                        runner.execute(fake,evidence,args)
                else:
                    runner.execute(fake,evidence,args)
                data = (evidence.path/'result.json').read_text()
                self.assertNotIn('secret',data)
                self.assertEqual(runner.complete(json.loads(data)),not fail)
                self.assertEqual(len(set(r['serial'] for r in evidence.data['tests'].values())),2)
                for key in args.groups:
                    self.assertTrue((evidence.path/(key+'.json')).exists())
                pool.return_value.close.assert_called_once()


if __name__ == '__main__':
    unittest.main()
