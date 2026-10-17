"""Authored values only: these controls do not read any cached public sensor row."""
from dataclasses import asdict
import json
from pathlib import Path
import tempfile
import unittest

from observer import INSERTIONS, PINS, SupportObserver, canonical, digest, instrument, load_modules, summarize_reference_support
from predictions import predict_compare

REPO = Path(__file__).resolve().parents[2]
VALUES = tuple(float((i*7)%11) for i in range(16))


def window(engine, identifier, start, values=VALUES, duration=8_000_000):
    samples = tuple(engine.ClockSample(i, str(start+i*duration//15), start+i*duration//15, v)
                    for i, v in enumerate(values))
    return engine.Window(identifier, samples, tuple(values))


def exact_result(result):
    status, pair = result
    if pair is None:
        return status, None
    # Include actual binary64 winner distance, direction, raw anchor and source.
    fields = asdict(pair)
    fields['distance_ut'] = pair.distance_ut.hex()
    return status, fields


class ObserverTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.directory = Path(self.temporary.name)
        self.observers = []

    def tearDown(self):
        for observer in self.observers:
            observer.close_failed()
        self.temporary.cleanup()

    def observer(self, **limits):
        observer = SupportObserver(self.directory/f'support-{len(self.observers)}.jsonl', **limits)
        self.observers.append(observer)
        return observer

    def compare(self, specifications, current=VALUES, start=100_000_000):
        def run(engine):
            index = engine.Index()
            for identifier, old_start, values in specifications:
                index.enroll(window(engine, identifier, old_start, values))
            before = tuple(index.rows)
            result = index.query(window(engine, 99, start, current), 'verification')
            self.assertEqual(tuple(index.rows), before)
            return exact_result(result), (index.comparisons, index.pruned, index.cells)
        with load_modules(REPO) as (engine, _, _):
            expected = run(engine)
        observer = self.observer()
        with load_modules(REPO, observer) as (engine, _, _):
            actual = run(engine)
        self.assertEqual(actual, expected)
        return observer, actual

    def test_reversible_exact_source_derivation(self):
        body = (REPO/'experiments/nclt-magnetic-reference/engine.py').read_bytes()
        self.assertEqual(digest(body), PINS['nclt-magnetic-reference/engine.py'])
        derived = instrument(body)
        self.assertNotEqual(body, derived)
        self.assertEqual(len(INSERTIONS), 4)
        compile(derived, '<authored-instrumented-source>', 'exec')

    def test_changed_source_rejected_before_execution(self):
        body = (REPO/'experiments/nclt-magnetic-reference/engine.py').read_bytes()
        with self.assertRaisesRegex(ValueError, 'unreviewed'):
            instrument(body+b'\n')

    def test_transitive_group_preserves_single_candidate(self):
        observer, result = self.compare([(0, 0, VALUES), (1, 6_000_000, VALUES), (2, 12_000_000, VALUES)])
        self.assertEqual(result[0][0], 'candidate')
        group = observer.queries[99]['groups'][0]
        self.assertEqual(group['ids'], [0, 1, 2])
        self.assertEqual(group['sequential_edges'], [[0, 1], [1, 2]])
        self.assertEqual(group['overlap_edges'], [[0, 1], [1, 2]])
        self.assertEqual(len(observer.queries[99]['directions']), 6)
        self.assertEqual(result[0][1]['prior_us'], 8_000_000)

    def test_disconnected_groups_still_abstain(self):
        observer, result = self.compare([(0, 0, VALUES), (1, 12_000_000, VALUES)])
        self.assertEqual(result[0], ('ambiguous', None))
        self.assertEqual(len(observer.queries[99]['groups']), 2)

    def test_reverse_choice_and_anchor_bit_exact(self):
        _, result = self.compare([(0, 0, VALUES[::-1])])
        self.assertEqual(result[0][1]['direction'], 'reverse')
        self.assertEqual(result[0][1]['prior_us'], 0)
        self.assertEqual(result[0][1]['distance_ut'], (0.0).hex())

    def test_palindrome_direction_tie_remains_forward(self):
        palindrome = tuple(range(8))+tuple(range(7, -1, -1))
        _, result = self.compare([(0, 0, palindrome)], current=palindrome)
        self.assertEqual(result[0][1]['direction'], 'forward')

    def test_safe_pruned_both_directions_retained(self):
        observer, result = self.compare([(0, 0, tuple(v+100 for v in VALUES))])
        self.assertEqual(result[0], ('no_match', None))
        self.assertEqual(result[1][1], 2)
        observer.stream.flush()
        directions = [json.loads(line) for line in observer.path.read_text().splitlines()
                      if json.loads(line)[0] == 'direction']
        self.assertEqual(len(directions), 2)
        self.assertTrue(all(r[4] == 'envelope-pruned' and r[5] is None and r[8] == 'not-computed' for r in directions))

    def test_no_eligible_rows_preserves_explicit_query(self):
        observer, result = self.compare([(0, 80_000_001, VALUES)])
        self.assertEqual(result[0], ('no_match', None))
        self.assertEqual(observer.queries[99]['eligible'], ())
        self.assertEqual(observer.directions, 0)

    def test_exact_causal_boundary_is_inclusive(self):
        observer, result = self.compare([(0, 62_000_000, VALUES)])
        self.assertEqual(result[0][0], 'candidate')
        self.assertEqual(observer.queries[99]['eligible'], (0,))

    def test_constant_degenerate_window_is_not_informative(self):
        with load_modules(REPO) as (engine, _, _):
            self.assertFalse(engine.informative(window(engine, 0, 0, (4.0,)*16)))

    def test_overflow_is_explicit_no_match_not_invalid_json(self):
        observer, result = self.compare([(0, 0, (1e308,)*16)], current=(-1e308,)*16)
        self.assertEqual(result[0], ('no_match', None))
        observer.stream.flush()
        self.assertNotIn('Infinity', observer.path.read_text())
        self.assertNotIn('NaN', observer.path.read_text())

    def test_output_cap_fails_instead_of_partial_success(self):
        observer = self.observer(max_bytes=1)
        with load_modules(REPO, observer) as (engine, _, _):
            with self.assertRaisesRegex(RuntimeError, 'cap'):
                engine.Index().query(window(engine, 99, 100_000_000), 'verification')

    def test_direction_cap_fails_instead_of_omitting_alternative(self):
        observer = self.observer(max_directions=1)
        with load_modules(REPO, observer) as (engine, _, _):
            index = engine.Index(); index.enroll(window(engine, 0, 0))
            with self.assertRaisesRegex(RuntimeError, 'cap'):
                index.query(window(engine, 99, 100_000_000), 'verification')

    def test_duplicate_query_is_not_overwritten(self):
        observer = self.observer()
        with load_modules(REPO, observer) as (engine, _, _):
            current = window(engine, 99, 100_000_000)
            index = engine.Index(); index.query(current, 'verification')
            with self.assertRaisesRegex(RuntimeError, 'duplicate'):
                index.query(current, 'verification')

    def authored_predictions(self, observer=None):
        with load_modules(REPO, observer) as (engine, labels, worker):
            # Includes deliberately uninformative heldout windows as well as
            # repeats; no label or public sample is available to this generator.
            rows = [engine.ClockSample(i, str(i*500_000), i*500_000,
                    3.0 if 112 <= i < 144 else VALUES[i % 16]) for i in range(192)]
            batch, diagnostic, phases = worker.generate_predictions(engine, labels, rows, lambda: None)
            payload = {'training': [asdict(w) for w in batch.training],
                       'queries': [asdict(q) for q in batch.queries], 'diagnostic': diagnostic, 'phases': phases}
            seal = observer.seal(batch, labels, self.directory/'predictions.json') if observer else None
            return payload, seal

    def test_all_authored_queries_statuses_and_counters_match_old(self):
        baseline, _ = self.authored_predictions()
        observed, _ = self.authored_predictions(self.observer())
        self.assertEqual(canonical(baseline), canonical(observed))
        self.assertIn('low_information', [p['status'] for p in observed['queries']])
        self.assertGreater(len(observed['training']), 0)

    def test_reference_callback_only_after_durable_unchanged_seal(self):
        observer = self.observer()
        _, seal = self.authored_predictions(observer)
        calls = []
        self.assertEqual(seal.before_reference_access(lambda: calls.append('labels') or 7), 7)
        self.assertEqual(calls, ['labels'])
        with observer.path.open('ab') as stream:
            stream.write(b'corrupt')
        with self.assertRaisesRegex(RuntimeError, 'changed'):
            seal.before_reference_access(lambda: calls.append('forbidden'))
        self.assertEqual(calls, ['labels'])

    def test_transitive_temporal_group_not_spatial_uniqueness(self):
        # Entirely authored cross-modal geometry: A stays at0m, C stays at20m,
        # B spans the intervening motion. No magnetic score enters the labeler.
        with load_modules(REPO) as (_, labels, _):
            old = [labels.Window(str(i), start, start+8_000_000) for i, start in enumerate((0, 6_000_000, 12_000_000))]
            query = labels.Prediction(labels.Window('99', 100_000_000, 108_000_000), 'candidate', '0', 'forward', 8_000_000)
            batch = labels.seal_predictions(old, [query], 50_000_000)
            poses = [labels.Pose(str(i), i*100_000, (max(0.0, min(20.0, (i*100_000-8_000_000)/200_000)), 0.0, 0.0))
                     for i in range(1081)]
            trajectory = labels.Trajectory(batch, poses, 'a'*64)
            a, b, c = [trajectory.envelope(w) for w in old]
            self.assertEqual(labels.box_separation(a, c), 20.0)
            self.assertEqual(labels.box_separation(a, b), 0.0)
            self.assertEqual(labels.box_separation(b, c), 0.0)
            self.assertIsNone(labels.box_separation(labels.Envelope('unknown', 'missing'), c))

    def test_actual_support_reducer_uses_every_alternative_after_seal(self):
        observer = self.observer()
        with load_modules(REPO, observer) as (engine, labels, _):
            index = engine.Index()
            old = [labels.Window(str(i), start, start+8_000_000) for i, start in enumerate((0, 6_000_000, 12_000_000))]
            for w in old:
                index.enroll(window(engine, int(w.id), w.start_us))
            result = index.query(window(engine, 99, 100_000_000), 'verification')
            self.assertEqual(result[0], 'candidate')
            p = labels.Prediction(labels.Window('99', 100_000_000, 108_000_000), 'candidate', '0', 'forward', 8_000_000)
            batch = labels.seal_predictions(old, [p], 50_000_000)
            seal = observer.seal(batch, labels, self.directory/'predictions.json')
            calls = []
            def factory():
                calls.append('reference-after-seal')
                poses = [labels.Pose(str(i), i*100_000,
                         (max(0.0, min(20.0, (i*100_000-8_000_000)/200_000)), 0.0, 0.0)) for i in range(1081)]
                return labels.Trajectory(batch, poses, 'a'*64)
            # Scratch state cannot launder the sealed actual alternatives.
            observer.queries[99]['groups'] = []
            summary = summarize_reference_support(seal, batch, labels, factory)
            self.assertEqual(calls, ['reference-after-seal'])
            counts = summary['support_counts']
            self.assertEqual(counts['matched_alternatives'], 3)
            self.assertEqual(counts['within_group_pairs'], 3)
            self.assertEqual(counts['reference_separated_pairs'], 1)
            self.assertEqual(counts['candidate_queries_with_separated_alternatives'], 1)
            self.assertFalse(summary['policy_changed'])
            self.assertIsNone(summary['population_false_positive_rate'])

    def test_changed_prediction_file_blocks_reference_factory(self):
        observer = self.observer()
        _, seal = self.authored_predictions(observer)
        seal.paths[1].write_bytes(b'{}\n')
        calls = []
        with self.assertRaisesRegex(RuntimeError, 'changed'):
            seal.before_reference_access(lambda: calls.append('not-permitted'))
        self.assertEqual(calls, [])

    def test_two_pass_pipeline_bit_exact_then_durable_seal(self):
        with load_modules(REPO) as (engine, _, _):
            rows = [engine.ClockSample(i, str(i*500_000), i*500_000, VALUES[i % 16]) for i in range(160)]
        batch, labels, seal, proof = predict_compare(REPO, rows, self.directory/'pipeline-support.jsonl',
                                                   self.directory/'pipeline-predictions.json', lambda: None)
        labels.require_seal(batch)
        self.assertTrue(proof['actual_winner_distance_binary64_exact'])
        self.assertTrue(proof['old_diagnostic_exact'])
        self.assertFalse(proof['reference_access_started'])
        self.assertEqual(proof['all_queries'], len(batch.queries))
        self.assertEqual(seal.before_reference_access(lambda: 'after'), 'after')

    def test_historical_prediction_mismatch_refuses_before_support_output(self):
        with load_modules(REPO) as (engine, _, _):
            rows = [engine.ClockSample(i, str(i*500_000), i*500_000, VALUES[i % 16]) for i in range(160)]
        with self.assertRaisesRegex(RuntimeError, 'historical'):
            predict_compare(REPO, rows, self.directory/'should-not-exist.jsonl',
                            self.directory/'should-not-exist.json', lambda: None, expected_metadata={})
        self.assertFalse((self.directory/'should-not-exist.jsonl').exists())


if __name__ == '__main__':
    unittest.main(verbosity=2)
