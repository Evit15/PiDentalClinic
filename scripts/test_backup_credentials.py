"""No Keychain, iCloud or real configuration."""
from pathlib import Path
import tempfile
import unittest
from backup_credentials import save, restore, encode, exclusive


class Backup(unittest.TestCase):
    def test_generations(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            first = {'06': b'one', '17': b'two'}
            second = dict(first, **{'06': b'three'})
            version = 'v0.22.0'
            with self.assertRaises(ValueError):
                save(root, version, first, True)
            self.assertEqual(save(root, version, first)[2:], (0, True))
            path = root / 'bk_credential_v0.22.0.zip'
            original = path.read_bytes()
            self.assertEqual(save(root, version, first)[2:], (0, False))
            with self.assertRaises(FileExistsError):
                exclusive(path, b'overwrite')
            self.assertEqual(save(root, version, second)[2:], (1, True))
            self.assertEqual(save(root, version, first)[2:], (2, True))
            self.assertEqual(original, path.read_bytes())
            self.assertEqual(save(root, 'v0.22.1', first)[2:], (0, True))

    def test_rejections(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            data = {'06': b'fixture'}
            with self.assertRaises(ValueError):
                save(root, '../v1', data)
            (root / 'bk_credential_v0.22.0.zip').symlink_to(root / 'other')
            with self.assertRaises(ValueError):
                save(root, 'v0.22.0', data)
            for other in [{}, {'../06': b'fixture'}, {'06': b'changed'}]:
                with self.assertRaises(ValueError):
                    restore(encode(other), data)


    def test_automatic_guards(self):
        from contextlib import nullcontext
        from unittest.mock import patch
        import release_tracker as tracker
        with patch.object(tracker, 'timed', return_value=nullcontext({})), \
                patch.object(tracker, 'credential_backup', return_value=1) as backup:
            self.assertEqual(tracker.command('commit', ['/never-run'], 'full', 'initial'), 1)
            backup.assert_called_once()
            backup.return_value = 0
            for tool, code in [('/usr/bin/true', 0), ('/usr/bin/false', 1)]:
                self.assertEqual(tracker.command('credential-change', [tool], 'full', 'initial'), code)
            self.assertEqual(backup.call_count, 3)


if __name__ == '__main__':
    unittest.main()
