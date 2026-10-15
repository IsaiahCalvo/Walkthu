from dataclasses import dataclass, replace
import unittest

from detector import Config, MagneticSample, Provenance, Window
from pair_audit import ObservedWindow, audit_windows


@dataclass(frozen=True)
class Ref:
    t: float
    x: float | None
    y: float | None
    floor: int | None


P = Provenance("device", "cal-mag", "epoch", "frame", "clock")
C = Config(window_samples=4, stride_samples=4, cadence_s=1, max_gap_s=1.1)
PATTERN = (40,44,41,47)


def observation(end, values=PATTERN, radios=frozenset({"ap"}), provenance=P,
                receipt=None, status="no_match", old=None):
    samples = tuple(MagneticSample(end-3+i, f"s{end}:{i}", provenance,
                                   magnitude_ut=value) for i,value in enumerate(values))
    window = Window(f"w{end}", provenance, samples, tuple(values))
    return ObservedWindow(window, end if receipt is None else receipt, radios, status, old)


class PairAuditTests(unittest.TestCase):
    def test_same_pattern_different_floors_remains_conflicting_even_same_radio(self):
        rows = [observation(10), observation(100)]
        refs = [Ref(10,0,0,1), Ref(100,0,0,2)]
        result = audit_windows(rows, refs, C)
        self.assertEqual(result["truth_like_label_by_magnetic_threshold"], {"conflicting:pass":1})
        self.assertEqual(result["magnetic_pass_by_radio_gate"], {"conflicting:pass":1})

    def test_compatible_hit_and_miss_both_counted(self):
        rows = [observation(10), observation(100), observation(200, tuple(v+10 for v in PATTERN))]
        refs = [Ref(t,0,0,1) for t in (10,100,200)]
        result = audit_windows(rows, refs, C)
        self.assertEqual(result["truth_like_label_by_magnetic_threshold"], {"compatible:pass":1,"compatible:reject":2})
        self.assertEqual(result["compatible_pairs_missed_or_abstained_by_magnetic_threshold"], 2)

    def test_radio_rejection_of_useful_pair_is_visible(self):
        rows = [observation(10), observation(100, radios=frozenset({"other"}))]
        result = audit_windows(rows, [Ref(10,0,0,1), Ref(100,0,0,1)], C)
        self.assertEqual(result["compatible_magnetic_pass_pairs_rejected_by_radio"], 1)

    def test_sparse_labels_never_interpolate(self):
        result = audit_windows([observation(10), observation(100)], [Ref(0,0,0,1),Ref(200,0,0,1)], C)
        self.assertEqual(result["unique_selected_windows"], 0)
        self.assertEqual(result["eligible_prior_pairs"], 0)

    def test_missing_or_indeterminate_labels_are_separate(self):
        for ref, expected in ((Ref(100,5,0,1),"indeterminate:pass"),
                              (Ref(100,None,0,1),"unknown_position:pass"),
                              (Ref(100,0,0,None),"unknown_floor:pass")):
            with self.subTest(expected=expected):
                result = audit_windows([observation(10),observation(100)], [Ref(10,0,0,1),ref], C)
                self.assertEqual(result["truth_like_label_by_magnetic_threshold"], {expected:1})

    def test_nearest_emission_and_duplicate_assignment_are_deterministic(self):
        rows = [observation(10),observation(100)]
        refs = [Ref(10.4,0,0,1),Ref(10.1,0,0,1),Ref(100,0,0,1)]
        first = audit_windows(rows, refs, C)
        second = audit_windows(list(reversed(rows)), refs, C)
        self.assertEqual(first, second)
        self.assertEqual(first["unique_selected_windows"], 2)
        self.assertEqual(first["duplicate_window_label_assignments_removed"], 1)

    def test_pairs_require_both_receipt_and_whole_feature_window_separation(self):
        rows = [observation(10), observation(40)] # endpoints 30s apart but whole-window separation27
        result = audit_windows(rows, [Ref(10,0,0,1),Ref(40,0,0,1)], C)
        self.assertEqual(result["eligible_prior_pairs"], 0)
        self.assertEqual(result["excluded_pair_counts"], {"feature_window_separation_or_clock_order":1})

    def test_native_and_receipt_times_are_not_equated(self):
        rows = [observation(1000, receipt=10),observation(1100,receipt=100)]
        result = audit_windows(rows,[Ref(10,0,0,1),Ref(100,0,0,1)],C)
        self.assertEqual(result["eligible_prior_pairs"],1)

    def test_unrelated_native_epochs_abstain_before_any_clock_comparison(self):
        rows = [observation(1000000, receipt=10),
                observation(1000, receipt=100, provenance=replace(P, clock_id='other-clock'))]
        result = audit_windows(rows, [Ref(10, 0, 0, 1), Ref(100, 0, 0, 1)], C)
        self.assertEqual(result['truth_like_label_by_magnetic_threshold'], {'compatible:abstain_provenance': 1})

    def test_changed_provenance_and_constant_windows_abstain(self):
        for current, expected in ((observation(100,provenance=replace(P,calibration_id="new")),"compatible:abstain_provenance"),
                                   (observation(100,values=(45,)*4),"compatible:abstain_low_information")):
            result = audit_windows([observation(10),current],[Ref(10,0,0,1),Ref(100,0,0,1)],C)
            self.assertEqual(result["truth_like_label_by_magnetic_threshold"],{expected:1})

    def test_fixed_inclusive_rmse_and_radio_thresholds(self):
        rows = [observation(10,radios=frozenset({"a","b"})),
                observation(100,values=tuple(v+1.5 for v in PATTERN),radios=frozenset({"a"}))]
        result = audit_windows(rows,[Ref(10,0,0,1),Ref(100,0,0,1)],C)
        self.assertEqual(result["magnetic_pass_by_radio_gate"],{"compatible:pass":1})

    def test_candidate_endpoint_coverage_counts_both_and_missing_prior(self):
        rows = [observation(10),observation(100,status="candidate",old="w10"),
                observation(200,status="candidate",old="not-retained")]
        result = audit_windows(rows,[Ref(10,0,0,1),Ref(100,0,0,1)],C)
        coverage = result["emitted_candidate_endpoint_reference_coverage"]
        self.assertEqual(coverage["candidate_windows"],2)
        self.assertEqual(coverage["both_endpoints_near_reference"],1)
        self.assertEqual(coverage["prior_metadata_missing"],1)

    def test_no_coordinates_features_or_identifiers_are_returned(self):
        result = audit_windows([observation(10),observation(100)],[Ref(10,999,888,1),Ref(100,999,888,1)],C)
        text = repr(result)
        for forbidden in ("999", "888", "w100", "cal-mag", "magnitudes_ut"):
            self.assertNotIn(forbidden,text)

    def test_invalid_threshold_and_duplicate_window_id_fail(self):
        with self.assertRaises(ValueError):
            audit_windows([],[],C,tolerance_s=-1)
        with self.assertRaises(ValueError):
            audit_windows([observation(10),observation(10)],[],C)


if __name__ == "__main__":
    unittest.main()
