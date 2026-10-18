# SPDX-License-Identifier: MIT
"""Authored metadata boundaries only; no real inventory or optical values."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from empirical_inventory_gate import SEAL_PROTOCOL_V2, digest, reference_scope_v2
from empirical_reference_admission import admit
import acquire_empirical_references as acquisition
from test_empirical_source_task import sealed


def encoded(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':')).encode()


def fixture():
    feature, inventory, seal = sealed()
    seal.update(protocol=SEAL_PROTOCOL_V2, reference_access_scope=reference_scope_v2())
    seal = encoded(seal)
    plan = encoded({'producer_sha256': 'c' * 64, 'pins': [
        {'path': '/authored/producer.py', 'sha256': 'c' * 64},
        {'path': '/authored/owner.py', 'sha256': 'd' * 64}]})
    epochs = [{'pid': 123, 'start': 'authored-only', 'pgid': 123}]
    execution = encoded({'status': 'passed', 'error': None, 'source_pre_held': True,
        'source_post_held': True, 'source_final_held': True, 'plan_sha256': digest(plan),
        'optical_numeric_values_consumed': False, 'network_requests': 0,
        'oom_deltas': {'oom': 0, 'oom_kill': 0, 'oom_group_kill': 0}, 'physical_FPR': None,
        'automaticFixAuthorized': False, 'seconds': 1, 'owned_peak_rss_bytes': 1024,
        'entry_epochs': epochs, 'result': {'status': 'feature-inventory-sealed',
        'inventory_sha256': digest(inventory), 'seal_sha256': digest(seal),
        'reference_accessed': False, 'frozen_training_index': True,
        'verification_enrollment': False, 'training_windows': 1, 'query_windows': 1,
        'counts': {'test2': {'complete_source_eof_and_sha_held': 1, 'emitted_windows': 1},
                   'test3': {'complete_source_eof_and_sha_held': 1, 'emitted_windows': 1, 'status:unknown': 1}}}})
    terminal = encoded({'status': 'passed', 'tool_exit_code': 0, 'receipt_sha256': digest(execution),
        'matching_epochs_remaining': [], 'group_members_remaining': [], 'known_epochs': epochs,
        'known_groups': [123], 'whole_bash_real_seconds': 1.2})
    return {'feature_receipt': feature, 'inventory': inventory, 'seal': seal,
            'producer_execution': execution, 'producer_plan': plan, 'producer_terminal': terminal}


def rebind_execution(bodies, mutate):
    current = json.loads(bodies['producer_execution'])
    mutate(current)
    bodies['producer_execution'] = encoded(current)
    terminal = json.loads(bodies['producer_terminal'])
    terminal['receipt_sha256'] = digest(bodies['producer_execution'])
    bodies['producer_terminal'] = encoded(terminal)


def check(bodies, expected=None):
    return admit(bodies, expected or {key: digest(value) for key, value in bodies.items()},
                 '/authored/producer.py', '/authored/owner.py', 'c' * 64, 'd' * 64)


class ReferenceAdmissionControls(unittest.TestCase):
    def test_disabled_reference_entry_refuses_before_artifact_or_exec_access(self):
        with tempfile.TemporaryDirectory(dir='/dev/shm') as folder:
            path = Path(folder) / 'disabled-plan.json'
            path.write_bytes(encoded({'reference_acquisition_enabled': False}))
            with patch.object(acquisition.resource, 'setrlimit'), \
                 patch.object(acquisition.os, 'sched_setaffinity'), \
                 patch.object(acquisition.os, 'execv') as execute, \
                 patch.object(acquisition, 'admit') as admission, \
                 patch.object(acquisition.sys, 'argv', ['reference', str(path), digest(path.read_bytes())]):
                with self.assertRaises(ValueError):
                    acquisition.main()
                admission.assert_not_called()
                execute.assert_not_called()

    def test_complete_pass_is_only_opaque_acquisition_not_numeric_or_metric_permission(self):
        result = check(fixture())
        self.assertEqual(result['query_windows'], 1)
        self.assertFalse(result['metric_scoring_allowed'])
        self.assertFalse(result['numeric_reference_parsing_authorized'])
        self.assertIsNone(result['physical_FPR'])

    def test_missing_or_byte_changed_feature_artifacts_refuse(self):
        bodies = fixture()
        expected = {key: digest(value) for key, value in bodies.items()}
        bodies['inventory'] += b' '
        with self.assertRaises(ValueError):
            check(bodies, expected)
        bodies = fixture()
        del bodies['producer_execution']
        with self.assertRaises(ValueError):
            check(bodies)

    def test_closed_seal_does_not_bypass_failed_or_late_source_outer_execution(self):
        for change in ({'status': 'failed'}, {'source_final_held': False}, {'seconds': 90},
                       {'error': 'authored postguard failure'}, {'owned_peak_rss_bytes': 128 * 1024**2 + 1}):
            bodies = fixture()
            rebind_execution(bodies, lambda current: current.update(change))
            with self.assertRaises(ValueError):
                check(bodies)

    def test_prior_reference_access_or_truthy_unknown_states_refuse(self):
        for change in ({'optical_numeric_values_consumed': True}, {'network_requests': False},
                       {'oom_deltas': {'oom': False, 'oom_kill': 0, 'oom_group_kill': 0}}):
            bodies = fixture()
            rebind_execution(bodies, lambda current: current.update(change))
            with self.assertRaises(ValueError):
                check(bodies)

    def test_unbound_plan_owner_or_producer_identity_refuses(self):
        bodies = fixture()
        plan = json.loads(bodies['producer_plan'])
        plan['pins'][1]['sha256'] = 'e' * 64
        bodies['producer_plan'] = encoded(plan)
        rebind_execution(bodies, lambda current: current.update(plan_sha256=digest(bodies['producer_plan'])))
        with self.assertRaises(ValueError):
            check(bodies)

    def test_wrong_inventory_counts_eof_and_query_enrollment_refuse(self):
        for kind in ('hash', 'counts', 'eof', 'enrollment'):
            bodies = fixture()
            def mutate(current):
                result = current['result']
                if kind == 'hash': result['inventory_sha256'] = 'e' * 64
                if kind == 'counts': result['counts']['test3']['status:unknown'] = 0
                if kind == 'eof': result['counts']['test2']['complete_source_eof_and_sha_held'] = True
                if kind == 'enrollment': result['verification_enrollment'] = True
            rebind_execution(bodies, mutate)
            with self.assertRaises(ValueError):
                check(bodies)

    def test_leftover_or_unrelated_terminal_and_whole_deadline_refuse(self):
        for change in ({'matching_epochs_remaining': [{'pid': 123}]}, {'receipt_sha256': 'e' * 64},
                       {'known_groups': []}, {'whole_bash_real_seconds': 90}, {'tool_exit_code': False}):
            bodies = fixture()
            terminal = json.loads(bodies['producer_terminal'])
            terminal.update(change)
            bodies['producer_terminal'] = encoded(terminal)
            with self.assertRaises(ValueError):
                check(bodies)

    def test_unscoped_history_seal_cannot_be_promoted_by_outer_pass(self):
        bodies = fixture()
        seal = json.loads(bodies['seal'])
        seal.pop('reference_access_scope')
        bodies['seal'] = encoded(seal)
        rebind_execution(bodies, lambda current: current['result'].update(seal_sha256=digest(bodies['seal'])))
        with self.assertRaises(ValueError):
            check(bodies)


if __name__ == '__main__':
    unittest.main()
