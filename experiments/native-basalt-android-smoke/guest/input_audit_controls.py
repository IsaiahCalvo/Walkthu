"""MIT. Tiny authored files only; no SDK/AVD reads, copy, guest or process child."""
import hashlib
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import input_audit


class InputAuditControls(unittest.TestCase):
    def inspect(self, body):
        with tempfile.TemporaryDirectory() as root:
            p = Path(root) / 'authored'
            p.write_bytes(body)
            return input_audit.inspect_file(p, hashlib.sha256(body).hexdigest(), len(body), lambda: None, True)

    def test_zero_pages_not_counted(self):
        r = self.inspect(bytes(8192))
        self.assertEqual(r['nonzero_4KiB_rounded_bytes'], 0)
        self.assertEqual(r['bytes_read'], 8192)

    def test_nonzero_page_not_nonzero_byte_count(self):
        self.assertEqual(self.inspect(b'x' + bytes(4095))['nonzero_4KiB_rounded_bytes'], 4096)

    def test_partial_page_rounded(self):
        self.assertEqual(self.inspect(bytes(4096) + b'x')['nonzero_4KiB_rounded_bytes'], 4096)

    def test_hash_mismatch_rejected(self):
        with tempfile.TemporaryDirectory() as root:
            p = Path(root) / 'authored'; p.write_bytes(b'x')
            with self.assertRaisesRegex(ValueError, 'body-identity'):
                input_audit.inspect_file(p, '0' * 64, 1, lambda: None, True)

    def test_deadline_failure_propagates(self):
        def guard():
            raise TimeoutError('authored-deadline')
        with tempfile.TemporaryDirectory() as root:
            p = Path(root) / 'authored'; p.write_bytes(b'x')
            with self.assertRaises(TimeoutError):
                input_audit.inspect_file(p, '0' * 64, 1, guard, True)

    def test_source_stamp_change_rejected(self):
        with tempfile.TemporaryDirectory() as root:
            p = Path(root) / 'authored'; p.write_bytes(b'x')
            original = input_audit.stamp
            calls = 0
            def changed(s):
                nonlocal calls
                calls += 1
                value = original(s)
                if calls > 1: value[5] += 1
                return value
            with patch.object(input_audit, 'stamp', changed), self.assertRaisesRegex(ValueError, 'source-stamp'):
                input_audit.inspect_file(p, hashlib.sha256(b'x').hexdigest(), 1, lambda: None, True)


if __name__ == '__main__':
    unittest.main()
