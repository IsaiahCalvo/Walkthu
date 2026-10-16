"""Authored metadata/small-file controls, not a fake Android boot result."""
import hashlib
import json
from pathlib import Path
import struct
import tempfile
import time
import unittest
from unittest.mock import patch

import reuse_avd as subject


def qcow(size, backing=None, dirty=0):
    b = bytearray(1024)
    struct.pack_into('>II', b, 0, 0x514649fb, 3)
    struct.pack_into('>I', b, 20, 16)
    struct.pack_into('>Q', b, 24, size)
    struct.pack_into('>Q', b, 72, dirty)
    struct.pack_into('>I', b, 100, 104)
    if backing:
        s = backing.encode()
        struct.pack_into('>QI', b, 8, 128, len(s))
        b[128:128 + len(s)] = s
    return bytes(b)


class ReuseControls(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name) / 'quarantine'
        self.files = self.root / 'files'
        self.files.mkdir(parents=True)
        (self.files / 'userdata-qemu.img').write_bytes(qcow(65536))
        (self.files / 'encryptionkey.img').write_bytes(bytes(512))
        (self.files / 'cache.img').write_bytes(bytes(1024))
        for top, base in subject.PAIRS:
            size = 65536 if base.startswith('userdata') else (self.files / base).stat().st_size
            (self.files / top).write_bytes(qcow(size, base))
        self.seal()

    def seal(self):
        records = [{'name': p.name, 'bytes': p.stat().st_size,
                    'sha256': hashlib.sha256(p.read_bytes()).hexdigest()}
                   for p in self.files.iterdir() if p.is_file()]
        self.manifest = {'schema': 'walkthu-stopped-avd-quarantine/v1',
                         'status': 'files-quarantined-unqualified',
                         'inventory_complete': True, 'restoration_ready': False,
                         'ram_snapshot': False, 'untrusted_members': [],
                         'copied_regular_files': records}
        b = json.dumps(self.manifest).encode()
        (self.root / 'quarantine.json').write_bytes(b)
        self.sha = hashlib.sha256(b).hexdigest()

    def audit(self):
        return subject.audit(self.root, self.sha, time.monotonic() + 10)

    def test_relative_pairs_preserve_unknown_boot(self):
        r = self.audit()
        self.assertEqual(r['verified_regular_files'], 6)
        self.assertFalse(r['restoration_ready'])
        self.assertEqual(r['android_boot'], 'unknown')
        self.assertEqual(r['package_manager_readiness'], 'unknown')

    def test_content_drift_is_rejected(self):
        (self.files / 'cache.img').write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError, 'hash/size'):
            self.audit()

    def test_manifest_drift_is_rejected(self):
        (self.root / 'quarantine.json').write_text('{}')
        with self.assertRaisesRegex(ValueError, 'identity'):
            self.audit()

    def test_extra_file_is_rejected(self):
        (self.files / 'unexpected').write_text('x')
        with self.assertRaisesRegex(ValueError, 'inventory'):
            self.audit()

    def test_missing_key_peer_is_rejected(self):
        (self.files / 'encryptionkey.img').unlink()
        self.seal()
        with self.assertRaisesRegex(ValueError, 'peers required'):
            self.audit()

    def test_symlink_is_not_followed(self):
        p = self.files / 'cache.img'
        p.unlink()
        p.symlink_to('/dev/null')
        with self.assertRaisesRegex(ValueError, 'symlink/special'):
            self.audit()

    def test_nested_symlink_is_not_followed(self):
        (self.files / 'nested').symlink_to(self.root, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, 'symlink/special'):
            self.audit()

    def test_traversal_and_absolute_members_rejected(self):
        for name in ['../key', '/tmp/key', 'a//b', './key', 'a/../b', 'a\\b']:
            with self.subTest(name=name), self.assertRaises(ValueError):
                subject.relative_name(name)

    def test_external_backing_rejected(self):
        for name in ['/tmp/base.img', '../base.img', 'nested/base.img']:
            (self.files / 'userdata-qemu.img.qcow2').write_bytes(qcow(65536, name))
            self.seal()
            with self.subTest(name=name), self.assertRaises(ValueError):
                self.audit()

    def test_dirty_feature_rejected(self):
        (self.files / 'userdata-qemu.img.qcow2').write_bytes(qcow(65536, 'userdata-qemu.img', 1))
        self.seal()
        with self.assertRaisesRegex(ValueError, 'dirty/corrupt'):
            self.audit()

    def test_virtual_size_mismatch_rejected(self):
        (self.files / 'cache.img.qcow2').write_bytes(qcow(8192, 'cache.img'))
        self.seal()
        with self.assertRaisesRegex(ValueError, 'virtual size'):
            self.audit()

    def test_deeper_or_cyclic_base_rejected(self):
        (self.files / 'userdata-qemu.img').write_bytes(qcow(65536, 'userdata-qemu.img.qcow2'))
        self.seal()
        with self.assertRaisesRegex(ValueError, 'deeper/cyclic'):
            self.audit()

    def test_truncated_header_rejected(self):
        (self.files / 'userdata-qemu.img.qcow2').write_bytes(b'QFI\xfb')
        self.seal()
        with self.assertRaisesRegex(ValueError, 'Truncated'):
            self.audit()

    def test_deadline_retains_unknown(self):
        with self.assertRaises((TimeoutError, ValueError)):
            subject.audit(self.root, self.sha, time.monotonic() - 1)

    def test_small_sparse_clone_preserves_source_and_all_peer_bytes(self):
        verified = self.audit()
        destination = Path(self.tmp.name) / 'clone'
        before = {p.name: p.read_bytes() for p in self.files.iterdir()}
        r = subject.clone_disks(self.root, destination, verified, time.monotonic() + 10)
        self.assertFalse(r['restoration_ready'])
        for name in subject.DISKS:
            self.assertEqual((destination / name).read_bytes(), before[name])
            self.assertEqual((self.files / name).read_bytes(), before[name])

    def test_insufficient_clone_space_fails_before_destination_creation(self):
        verified = self.audit()
        destination = Path(self.tmp.name) / 'clone'
        fake = type('Space', (), {'f_bavail': 1, 'f_frsize': 4096})()
        with patch.object(subject.os, 'statvfs', return_value=fake):
            with self.assertRaisesRegex(ValueError, 'does not fit'):
                subject.clone_disks(self.root, destination, verified, time.monotonic() + 10)
        self.assertFalse(destination.exists())

    def test_seed_verifies_original_again_and_observes_guard(self):
        calls = []
        result = subject.seed_private_volume(self.root, self.sha,
            Path(self.tmp.name) / 'seeded', time.monotonic() + 10,
            lambda: calls.append(True))
        self.assertTrue(result['source_bodies_before_after_equal'])
        self.assertFalse(result['restoration_ready'])
        self.assertGreater(len(calls), 12)

    def test_resource_guard_failure_stops_before_large_copy(self):
        def stopped():
            raise RuntimeError('authored resource-stop')
        destination = Path(self.tmp.name) / 'stopped'
        with self.assertRaisesRegex(RuntimeError, 'resource-stop'):
            subject.seed_private_volume(self.root, self.sha, destination,
                                       time.monotonic() + 10, stopped)
        self.assertFalse(destination.exists())


if __name__ == '__main__':
    unittest.main()
