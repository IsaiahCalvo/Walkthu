"""MIT. Authored input-integrity negatives; no trace, GT, estimator or fake run admission."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from runner_inputs import _Files, _json, _owner, _terminal, prepare


def pin(p):
    return dict(path=str(p), realpath=str(p.resolve()), bytes=p.stat().st_size,
                sha256=hashlib.sha256(p.read_bytes()).hexdigest())


class RunnerInputControls(unittest.TestCase):
    def test_no_GT_or_unrecognized_binding_argument(self):
        with self.assertRaisesRegex(ValueError, 'no-GT'):
            prepare({'schema': 'walkthu-GNU-v2-accuracy-input-binding/v1', 'GT': 'NEVER-OPEN-THIS'})

    def test_duplicate_proof_json_is_not_an_authority(self):
        with self.assertRaisesRegex(ValueError, 'duplicate'):
            _json(b'{"status":"failed","status":"passed"}')

    def test_exact_file_body_not_hash_label(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)/'authored.txt'; p.write_bytes(b'authored-only')
            wanted = pin(p); wanted['sha256'] = '0'*64
            with self.assertRaisesRegex(ValueError, 'body-hash'): _Files().read(wanted)

    def test_file_size_and_symlink_alias_are_not_accepted(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)/'authored.txt'; p.write_bytes(b'authored-only'); wanted = pin(p)
            wanted['bytes'] += 1
            with self.assertRaisesRegex(ValueError, 'file-size'): _Files().read(wanted)
            link = Path(d)/'alias'; link.symlink_to(p); wanted = pin(link)
            with self.assertRaisesRegex(ValueError, 'alias'): _Files().read(wanted)

    def test_post_read_identity_change_is_not_silently_reused(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)/'authored.txt'; p.write_bytes(b'authored-only'); guard = _Files()
            self.assertEqual(guard.read(pin(p)), b'authored-only'); p.write_bytes(b'changed-authored-bytes')
            with self.assertRaisesRegex(ValueError, 'post-identity'): guard.post()

    def test_oversized_metadata_not_allocated(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)/'authored.txt'; p.write_bytes(b'authored-only')
            with self.assertRaisesRegex(ValueError, 'bounded'): _Files().read(pin(p), cap=1)

    def test_provisional_or_foreign_owner_receipt_not_completion(self):
        worker = {'sha256': 'a'*64, 'path': '/authored/worker.json'}
        for outer in ({}, {'job_passed': True, 'inner_receipt_verified': True, 'job_exit': 0,
                         'job_cleanup': {'remaining': []}, 'inner_receipt_sha256': 'b'*64,
                         'inner_receipt': worker['path']}):
            with self.assertRaisesRegex(ValueError, 'owned-analysis'): _owner(outer, worker)

    def test_seal_does_not_replace_actual_external_tool_observation(self):
        for tool in ({'status': 'passed'}, {'schema': 'walkthu-GNU-v2-analysis-tool-observation/v1',
                'actual_tool_exit': 1, 'outer_status': 'passed', 'final_owned': [],
                'actual_inner_exit': 0, 'publisher_exit': 0, 'actual_bash_wall_s': 1}):
            with self.assertRaisesRegex(ValueError, 'tool-observation'):
                _terminal(tool, {'path': '/authored/owner.json', 'sha256': 'a'*64})


if __name__ == '__main__': unittest.main(verbosity=2)
