"""Authored signal/causality controls, not phone or physical accuracy tests."""
import math
import unittest
from candidate import SpeedReversalCandidate, dtw
from detector import MagneticSample, Provenance
from evaluation import Pair, classify_pair, radio_gate
from dataclasses import dataclass, replace

P = Provenance('authored-device', 'mag', 'calibration-a', 'device-axis', 'native-sec')
# Independent authored nonmonotonic signature; no public data used.
A = (40, 43, 47, 52, 46, 38, 33, 39, 48, 55, 49, 41, 35, 42, 50, 44)


def samples(values, start=0, provenance=P):
    return [MagneticSample(start+i*.5, f'{start}:{i}', provenance, magnitude_ut=v,
                           raw_timestamp=f'raw-ns-{int((start+i*.5)*1e9)}')
            for i, v in enumerate(values)]


def feed(detector, values, start=0, provenance=P):
    return [detector.ingest(s) for s in samples(values, start, provenance)]


class Controls(unittest.TestCase):
    def test_forward(self):
        d = SpeedReversalCandidate(); feed(d, A)
        r = feed(d, A, 45)[-1]
        self.assertEqual(r.status, 'candidate')
        self.assertEqual(r.candidates[0].direction, 'forward')
        self.assertEqual(r.candidates[0].distance_ut, 0)
        self.assertEqual(r.candidates[0].prior_anchor.sample_id, '0:15')

    def test_reverse_has_start_anchor(self):
        d = SpeedReversalCandidate(); feed(d, A)
        r = feed(d, A[::-1], 45)[-1].candidates[0]
        self.assertEqual(r.direction, 'reverse')
        self.assertEqual(r.prior_anchor.sample_id, '0:0')
        self.assertEqual(r.prior_anchor.raw_timestamp, 'raw-ns-0')
        self.assertEqual(r.prior_anchor.provenance, P)

    def test_local_speed_warp(self):
        # Repeat and omit two interior observations while retaining endpoints.
        warped = A[:4] + (A[3],) + A[4:9] + A[10:]
        self.assertEqual(len(warped), 16)
        self.assertGreater(math.sqrt(sum((a-b)**2 for a,b in zip(A, warped))/16), 1.5)
        d = SpeedReversalCandidate(); feed(d, A)
        self.assertEqual(feed(d, warped, 45)[-1].status, 'candidate')

    def test_constant_abstains(self):
        self.assertEqual(feed(SpeedReversalCandidate(), [42]*16)[-1].status, 'low_information')

    def test_calibration_offset_not_normalized(self):
        d = SpeedReversalCandidate(); feed(d, A)
        self.assertEqual(feed(d, [v+20 for v in A], 45)[-1].status, 'no_match')

    def test_provenance_change(self):
        d = SpeedReversalCandidate(); feed(d, A)
        self.assertEqual(feed(d, A, 45, replace(P, calibration_id='b'))[-1].status, 'no_match')

    def test_gap_breaks_warmup(self):
        d = SpeedReversalCandidate(); feed(d, A[:8])
        self.assertTrue(all(r.current is None for r in feed(d, A[8:], 20)))

    def test_duplicate_clock_unknown(self):
        d = SpeedReversalCandidate(); s = samples(A)[0]; d.ingest(s)
        self.assertEqual(d.ingest(s).status, 'invalid')

    def test_no_current_enrollment_or_nearby_match(self):
        d = SpeedReversalCandidate()
        self.assertEqual(feed(d, A)[-1].status, 'no_match')
        self.assertEqual(feed(d, A, 10)[-1].status, 'no_match')

    def test_multiple_prior_visits_abstain(self):
        d = SpeedReversalCandidate(); feed(d, A); feed(d, A, 45)
        r = feed(d, A, 90)[-1]
        self.assertEqual(r.status, 'ambiguous'); self.assertEqual(r.matching_visit_groups, 2)

    def test_causal_prefix_does_not_change(self):
        sequence = samples(A) + samples(A[::-1], 45) + samples([v+30 for v in A], 90)
        a = SpeedReversalCandidate(); b = SpeedReversalCandidate()
        prefix = [a.ingest(s) for s in sequence[:32]]
        full = [b.ingest(s) for s in sequence]
        self.assertEqual(prefix, full[:32])
        self.assertTrue(all(m.old.end_s < m.current.start_s for r in full for m in r.candidates))

    def test_identical_distinct_place_false_match_preserved(self):
        d = SpeedReversalCandidate(); feed(d, A)
        r = feed(d, A, 45)[-1].candidates[0]
        @dataclass
        class Reference:
            t: float; x: float; y: float; floor: int
        pair = Pair(r.current.end_s, r.prior_anchor.t_s)
        # Authored positions exist ONLY in the separate scorer.
        self.assertEqual(classify_pair(pair, [Reference(7.5, 0, 0, 1),
                                             Reference(52.5, 100, 0, 1)]), 'conflicting')
        self.assertEqual(radio_gate({'authored-ap'}, {'authored-ap'}), 'pass')

    def test_excessive_time_warp_rejected(self):
        warped = (A[0],)*8 + A[8:]
        self.assertGreater(dtw(A, warped)[0], 1.5)

    def test_memory_cap(self):
        d = SpeedReversalCandidate()
        for i in range(1030):
            feed(d, A, i*45, replace(P, frame_id=f'frame-{i}'))
        self.assertEqual(d.retained_window_count, 1024)

    def test_extreme_finite_values_do_not_crash(self):
        d = SpeedReversalCandidate(); feed(d, [v*1e200 for v in A])
        self.assertEqual(feed(d, [v*1e200+1e203 for v in A], 45)[-1].status, 'no_match')

    def test_dtw_cell_bound(self):
        distance, length, cells = dtw(A, A)
        self.assertEqual(distance, 0); self.assertEqual(length, 16)
        self.assertLessEqual(cells, 124)


if __name__ == '__main__':
    unittest.main()
