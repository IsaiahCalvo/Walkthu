"""Malformed admission exits before SDK reads, external receipts or guest launch."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parent


class AdmissionRejections(unittest.TestCase):
    def reject(self, value, message, digest=None):
        with tempfile.TemporaryDirectory(prefix='walkthu-admission-fixture-', dir='/tmp') as d:
            p = Path(d) / 'plan.json'
            p.write_text(json.dumps(value))
            expected = digest or hashlib.sha256(p.read_bytes()).hexdigest()
            result = subprocess.run([sys.executable, str(HERE / 'verify_plan.py'), '--plan', str(p),
                                     '--expected-sha256', expected], capture_output=True, timeout=10)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(message, result.stderr.decode(errors='replace'))

    def test_unreviewed_manifest_rejected_before_parsing_or_launch(self):
        self.reject({}, 'Exact reviewed plan bytes required', '0' * 64)

    def test_foreign_source_and_traversal_run_cannot_start_admission(self):
        self.reject({'run_id': 'authored-not-a-guest', 'source_directory': '/not-the-current-source',
                     'interpreter': str(Path(sys.executable).resolve())}, 'Current source/interpreter binding mismatch')
        self.reject({'run_id': '../not-owned'}, 'Invalid owned run identifier')


if __name__ == '__main__':
    unittest.main()
