"""Real sparse-file/process controls only; no fake Android boot or VM snapshot."""
from pathlib import Path
import hashlib
import json
import subprocess
import sys
import tempfile
import time
import unittest

from stopped_avd import retain_stopped_avd


class RetentionControls(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.source = self.root / 'avd'
        self.source.mkdir()
        self.destination = self.root / 'retained'
        self.image = self.source / 'userdata-qemu.img'
        self.image.write_bytes(b'authored-disk-file-not-Android')
        self.owner = subprocess.Popen([sys.executable, '-c', 'pass'])
        self.owner.wait(timeout=5)

    def tearDown(self):
        self.temp.cleanup()

    def retain(self, processes=None, deadline=None):
        return retain_stopped_avd(self.source, self.destination,
            [self.owner] if processes is None else processes,
            {'image_sha256': 'authored-no-image-qualification'},
            time.monotonic() + 5 if deadline is None else deadline)

    def test_real_live_owner_rejected_then_terminal_owner_retained(self):
        live = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(20)'])
        try:
            with self.assertRaises(ValueError):
                self.retain([live])
            self.assertFalse(self.destination.exists())
            live.kill(); live.wait(timeout=5)
            result = self.retain([live])
            self.assertEqual(result['status'], 'files-retained-unqualified')
            self.assertEqual(result['boot_or_restore_qualification'], 'unknown')
            self.assertFalse(result['ram_snapshot'])
        finally:
            if live.poll() is None:
                live.kill(); live.wait(timeout=5)

    def test_empty_or_boolean_owner_is_not_close_proof(self):
        for owners in ([], [True]):
            with self.subTest(owners=owners), self.assertRaises(ValueError):
                self.retain(owners)

    def test_sparse_bytes_key_and_metadata_are_preserved_without_launch_claim(self):
        with self.image.open('wb') as stream:
            stream.write(b'first'); stream.seek(6 * 1024 * 1024); stream.write(b'last')
        (self.source / 'encryptionkey.img').write_bytes(b'authored-public-fixture-key')
        (self.source / 'hardware-qemu.ini').write_text('old-owned-path-not-to-reuse')
        (self.source / 'multiinstance.lock').write_text('stale')
        result = self.retain()
        copied = self.destination / self.image.name
        self.assertEqual(hashlib.sha256(copied.read_bytes()).digest(),
                         hashlib.sha256(self.image.read_bytes()).digest())
        self.assertLess(copied.stat().st_blocks * 512, copied.stat().st_size // 2)
        self.assertEqual((self.destination / 'encryptionkey.img').read_bytes(),
                         b'authored-public-fixture-key')
        self.assertEqual(next(x for x in result['files'] if x['name'].endswith('.ini'))['role'],
                         'metadata-do-not-launch')
        self.assertEqual(result['ignored_locks'], ['multiinstance.lock'])
        self.assertFalse((self.destination / 'multiinstance.lock').exists())

    def test_source_symlink_or_special_tree_rejected(self):
        (self.source / 'outside.img').symlink_to(self.image)
        with self.assertRaises(ValueError):
            self.retain()
        (self.source / 'outside.img').unlink()
        (self.source / 'snapshots').mkdir()
        with self.assertRaises(ValueError):
            self.retain()

    def test_deadline_failure_retains_explicit_unknown_partial_receipt(self):
        with self.assertRaises(TimeoutError):
            self.retain(deadline=time.monotonic() - 1)
        result = json.loads((self.destination / 'retention.json').read_text())
        self.assertEqual(result['status'], 'failed-partial-retained')
        self.assertEqual(result['boot_or_restore_qualification'], 'unknown')

    def test_no_userdata_or_existing_output_rejected(self):
        self.image.unlink()
        with self.assertRaises(ValueError):
            self.retain()
        self.image.write_bytes(b'authored')
        self.destination.mkdir()
        with self.assertRaises(ValueError):
            self.retain()


if __name__ == '__main__':
    unittest.main()
