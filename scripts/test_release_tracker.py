import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import release_tracker as tr
import release_report as report
import owner_report as owner


class Journal(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        guard = patch.object(tr, 'STORE', Path(folder.name))
        guard.start()
        self.addCleanup(guard.stop)
        tr.initialize('v1.2.3')

    def rows(self):
        with tr.journal() as (events, _):
            return events

    def test_commands(self):
        for code in (7,0):
            self.assertEqual(tr.command('backend-tests', [sys.executable, '-c',
                f'import sys; sys.exit({code})', 'private-value'], 'targeted','retry'),code)
        rows = self.rows()
        self.assertNotIn('private-value',json.dumps(rows))
        self.assertEqual([r.get('status') for r in rows[2::2]],['FAIL','PASS'])
        self.assertEqual(rows[-2]['attempt'],2)
        self.assertEqual(tr.counts('# pass 12\n# fail 2')['fail'],2)
        self.assertEqual(tr.counts('+2 ~1 -1: Some tests failed')['tests'],4)

    def test_resume(self):
        key = tr.start('backend-tests')
        tr.record('interrupt',reason='usage')
        tr.record('resume')
        with self.assertRaises(ValueError):
            tr.finish(key,'PASS')
        with self.assertRaises(KeyboardInterrupt):
            with tr.timed('backend-tests'):
                raise KeyboardInterrupt
        rows = self.rows()
        self.assertEqual(rows[-2]['attempt'],2)
        self.assertEqual(rows[-1]['status'],'INTERRUPTED')
        self.assertIn('INCOMPLETE',report.render(rows))
        self.assertNotEqual(rows[0]['session'],rows[-1]['session'])

    def test_overlap(self):
        tasks = [dict(begin=a,end=b,duration=b-a,device=i,category='runtime')
                 for i,(a,b) in enumerate([(1,6),(4,8)])]
        self.assertIn('overlap 0h 00m 02.000s',report.concurrency(tasks))
        self.assertEqual(report.ledger([dict(begin=0,end=10,category='user')]+tasks)['user'],3)
        self.assertEqual(report.ledger(tasks)['runtime'],7)

    def test_owner_report(self):
        tr.finish(tr.start('verification',group=None),'FAIL')
        tr.record('interrupt',reason='usage')
        tr.record('resume')
        tr.finish(tr.start('verification',reason='fix'),'PASS')
        tr.finish(tr.start('commit'),'PASS')
        tr.record('complete',status='PASS',migration='none')
        rows = self.rows()
        notes = '# v1.2.3\n'+''.join(f'## {k}. Test\nEvidence\n' for k in owner.LETTERS)
        text = owner.render(rows,notes,'2026-12-31')
        owner.validate(rows,text)
        for invalid in [text.replace('## Q.', '## X.'),text.replace('|FAIL|','|PASS|'),
                        text.replace('interrupt|','missing|'),text+' /Users/example',
                        text.replace(rows[-1]['commit'],'invalid'),text.replace('attempt=1','attempt=2')]:
            with self.assertRaises(ValueError):
                owner.validate(rows,invalid)

    def test_owner_overlap(self):
        attempt = dict(category='android-tests',session='x',begin=0,end=10,
                       duration=10,devices=['a','b'],attempt=1)
        events = [dict(category='runtime',session='x',begin=a,end=b,device=d,group=d)
                  for a,b,d in [(1,6,'a'),(2,4,'a'),(4,8,'b')]]
        host = dict(category='runtime',session='x',begin=0,end=10,duration=10)
        self.assertEqual(report.concurrency(events+[host]),report.concurrency(events))
        row, = owner.android([attempt,host]+events)
        self.assertEqual((row['union'],row['overlap'],row['busy']['a']),(7,2,5))

    def test_forward_gap_keeps_result_without_crediting_unknown_intervals(self):
        from datetime import datetime, timedelta
        tr.finish(tr.start('backend'), 'FAIL')
        rows = self.rows()
        start = datetime.fromisoformat(rows[-2]['time'])
        rows[-1].update(time=(start + timedelta(seconds=20)).isoformat(), seconds=3)
        tasks, warnings = report.reconstruct(rows)
        self.assertFalse(warnings)
        self.assertEqual(tasks[-1]['status'], 'FAIL')
        self.assertEqual(tasks[-1]['duration'], 3)
        self.assertEqual(tasks[-1]['clock_gap_s'], 17)
        self.assertEqual(report.ledger(tasks)['backend'], 0)
        self.assertIn('clock_gap_s', report.render(rows))

    def test_browser_timing_and_attempts(self):
        for status in ('FAIL','PASS'):
            with tr.timed('browser-tests',group='staff-mobile-webkit',
                          engine='webkit',viewport='390x844',target=2,effective=1) as result:
                result.update(status=status,observed=1,family_s=1.25)
        tasks, warnings = report.reconstruct(self.rows())
        self.assertFalse(warnings)
        self.assertEqual([t['attempt'] for t in tasks if t['category']=='browser-tests'],[1,2])
        output = report.render(self.rows())
        for key in ('engine=webkit','viewport=390x844','target=2','effective=1',
                    'family_s=','observed=1','Web and cross-platform attempts'):
            self.assertIn(key, output)

    def test_snapshot_includes_final_finish(self):
        from datetime import datetime, timedelta
        tr.finish(tr.start('review'), 'PASS')
        rows = self.rows()
        start = datetime.fromisoformat(rows[0]['time'])
        rows[-2]['time'] = start.isoformat()
        rows[-1]['time'] = (start + timedelta(seconds=5)).isoformat()
        self.assertIn('Calendar 0h 00m 05.000s · Active 0h 00m 05.000s', report.render(rows))

    def test_clock(self):
        tr.finish(tr.start('backend'),'PASS')
        rows = self.rows()
        rows[-1]['time']='2000-01-01T00:00:00+00:00'
        self.assertIn('CLOCK ERROR',report.render(rows))


if __name__ == '__main__':
    unittest.main()
