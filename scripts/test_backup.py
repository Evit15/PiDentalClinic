import tempfile
import unittest
from pathlib import Path
from check_backup import review


class BackupTest(unittest.TestCase):
    def test_sanitized(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder).resolve()
            path = root / 'backend/.env'
            path.parent.mkdir()
            path.write_text('synthetic-private')
            path.chmod(0o600)
            ignored = {'backend/.env', 'synthetic-private.key'}
            report = review(root, root, ignored)
            self.assertEqual(report['13'], 'PRESENT')
            self.assertIn('inventory review', report)
            self.assertNotIn('synthetic-private', str(report))
            self.assertIn('MISSING', report['06'])
            self.assertEqual(review(root, root, set())['13'], 'NOT IGNORED')
            path.chmod(0o644)
            self.assertEqual(review(root, root, ignored)['13'], 'REVIEW MODE')
            self.assertEqual(path.read_text(), 'synthetic-private')


if __name__ == '__main__':
    unittest.main()
