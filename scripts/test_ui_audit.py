import json
import tempfile
import unittest
from pathlib import Path
from ui_audit.inventory import inventory
from ui_audit.report import classify, generate, identify, source_checks


class AuditTest(unittest.TestCase):
    def test_registered_routes_and_shared_layout(self):
        items = inventory()
        for key in ('a/members/:id','a/clinical','a/my-appointments','a/report-invalid',
                    '/schedule:week','/billing:confirm','p:ToothChart','w:clinical:plans',
                    'w:appointments:Ngày','w:policy','w:reports:finance'):
            self.assertIn(key,items)
        for file, counts in source_checks().items():
            for key in ('opaque overrides','raw dropdown','raw select'):
                self.assertEqual(counts.get(key,0),0,file)
            self.assertEqual(counts.get('Wrap'),counts.get('runSpacing'),file)

    def test_modal_does_not_certify_obscured_page(self):
        self.assertEqual(list(identify(dict(route='/history', panels=['History']))),
                         ['a/history'])
        row = dict(route='/appointments', panels=['view-detail', 'audit-example'])
        self.assertEqual(list(identify(row)), ['audit-example'])

    def test_image_and_controls_must_be_measured_together(self):
        rows = [dict(controls=1, issues=[]), dict(controls=0, issues=[], image='empty.png')]
        item = dict(platform='Android', kind='screen', observations=rows)
        self.assertEqual(classify(item)[0], 'NEEDS REVIEW')
        rows[0]['image'] = 'measured.png'
        self.assertEqual(classify(item)[0], 'PASS')
        rows[0]['issues'] = ['overlap']
        self.assertEqual(classify(item)[0], 'NEEDS REVIEW')

    def test_no_capture_only_or_partial_pass(self):
        with tempfile.TemporaryDirectory() as root:
            folder=Path(root)
            sub=folder/'web'/'profile'
            sub.mkdir(parents=True)
            (sub/'only.png').touch()
            row=dict(section='patients',panel='list',role='ADMIN',controls=3,
                     viewport='390x844',engine='webkit',issues=[],states=[])
            (sub/'1.json').write_text(json.dumps(row))
            data=generate(folder)
            items={s['id']:s for s in data['screens']}
            self.assertEqual(items['w:patients:list']['status'],'NEEDS REVIEW')
            self.assertEqual(data['stats']['visited'],1)
            self.assertEqual(data['stats']['verified'],0)
            row['issues']=['horizontal-overflow']
            (sub/'1.json').write_text(json.dumps(row))
            self.assertEqual(generate(folder)['stats']['statuses']['FAIL'],1)


if __name__=='__main__':
    unittest.main()
