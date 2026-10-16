import copy
import hashlib
import io
import json
import math
from pathlib import Path
import random
import tempfile
import unittest

from activity import ActivityEligibility
from acquire import verify
from replay import parse_rows, score_queries, summarize_counts, SPLITS


def event(index, xyz=None, **changes):
    result = dict(timestamp_ms=index*20, sample_index=index, source_clock="fixture-clock",
                  frame_id="fixture-device", epoch="fixture-epoch", acceleration_unit="g",
                  gravity_included=True, acceleration_g=[0, 0, 1] if xyz is None else xyz)
    result.update(changes)
    return result


def sinusoid(index):
    return [0, 0, 1 + 0.12*math.sin(2*math.pi*2*index/50)]


def run(function=sinusoid, count=250):
    candidate = ActivityEligibility()
    outputs = []
    for index in range(count):
        result = candidate.accept(event(index, function(index)))
        if result is not None:
            outputs.append(result)
    return candidate, outputs


class ActivityTests(unittest.TestCase):
    def test_exact_causal_startup_and_output_block_cadence(self):
        candidate = ActivityEligibility()
        emitted = []
        for index in range(200):
            output = candidate.accept(event(index, sinusoid(index)))
            if output is not None:
                emitted.append((index, output))
        self.assertEqual([index for index, _ in emitted], list(range(4, 200, 5)))
        self.assertTrue(all(output["state"] == "unknown" for _, output in emitted[:-1]))
        self.assertEqual(emitted[-1][1]["state"], "locomotion_candidate")
        self.assertEqual(emitted[-1][1]["source_provenance"]["timestamp_ms"], 3980)

    def test_output_retains_acceleration_units_and_gravity_contract(self):
        candidate, _ = run()
        provenance = candidate.estimate()["source_provenance"]
        self.assertEqual(provenance["acceleration_unit"], "g")
        self.assertIs(provenance["gravity_included"], True)
        invalid = candidate.accept(event(250, acceleration_unit="m/s2"))
        self.assertIsNone(invalid["source_provenance"])

    def test_rotation_invariance_and_no_heading_position_output(self):
        a, _ = run(lambda index: [sinusoid(index)[2], 0, 0])
        b, _ = run(lambda index: [0, -sinusoid(index)[2], 0])
        self.assertEqual(a.estimate(), b.estimate())
        self.assertIsNone(a.estimate()["walking_heading_rad"])
        self.assertIsNone(a.estimate()["position_m"])

    def test_periodic_hand_motion_is_identical_input_and_same_candidate(self):
        walking, _ = run()
        hand_shaking, _ = run()
        self.assertEqual(walking.estimate(), hand_shaking.estimate())
        self.assertEqual(hand_shaking.estimate()["state"], "locomotion_candidate")

    def test_stationary_and_ambiguous_nonperiodic_motion(self):
        stationary, _ = run(lambda _: [0, 0, 1])
        self.assertEqual(stationary.estimate()["state"], "stationary_candidate")
        rng = random.Random(42)
        irregular, _ = run(lambda _: [0, 0, 1 + rng.uniform(-0.7, 0.7)])
        self.assertEqual(irregular.estimate()["state"], "unknown")

    def test_future_input_does_not_rewrite_prefix_outputs_or_snapshots(self):
        candidate, prefix = run(count=200)
        saved = copy.deepcopy(prefix)
        for index in range(200, 600):
            candidate.accept(event(index, [1, 1, 1]))
        self.assertEqual(prefix, saved)
        self.assertEqual(saved, run(count=200)[1])
        prefix[-1]["source_provenance"]["epoch"] = "mutated"
        self.assertEqual(candidate.estimate()["source_provenance"]["epoch"], "fixture-epoch")

    def test_labels_are_not_candidate_inputs(self):
        a, b = ActivityEligibility(), ActivityEligibility()
        for index in range(200):
            packet = event(index, sinusoid(index))
            a.accept(dict(packet, label="walking"))
            b.accept(dict(packet, label="standing"))
        self.assertEqual(a.estimate(), b.estimate())

    def test_gaps_and_frame_clock_epoch_changes_clear_window(self):
        for changes in ({"timestamp_ms": 6000}, {"sample_index": 500},
                        {"frame_id": "new-frame"}, {"source_clock": "new-clock"}, {"epoch": "new-epoch"}):
            candidate, _ = run()
            candidate.accept(event(250, sinusoid(250), **changes))
            self.assertEqual(candidate.estimate()["state"], "unknown")
            self.assertEqual(len(candidate.blocks), 0)

    def test_invalid_provenance_units_samples_and_numeric_overflow_fail_unknown(self):
        for bad in (None, {}, event(250, acceleration_unit="m/s2"), event(250, source_clock=""),
                    event(250, gravity_included=False), event(250, [float("nan"), 0, 1]),
                    event(250, timestamp_ms=float("inf")), event(250, sample_index=True),
                    event(250, [1.7e308, 1.7e308, 1.7e308])):
            candidate, _ = run()
            result = candidate.accept(bad)
            self.assertEqual(result["state"], "unknown")
            self.assertEqual(len(candidate.blocks), 0)
            json.dumps(result, allow_nan=False)
        candidate, _ = run(lambda index: [0, 0, 1e153 if index % 10 < 5 else 2e153], count=200)
        self.assertEqual(candidate.estimate()["reason"], "numeric_overflow")

    def test_native_watermark_survives_malformed_reset(self):
        candidate, _ = run()
        candidate.accept(event(250, [float("nan"), 0, 1]))
        result = candidate.accept(event(5))
        self.assertEqual(result["reason"], "nonincreasing_source_time")
        self.assertEqual(len(candidate.pending), 0)

    def test_input_mutation_cannot_rewrite_recorded_magnitude(self):
        candidate = ActivityEligibility()
        packet = event(0)
        candidate.accept(packet)
        packet["acceleration_g"][2] = 999
        self.assertEqual(candidate.pending, [1])


class ParserScorerTests(unittest.TestCase):
    def test_parser_keeps_source_clock_and_label_separate_without_using_thigh(self):
        raw = io.StringIO("timestamp,back_x,back_y,back_z,thigh_x,thigh_y,thigh_z,label\n"
                          "2020-01-01 00:00:00.000,0,0,1,999,999,999,1\n"
                          "2020-01-01 00:00:00.020,0,0,1,999,999,999,6\n")
        parsed = list(parse_rows(raw, "fixture"))
        self.assertEqual(parsed[0][1], 1)
        self.assertNotIn("label", parsed[0][0])
        self.assertEqual(parsed[1][0]["timestamp_ms"], 20)
        self.assertEqual(parsed[0][0]["acceleration_g"], (0, 0, 1))
        self.assertEqual(parsed[0][0]["source_clock"], "harth-published-resampled-timestamp-relative")

    def test_malformed_rows_preserve_missing_time_acceleration_and_labels(self):
        raw = io.StringIO("timestamp,back_x,back_y,back_z,label\nbad-date,bad,0,1,bad-label\n")
        event_value, label = next(parse_rows(raw, "fixture"))
        self.assertIsNone(event_value["timestamp_ms"])
        self.assertIsNone(event_value["acceleration_g"])
        self.assertIsNone(label)
        with self.assertRaises(ValueError):
            list(parse_rows(io.StringIO("x,y\n1,2\n"), "fixture"))

    def test_splits_are_disjoint_and_match_declared_pilot(self):
        self.assertEqual(SPLITS["train"], ("S024", "S025"))
        self.assertEqual(SPLITS["test"], ("S026", "S027"))
        self.assertFalse(set(SPLITS["train"]) & set(SPLITS["test"]))

    def test_unknowns_remain_in_positive_denominator_and_boundary_guard_is_explicit(self):
        segments = [dict(label=1, start_ms=0, end_ms=10000, source_segment=1)]
        queries = [dict(timestamp_ms=t, state=state, segment_index=0) for t, state in
                   ((500, "locomotion_candidate"), (1000, "unknown"), (2000, "locomotion_candidate"))]
        scores = score_queries(queries, segments)
        metrics = summarize_counts(scores["counts"])
        self.assertEqual(scores["excluded"]["boundary"], 1)
        self.assertEqual(metrics["pedestrian_locomotion"]["support"], 2)
        self.assertEqual(metrics["pedestrian_locomotion"]["activation_rate"], 0.5)
        self.assertEqual(metrics["pedestrian_locomotion"]["unknown_rate"], 0.5)

    def test_onset_stop_lag_and_censored_misses_are_not_dropped(self):
        segments = [dict(label=6, start_ms=0, end_ms=5000, source_segment=1),
                    dict(label=1, start_ms=5020, end_ms=10000, source_segment=1),
                    dict(label=6, start_ms=10020, end_ms=16000, source_segment=1)]
        queries = [dict(timestamp_ms=6020, state="locomotion_candidate", segment_index=1),
                   dict(timestamp_ms=10020, state="unknown", segment_index=2)]
        scores = score_queries(queries, segments)
        self.assertEqual(scores["lags"], {"onset": [1.0], "stop": [0.0]})
        failed = score_queries([], segments)
        self.assertEqual(failed["misses"], {"onset": 1, "stop": 1})
        segments[1]["source_segment"] = 2
        self.assertEqual(score_queries([], segments)["misses"], {"onset": 0, "stop": 0})

    def test_git_blob_verification_rejects_corrupt_or_wrong_length_data(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "fixture.csv"
            data = b"fixture only\n"
            path.write_bytes(data)
            blob = hashlib.sha1(f"blob {len(data)}\0".encode()+data).hexdigest()
            self.assertEqual(verify(path, len(data), blob)["bytes"], len(data))
            with self.assertRaises(ValueError):
                verify(path, len(data)+1, blob)
            with self.assertRaises(ValueError):
                verify(path, len(data), "0"*40)


if __name__ == "__main__":
    unittest.main()
