# SPDX-License-Identifier: MIT
"""Authored timing/ambiguity controls; no actual Go camera or recording replay."""
import copy
import json
import math
import unittest

from lag_hypothesis import score_offsets

V = {'id': 'authored-visual-receipt', 'epoch': 'v1', 'unit': 's', 'semantics': 'receipt-only', 'frameEpoch': 'vf1'}
G = {'id': 'authored-gyro-source', 'epoch': 'g1', 'unit': 's', 'semantics': 'source-reported', 'frameEpoch': 'gf1'}
R = {'id': 'authored-common-host-observation', 'epoch': 'r1', 'unit': 'ms', 'semantics': 'receipt-only'}
GRID = [i / 100 for i in range(-10, 11)]


def rate(t):
    return 1 + 2 * math.exp(-((t - .32) / .09) ** 2) + 1.3 * math.exp(-((t - .82) / .16) ** 2) + 3 * math.exp(-((t - 1.3) / .07) ** 2)


def fixture():
    g = [{'time': i / 100, 'speedRadS': rate(i / 100), 'receivedMs': i * 10, 'epoch': 'g1', 'frameEpoch': 'gf1', 'receiptEpoch': 'r1'} for i in range(181)]
    v = [{'time': i / 100, 'speedRadS': rate(i / 100 + .07), 'receivedMs': i * 10 + 200, 'epoch': 'v1', 'frameEpoch': 'vf1', 'receiptEpoch': 'r1'} for i in range(20, 141, 2)]
    return v, g


def run(v, g, **kw):
    args = dict(visual_clock=V, gyro_clock=G, receipt_clock=R, query_receipt_ms=5000, offsets_s=GRID, visual_dependency='camera-only')
    args.update(kw)
    return score_offsets(v, g, **args)


class LagHypothesisControls(unittest.TestCase):
    def test_known_authored_lag_is_only_a_hypothesis(self):
        r = run(*fixture())
        self.assertEqual(r['state'], 'hypothesis-only')
        self.assertEqual(r['bestOffsetsS'], [.07])
        self.assertIsNone(r['captureToImuMapping'])
        self.assertIsNone(r['acquisitionErrorBoundS'])
        self.assertFalse(r['nativeQualified'])
        self.assertIsNone(r['physicalPose'])
        self.assertIsNone(r['walkingHeading'])

    def test_future_received_samples_do_not_rewrite_prefix(self):
        v, g = fixture()
        before = run(v, g)
        v += [{'time': 999, 'speedRadS': float('nan'), 'receivedMs': 6000, 'epoch': 'future', 'receiptEpoch': 'r1'}]
        g += [{'time': -999, 'speedRadS': float('nan'), 'receivedMs': 6000, 'epoch': 'future', 'receiptEpoch': 'r1'}]
        self.assertEqual(before, run(v, g))

    def test_unreceived_bracket_cannot_fill_historical_query(self):
        v, g = fixture()
        for row in g:
            row['receivedMs'] += 10000
        self.assertEqual(run(v, g)['state'], 'unknown')
        self.assertEqual(run(v, g)['pairCount'], 0)

    def test_stationary_or_frozen_image_rates_are_unidentifiable(self):
        v, g = fixture()
        for row in v:
            row['speedRadS'] = 0
        self.assertEqual(run(v, g)['reason'], 'unexcited-visual-rate')

    def test_constant_gyro_rate_is_unidentifiable(self):
        v, g = fixture()
        for row in g:
            row['speedRadS'] = 1
        self.assertEqual(run(v, g)['reason'], 'unexcited-gyro-rate')

    def test_periodic_motion_has_multiple_indistinguishable_lags(self):
        v, g = fixture()
        for row in v + g:
            row['speedRadS'] = 2 + math.sin(2 * math.pi * row['time'] / .2)
        r = run(v, g, offsets_s=[-.2, 0, .2])
        self.assertEqual(r['reason'], 'ambiguous-score-peaks')
        self.assertEqual(r['bestOffsetsS'], [-.2, 0, .2])

    def test_unknown_clock_origin_is_not_subtracted_away(self):
        v, g = fixture()
        for row in v:
            row['time'] += 100000
        r = run(v, g)
        self.assertEqual(r['state'], 'unknown')
        self.assertEqual(r['pairCount'], 0)

    def test_offsets_share_exactly_the_same_visual_rows(self):
        r = run(*fixture())
        self.assertEqual(r['pairCount'], 61)
        self.assertEqual(len(r['scores']), len(GRID))

    def test_circular_vio_rotation_rejected(self):
        self.assertEqual(run(*fixture(), visual_dependency='gyro-fused-vio')['state'], 'failed')

    def test_gap_cannot_be_hidden_by_interpolation(self):
        g = [{'time': i / 5, 'speedRadS': rate(i / 5), 'receivedMs': i * 200, 'epoch': 'g1', 'frameEpoch': 'gf1', 'receiptEpoch': 'r1'} for i in range(10)]
        v = [{'time': i / 5 + .05, 'speedRadS': rate(i / 5), 'receivedMs': i * 200 + 50, 'epoch': 'v1', 'frameEpoch': 'vf1', 'receiptEpoch': 'r1'} for i in range(9)]
        self.assertEqual(run(v, g, offsets_s=[0])['pairCount'], 0)

    def test_source_rollback_and_epoch_change_preserved(self):
        v, g = fixture()
        g[2]['time'] = g[0]['time']
        self.assertEqual(run(v, g)['state'], 'unknown')
        v, g = fixture()
        g[2]['epoch'] = 'different'
        self.assertEqual(run(v, g)['reason'], 'mixed-source-epoch')

    def test_receipt_domain_and_frame_change_not_hidden_by_numbers(self):
        v, g = fixture()
        g[2]['receiptEpoch'] = 'different-host-clock'
        self.assertEqual(run(v, g)['reason'], 'incomparable-receipt-clock')
        v, g = fixture()
        v[2]['frameEpoch'] = 'different-optical-model'
        self.assertEqual(run(v, g)['reason'], 'changed-source-frame')

    def test_raw_units_and_mutation_ownership(self):
        v, g = fixture()
        before = copy.deepcopy((v, g))
        original = run(v, g)
        self.assertEqual((v, g), before)
        for row in v:
            row['time'] *= 1000
        converted = run(v, g, visual_clock={**V, 'unit': 'ms'})
        self.assertEqual(original['bestOffsetsS'], converted['bestOffsetsS'])
        original['visualClock']['epoch'] = 'mutated'
        self.assertEqual(V['epoch'], 'v1')
        self.assertEqual(g, before[1])

    def test_variable_latency_never_gains_an_error_bound(self):
        v, g = fixture()
        for i, row in enumerate(v):
            row['speedRadS'] = rate(row['time'] + .07 + (.04 if i % 2 else -.04))
        r = run(v, g)
        self.assertIsNone(r['captureToImuMapping'])
        self.assertIsNone(r['acquisitionErrorBoundS'])
        self.assertFalse(r['nativeQualified'])

    def test_invalid_or_overflow_input_never_leaves_nonfinite_json(self):
        for kwargs in ({'query_receipt_ms': float('nan')}, {'offsets_s': [float('inf')]}, {'offsets_s': [0, 0]}, {'min_pairs': True}):
            r = run(*fixture(), **kwargs)
            self.assertEqual(r['state'], 'failed')
            json.dumps(r, allow_nan=False)
        v, g = fixture()
        v = [{'time': 1e308, 'speedRadS': 1, 'receivedMs': 1, 'epoch': 'v1', 'frameEpoch': 'vf1', 'receiptEpoch': 'r1'}]
        self.assertEqual(run(v, g, offsets_s=[1e308])['state'], 'failed')

    def test_bounded_storage_and_partial_unknown(self):
        v, g = fixture()
        self.assertEqual(run(v * 10, g)['state'], 'failed')
        self.assertEqual(run([], [])['state'], 'unknown')


if __name__ == '__main__':
    unittest.main()
