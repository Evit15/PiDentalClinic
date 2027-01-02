import io
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

import release_status as status


TABLE = """|Gate|Scope|Evidence or required check|
|---|---|---|
|X01|Setup|PASS · fixture|
|X02|Release|Pending|
"""
START = dict(time='2027-01-01T00:00:00+00:00', event='init', version='v1.2.3')
RUN = dict(START, event='start', category='regression', id='run', scope='full')


class StatusTest(unittest.TestCase):
    def show(self, rows, table=TABLE, final=None):
        with redirect_stdout(io.StringIO()) as output:
            status.summary(rows, status.ledger(table), final, [{'regression': 30}, {'regression': 60}], 1798761610)
        return output.getvalue()

    def test_progress_and_eta(self):
        text = self.show([START, RUN])
        for expected in ('25.0%', '1/4 complete', 'X02 Release', 'Stage A', 'Stage B',
                         '  - regression', '07:01', 'ICT (2 prior releases)'):
            self.assertIn(expected, text)

    def test_interruption_and_usage(self):
        text = self.show([START, RUN, dict(START, event='checkpoint', mode='SAFE_STOP',
                                          five_hour=0), dict(START, event='interrupt')])
        self.assertNotIn('  - regression', text)
        for expected in ('paused', 'SAFE_STOP', 'five_hour=0.0%', 'weekly=UNKNOWN', 'ETA: UNKNOWN'):
            self.assertIn(expected, text)

    def test_unknown_evidence(self):
        self.assertEqual(status.estimate([10], 2, 0), 'UNKNOWN')
        self.assertEqual(status.estimate([1, 2], 4, 0), 'UNKNOWN')
        self.assertFalse(status.ledger(TABLE + '|X02|Extra|PASS|'))
        self.assertFalse(status.ledger('|X01|Item|PASS|'))
        self.assertIn('Recorded blockers: X02', self.show([START], TABLE.replace('Pending', 'FAIL')))

    def test_commit_boundaries(self):
        rows = [START, dict(START, event='complete')]
        gates = TABLE.replace('Pending', 'PASS')
        self.assertIn('75.0%', self.show(rows, gates))
        self.assertIn('100.0%', self.show(rows, gates, 1798761610))

    def test_compact_display(self):
        self.assertEqual(status.duration(3661.99), '01h 01m 01s')
        self.assertEqual(status.duration(65), '01m 05s')
        self.assertEqual(status.clock(1798761600), '07:00')
        self.assertIn('[#####---------------]', self.show([START]))

    def test_parallel_plan_and_unknowns(self):
        plan = status.plan('''|Wave|Remaining work|Tracker|Planning minutes|State|
|---|---|---|---|---|
|1|Check|manual|2-4|OPEN|
|1|Review|manual|1-3|OPEN|
|2|Test|regression|10-12|AUTO|
|3|Archive|commit|2-4|DONE|
''')
        history = [{'regression': 60}, {'regression': 120}]
        def result():
            return status.forecast(plan, [], history, 0, False, False, False)
        self.assertIn('03m 00s – 06m 00s', result())
        self.assertIn('LOW', result())
        plan[0][3] = '?'
        self.assertIn('1 unestimated', result())
        self.assertIn('02m 00s – 05m 00s', result())

    def test_reopen_failed_verification(self):
        plan = [['1','Test','regression','4-8','AUTO']]
        task = dict(RUN, event='finish', status='PASS', begin=0)
        def result():
            return status.forecast(plan, [task], [], 12, False, False, False)
        self.assertEqual(result(), 'UNKNOWN')
        task['status'] = 'FAIL'
        self.assertIn('04m 00s – 08m 00s', result())

    def test_partial_append_is_read_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'fixture'
            data = b'{"event":"init"}\n{"event":'
            path.write_bytes(data)
            self.assertEqual(status.read(path), [dict(event='init')])
            self.assertEqual(path.read_bytes(), data)


if __name__ == '__main__':
    unittest.main()
