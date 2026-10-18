# SPDX-License-Identifier: MIT
"""Authored clock/tracking cases only, with deliberately nonnumeric poses."""
from dataclasses import replace
import hashlib
from io import BytesIO
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from bbg_clock_admission import qualify
from bbg_tracking_clock_audit import HEADER, audit, read_complete, window_usability
from empirical_reference import Window, Query, close_inventory
import run_bbg_tracking_clock_audit as owner

MS = 1_000_000


def body(stamps=range(1_000_000, 2_601_000, 10_000), invalid=None, header=HEADER):
    lines = [','.join(header)]
    for ordinal, stamp in enumerate(stamps):
        # These strings must not be converted to float/int or fed to a pose index.
        fields = ['', 'unused-radio', *(['unused-pose'] * 7),
                  '1' if invalid is None or ordinal != invalid[0] else invalid[1],
                  'unused-state', 'unused-motor', 'unused-motor', 'unused-motor',
                  str(stamp), 'unused-ntp', '']
        lines.append(','.join(fields))
    return ('\n'.join(lines) + '\n').encode('ascii')


def parsed(value):
    return read_complete(BytesIO(value), len(value), hashlib.sha256(value).hexdigest(), lambda: None)


def window(start=1_000_000_000):
    return {'id': 'authored-only', 'episode': 'test2', 'clock': 'authored-source-ns',
            'sample_ns': tuple(start + offset * 100 * MS for offset in range(16))}


def encoded(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':')).encode()


def opaque_fixture():
    feature = {'status': 'feature-first-artifacts-qualified-for-opaque-reference-acquisition',
               'artifact_sha256': {'authored': 'f' * 64}}
    plan = {'numeric_reference_parsing_allowed': False,
            'feature_first_artifact_sha256': feature['artifact_sha256'],
            'members': [{'id': episode + '_bbg', 'name': episode + '.csv', 'compressed': 10,
                         'uncompressed': 20} for episode in ('test2', 'test3')]}
    plan = encoded(plan)
    epochs = [{'pid': 123, 'pgid': 123, 'start': 'authored'}]
    receipt = {'status': 'passed', 'phase': 'references', 'plan_sha256': hashlib.sha256(plan).hexdigest(),
               'error': None, 'source_pre_held': True, 'source_post_held': True, 'source_final_held': True,
               'oom_deltas': {'oom': 0, 'oom_kill': 0, 'oom_group_kill': 0},
               'peak_rss_bytes': 1024, 'seconds': 1, 'entry_epochs': epochs,
               'members': [{'id': episode + '_bbg', 'name': episode + '.csv', 'compressed_bytes': 10,
                            'expanded_bytes': 20, 'crc32_verified': True, 'deflate_eof_verified': True,
                            'expanded_observed_sha256': ('2' if episode == 'test2' else '3') * 64}
                           for episode in ('test2', 'test3')]}
    receipt = encoded(receipt)
    terminal = {'status': 'passed', 'tool_exit_code': 0, 'receipt_sha256': hashlib.sha256(receipt).hexdigest(),
                'known_epochs': epochs, 'known_groups': [123], 'matching_epochs_remaining': [],
                'group_members_remaining': [], 'whole_bash_real_seconds': 1.2}
    prefix = {**feature, 'reference_plan_sha256': hashlib.sha256(plan).hexdigest(),
              'reference_member_bodies_opened': 0, 'numeric_optical_values_consumed': False}
    return {'reference_acquisition': receipt, 'reference_terminal': encoded(terminal),
            'reference_plan': plan, 'reference_admission': encoded(prefix)}, feature


def qualified(bodies, feature):
    return qualify(bodies, {role: hashlib.sha256(value).hexdigest() for role, value in bodies.items()}, feature)


class ClockTrackingControls(unittest.TestCase):
    def test_complete_rows_ignore_all_pose_radio_ntp_fields(self):
        rows, counts, monotonic = parsed(body())
        self.assertEqual(len(rows), 161)
        self.assertTrue(monotonic)
        self.assertEqual(counts['tracking:reported_valid'], 161)
        self.assertEqual(counts['complete_source_eof_and_sha_held'], 1)
        self.assertEqual(window_usability(window(), rows, monotonic),
                         'source_reported_tracking_and_receipt_coverage')

    def test_unknown_zero_duplicate_backward_receipts_preserve_every_row_and_abstain(self):
        for stamps in (['unknown', 1_100_000], [0, 1_100_000],
                       [1_000_000, 1_000_000], [1_100_000, 1_000_000]):
            rows, counts, monotonic = parsed(body(stamps))
            self.assertEqual(len(rows), 2)
            self.assertFalse(monotonic)
            self.assertEqual(counts['all_source_rows'], 2)
            self.assertEqual(window_usability(window(), rows, monotonic), 'unknown_reference_clock')

    def test_tracking_failure_between_selected_samples_is_unknown_not_negative(self):
        for flag in ('0', 'unknown', ''):
            rows, counts, monotonic = parsed(body(invalid=(5, flag)))
            self.assertEqual(window_usability(window(), rows, monotonic),
                             'unknown_reported_tracking_validity')
            self.assertEqual(len(rows), 161)

    def test_both_receipt_brackets_required_and_long_span_gap_is_unknown(self):
        rows, _, monotonic = parsed(body())
        self.assertEqual(window_usability(window(900_000_000), rows, monotonic),
                         'unknown_receipt_sample_coverage')
        sparse = [rows[index] for index in (0, 10, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150)]
        self.assertEqual(window_usability(window(), sparse, monotonic), 'unknown_receipt_gap')
        distant = [replace(row, receipt_ns=row.receipt_ns + 200 * MS) for row in rows]
        self.assertEqual(window_usability(window(), distant, monotonic), 'unknown_receipt_sample_coverage')

    def test_complete_hash_size_schema_and_row_width_are_mandatory(self):
        value = body()
        for expected_size, expected_sha in ((len(value) - 1, hashlib.sha256(value).hexdigest()),
                                             (len(value), '0' * 64)):
            with self.assertRaises(ValueError):
                read_complete(BytesIO(value), expected_size, expected_sha, lambda: None)
        for malformed in (body(header=HEADER[:-1]), value.replace(b'unused-state,', b'', 1),
                          value.replace(b'\n,unused-radio', b'\nnot-padding,unused-radio', 1)):
            with self.assertRaises(ValueError):
                parsed(malformed)

    def test_all_status_counts_and_candidate_both_side_usability_without_truth_labels(self):
        old = Window('old', 'test2', 'authored-source-ns', tuple(window()['sample_ns']))
        start = 40_000_000_000
        queries = [Query(Window('q' + str(i), 'test3', 'authored-source-ns',
                                tuple(window(start + i * 2_000_000_000)['sample_ns'])), status,
                         'old' if status == 'candidate' else None)
                   for i, status in enumerate(('candidate', 'ambiguous', 'no_match', 'low_information', 'unknown'))]
        inventory = close_inventory([old], queries)
        old_rows, _, old_ok = parsed(body())
        new_rows, _, new_ok = parsed(body(range(40_000_000, 50_001_000, 10_000)))
        result = audit(inventory, hashlib.sha256(inventory).hexdigest(),
                       {'test2': (old_rows, old_ok), 'test3': (new_rows, new_ok)})
        self.assertEqual(result['counts']['all_queries'], 5)
        self.assertEqual(result['counts']['candidate_pairs_with_reported_coverage_both'], 1)
        for status in ('candidate', 'ambiguous', 'no_match', 'low_information', 'unknown'):
            self.assertEqual(result['counts']['feature_status:' + status], 1)
        self.assertIsNone(result['physical_FPR'])
        self.assertFalse(result['candidate_correctness_adjudicated'])
        self.assertFalse(result['optical_position_or_attitude_values_parsed'])
        self.assertFalse(result['automaticFixAuthorized'])
        result = audit(inventory, hashlib.sha256(inventory).hexdigest(),
                       {'test2': (old_rows, False), 'test3': (new_rows, new_ok)})
        self.assertEqual(result['counts']['candidate_pairs_with_reported_coverage_both'], 0)
        self.assertEqual(result['counts']['all_queries'], 5)

    def test_unsealed_or_extra_field_inventory_refuses(self):
        old = Window('old', 'test2', 'clock', tuple(window()['sample_ns']))
        inventory = close_inventory([old], [])
        refs = {'test2': ([], False), 'test3': ([], False)}
        with self.assertRaises(ValueError):
            audit(inventory, '0' * 64, refs)
        changed = json.loads(inventory)
        changed['training'][0]['xyz'] = 'forbidden'
        changed = json.dumps(changed).encode()
        with self.assertRaises(ValueError):
            audit(changed, hashlib.sha256(changed).hexdigest(), refs)

    def test_exact_complete_opaque_gate_allows_only_clock_tracking_scope(self):
        bodies, feature = opaque_fixture()
        result = qualified(bodies, feature)
        self.assertTrue(result['clock_tracking_only_eligible'])
        self.assertFalse(result['optical_position_attitude_parse_allowed'])
        self.assertIsNone(result['physical_FPR'])
        self.assertEqual(set(result['sources']), {'test2', 'test3'})

    def test_failed_opaque_execution_terminal_or_feature_order_refuses(self):
        for role, change in (('reference_acquisition', {'status': 'failed'}),
                             ('reference_acquisition', {'source_final_held': False}),
                             ('reference_acquisition', {'oom_deltas': {'oom': False, 'oom_kill': 0, 'oom_group_kill': 0}}),
                             ('reference_terminal', {'tool_exit_code': False}),
                             ('reference_terminal', {'whole_bash_real_seconds': 55}),
                             ('reference_terminal', {'group_members_remaining': [{'pid': 123}]}),
                             ('reference_admission', {'reference_member_bodies_opened': True}),
                             ('reference_admission', {'artifact_sha256': {}})):
            bodies, feature = opaque_fixture()
            current = json.loads(bodies[role])
            current.update(change)
            bodies[role] = encoded(current)
            with self.assertRaises(ValueError):
                qualified(bodies, feature)

    def test_incomplete_members_crc_eof_or_changed_pinned_body_refuses(self):
        for field, value in (('expanded_bytes', 21), ('deflate_eof_verified', False),
                             ('crc32_verified', None), ('expanded_observed_sha256', 'invalid')):
            bodies, feature = opaque_fixture()
            current = json.loads(bodies['reference_acquisition'])
            current['members'][0][field] = value
            bodies['reference_acquisition'] = encoded(current)
            terminal = json.loads(bodies['reference_terminal'])
            terminal['receipt_sha256'] = hashlib.sha256(bodies['reference_acquisition']).hexdigest()
            bodies['reference_terminal'] = encoded(terminal)
            with self.assertRaises(ValueError):
                qualified(bodies, feature)
        bodies, feature = opaque_fixture()
        expected = {role: hashlib.sha256(value).hexdigest() for role, value in bodies.items()}
        bodies['reference_admission'] += b' '
        with self.assertRaises(ValueError):
            qualify(bodies, expected, feature)

    def test_disabled_owner_refuses_before_any_artifact_or_source_access(self):
        with tempfile.TemporaryDirectory(dir='/dev/shm') as folder:
            path = Path(folder) / 'disabled.json'
            path.write_bytes(encoded({'clock_tracking_only_enabled': False}))
            with patch.object(owner.resource, 'setrlimit'), patch.object(owner.os, 'sched_setaffinity'), \
                 patch.object(owner, 'pinned_body') as opening, patch.object(owner, 'qualify') as admission, \
                 patch.object(owner, 'read_complete') as parsing, \
                 patch.object(owner.sys, 'argv', ['audit', str(path), hashlib.sha256(path.read_bytes()).hexdigest()]):
                with self.assertRaises(ValueError):
                    owner.main()
                opening.assert_not_called()
                admission.assert_not_called()
                parsing.assert_not_called()


if __name__ == '__main__':
    unittest.main()
