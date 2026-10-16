"""Authored orchestration faults, not public-data/matcher accuracy tests."""
from collections import deque
import hashlib
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import cached_worker as worker
import reference_labels as labels
import run_cached as supervisor


def authored_engine(mode='normal'):
    old = SimpleNamespace(id=0, start_us=0, end_us=1_000_000, useful=True, source='authored')
    crossing = SimpleNamespace(id=1, start_us=49_000_000, end_us=51_000_000, useful=False, source='authored')
    query = SimpleNamespace(id=2, start_us=60_000_000, end_us=61_000_000, useful=True, source='authored')
    low = SimpleNamespace(id=3, start_us=70_000_000, end_us=71_000_000, useful=False, source='authored')
    calls = []

    class Index:
        def __init__(self):
            self.rows = deque(maxlen=1024)
            self.comparisons = self.pruned = self.cells = 0

        def enroll(self, window):
            calls.append(('enroll', window.id)); self.rows.append((window, [], []))

        def query(self, window, phase):
            calls.append(('query', window.id))
            if mode == 'mutate': self.enroll(window)
            if mode == 'no_match': return 'no_match', None
            direction = 'reverse' if mode == 'reverse' else 'forward'
            anchor = old.start_us if direction == 'reverse' else old.end_us
            if mode == 'wrong_anchor': anchor += 1
            return 'candidate', SimpleNamespace(current_us=window.end_us, prior_us=anchor,
                phase=phase, direction=direction, source=window.source)

    class Source:
        __slots__ = ()

    engine = SimpleNamespace(Index=Index, SOURCE=Source(),
        emit_windows=lambda rows, counts: iter((old, crossing, query, low)),
        informative=lambda window: window.useful)
    rows = [SimpleNamespace(source_time_us=0), SimpleNamespace(source_time_us=100_000_000)]
    return engine, rows, calls


class CachedRunnerChecks(unittest.TestCase):
    def test_all_complete_holdout_statuses_and_crossing_count_survive(self):
        engine, rows, _ = authored_engine()
        batch, diagnostic, phases = worker.generate_predictions(engine, labels, rows, lambda: None)
        self.assertEqual([p.status for p in batch.queries], ['candidate', 'low_information'])
        self.assertEqual(len(batch.queries), phases['verification'])
        self.assertEqual(batch.excluded_split_boundary_windows, 1)
        self.assertEqual(diagnostic['counts']['emitted_windows'], 4)
        self.assertEqual(diagnostic['phase_counts']['midpoint_spanning'], {'low_information': 1})

    def test_enrollment_freezes_before_query_and_low_information_never_queries(self):
        engine, rows, calls = authored_engine()
        worker.generate_predictions(engine, labels, rows, lambda: None)
        self.assertEqual(calls, [('enroll', 0), ('query', 2)])

    def test_heldout_index_mutation_is_a_failure(self):
        engine, rows, _ = authored_engine('mutate')
        with self.assertRaisesRegex(RuntimeError, 'mutated frozen index'):
            worker.generate_predictions(engine, labels, rows, lambda: None)

    def test_no_match_is_retained_without_hidden_candidate(self):
        engine, rows, _ = authored_engine('no_match')
        batch, _, _ = worker.generate_predictions(engine, labels, rows, lambda: None)
        self.assertEqual(batch.queries[0].status, 'no_match')
        self.assertIsNone(batch.queries[0].matched_training_id)

    def test_actual_reverse_anchor_uses_old_start(self):
        engine, rows, _ = authored_engine('reverse')
        batch, _, _ = worker.generate_predictions(engine, labels, rows, lambda: None)
        self.assertEqual(batch.queries[0].direction, 'reverse')
        self.assertEqual(batch.queries[0].prior_anchor_us, 0)

    def test_unknown_anchor_is_not_repaired_by_nearest_old_window(self):
        engine, rows, _ = authored_engine('wrong_anchor')
        with self.assertRaisesRegex(RuntimeError, 'exactly one enrolled window'):
            worker.generate_predictions(engine, labels, rows, lambda: None)

    def test_deadline_failure_does_not_yield_a_favorable_partial_batch(self):
        engine, rows, _ = authored_engine()
        def expired(): raise TimeoutError('authored budget')
        with self.assertRaises(TimeoutError):
            worker.generate_predictions(engine, labels, rows, expired)

    def test_covariance_includes_out_of_range_unknown_and_bracketed_node(self):
        batch = labels.seal_predictions([], [], 100)
        trajectory = labels.Trajectory(batch, [labels.Pose('a', 10, (0., 0., 0.)), labels.Pose('b', 100, (1., 0., 0.))])
        raw = ('0,' + ','.join(['1']*21) + '\n50,' + ','.join(['1']*21) + '\n').encode()
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory)/'cov.csv'; source.write_bytes(raw)
            output = Path(directory)/'nodes.ndjson'
            summary = worker.covariance_summary(labels, batch, trajectory, source,
                hashlib.sha256(raw).hexdigest(), output, lambda: None)
            self.assertEqual(summary['counts']['rows'], 2)
            self.assertEqual(summary['counts']['unknown'], 1)
            self.assertEqual(summary['counts']['approximate-official-nearest'], 1)
            self.assertFalse(summary['covariance_guaranteed_error_bound'])
            self.assertNotIn('position', output.read_text())

    def test_covariance_access_requires_same_sealed_batch_before_file_open(self):
        with self.assertRaisesRegex(ValueError, 'seal all predictions'):
            worker.covariance_summary(labels, None, None, Path('/must-not-open'), '0'*64,
                Path('/must-not-create'), lambda: None)

    def test_covariance_changed_hash_does_not_publish_successful_summary(self):
        batch = labels.seal_predictions([], [], 100)
        trajectory = labels.Trajectory(batch, [labels.Pose('a', 0, (0., 0., 0.))])
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory)/'cov.csv'; source.write_text('0,' + ','.join(['1']*21) + '\n')
            with self.assertRaisesRegex(RuntimeError, 'identity differs'):
                worker.covariance_summary(labels, batch, trajectory, source, '0'*64,
                    Path(directory)/'nodes.ndjson', lambda: None)

    def test_covariance_cannot_reuse_another_sealed_batch_trajectory(self):
        first = labels.seal_predictions([], [], 100)
        second = labels.seal_predictions([], [], 100)
        trajectory = labels.Trajectory(first, [labels.Pose('a', 0, (0., 0., 0.))])
        with self.assertRaisesRegex(ValueError, 'exact sealed batch'):
            worker.covariance_summary(labels, second, trajectory, Path('/must-not-open'), '0'*64,
                Path('/must-not-create'), lambda: None)

    def test_output_cap_rejects_exact_saturation(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(supervisor, 'FILE_CAP', 8):
            path = Path(directory)/'log'; path.write_bytes(b'12345678')
            with self.assertRaisesRegex(RuntimeError, 'per-file cap'):
                supervisor.check_tree(Path(directory))

    def test_combined_output_cap_includes_all_files(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(supervisor, 'TREE_CAP', 8):
            for name in ('a', 'b'): (Path(directory)/name).write_bytes(b'1234')
            with self.assertRaisesRegex(RuntimeError, 'combined cap'):
                supervisor.check_tree(Path(directory))

    def test_output_symlink_cannot_escape_inventory(self):
        with tempfile.TemporaryDirectory() as directory:
            (Path(directory)/'escape').symlink_to('/must-not-read')
            with self.assertRaisesRegex(RuntimeError, 'symlink rejected'):
                supervisor.check_tree(Path(directory))

    def test_changed_source_rejected_before_import(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(worker, 'REPO', Path(directory)):
            (Path(directory)/'selected.py').write_text('raise RuntimeError("must not execute")\n')
            with self.assertRaisesRegex(RuntimeError, 'source identity differs'):
                worker.verify_sources({'source_sha256': {'selected.py': '0'*64}})

    def test_atomic_receipt_is_strict_json_and_leaves_no_pending_file(self):
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory)/'receipt.json'
            worker.write_json(destination, {'status': 'pending', 'phase': 'before-reference-open'})
            self.assertEqual(json.loads(destination.read_bytes())['phase'], 'before-reference-open')
            self.assertEqual([p.name for p in Path(directory).iterdir()], ['receipt.json'])


if __name__ == '__main__':
    unittest.main()
