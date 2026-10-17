"""MIT. Authored input-integrity negatives; no trace, GT, estimator or fake run admission."""
import hashlib
import copy
import json
from pathlib import Path
import tempfile
import unittest
from runner_inputs import _Files, _json, _owner, _terminal, _runtime_terminal, prepare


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

    def test_runtime_success_must_join_this_owner_and_independent_plan(self):
        # Authored metadata only: this does not admit a real runtime or raw row.
        owner_pin = {'path': '/authored/owner.json', 'sha256': 'a'*64}
        plan_pin = {'realpath': '/authored/runtime/plan.json', 'bytes': 12, 'sha256': 'b'*64}
        sources = {'/authored/runtime/plan.json': plan_pin}
        outer = {'expected_plan_sha256': 'b'*64}
        terminal = {'status': 'passed', 'actual_inner_exit': 0, 'publisher_exit': 0,
                    'final_owned': [], 'job_cleanup': {'remaining': []},
                    'publication_cleanup': {'remaining': []},
                    'publication': dict(owner_pin, receipt=owner_pin['path'],
                                        job_passed=True, inner_receipt_verified=True),
                    'phase_observations': {p: {'within_declared_phase': True}
                                           for p in ('work', 'publication')}}
        tool = {'schema': 'walkthu-GNU-v2-runtime-tool-observation/v1', 'actual_tool_exit': 0,
                'outer_status': 'passed', 'actual_inner_exit': 0, 'publisher_exit': 0,
                'final_owned': [], 'actual_bash_wall_s': 2, 'plan_sha256': 'b'*64,
                'outer_result': terminal}
        self.assertEqual(_runtime_terminal(tool, owner_pin, outer, sources),
                         dict(plan_pin, path='/authored/runtime/plan.json'))
        mutations = [
            lambda t: t.update(schema='walkthu-GNU-v2-analysis-tool-observation/v1'),
            lambda t: t['outer_result']['publication'].update(receipt='/authored/foreign-owner.json'),
            lambda t: t['outer_result']['publication'].update(sha256='c'*64),
            lambda t: t['outer_result']['publication_cleanup'].update(remaining=[123]),
            lambda t: t['outer_result']['phase_observations']['publication'].update(within_declared_phase=False),
            lambda t: t.update(plan_sha256='c'*64),
            lambda t: t.update(actual_bash_wall_s=301),
        ]
        for mutate in mutations:
            changed = copy.deepcopy(tool); mutate(changed)
            with self.subTest(tool=changed):
                with self.assertRaises(ValueError):
                    _runtime_terminal(changed, owner_pin, outer, sources)
        with self.assertRaisesRegex(ValueError, 'independently-pinned-runtime-plan'):
            _runtime_terminal(tool, owner_pin, outer, {})


if __name__ == '__main__': unittest.main(verbosity=2)
