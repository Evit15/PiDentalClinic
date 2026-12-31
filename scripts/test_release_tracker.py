import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import release_tracker as tr
import release_report as report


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

    def test_clock(self):
        tr.finish(tr.start('backend'),'PASS')
        rows = self.rows()
        rows[-1]['time']='2000-01-01T00:00:00+00:00'
        self.assertIn('CLOCK ERROR',report.render(rows))


if __name__ == '__main__':
    unittest.main()
