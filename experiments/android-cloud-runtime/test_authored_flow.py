"""Authored parser controls, not evidence of an Android or Worker run."""
import json
import unittest

from authored_flow import PREFIX, parse, Evidence
from selftest import Snapshot
from test_selftest import node, xml, PACKAGE


def value(**changes):
    result = dict(protocol='walkthu-authored-original-flow-selftest/v1', phase='completed',
        reason='authored-software-only-no-position', currentCase='240x240', expectedFrames=4,
        completedFrames=4, casesCompleted=2, observations160First=12, observations160Second=12,
        observations240First=36, observations240Second=36, backendEmissions=4,
        frontendDisposals=2, backendDisposals=2, workerTerminationRequests=2, assetsStopped=2,
        maxJsHeartbeatGapMs=21.5, responsivenessRealm='react-native-js',
        qualification='authored-native-wire-software-only', numericalParity='failed',
        consumedNs160First='1000000000', consumedNs160Second='1050000000',
        consumedNs240First='1000000000', consumedNs240Second='1050000000',
        geometricVerification=None, nativeQualified=False, metricPose=None)
    result.update(changes)
    return result


def marker(**changes):
    return PREFIX + json.dumps(value(**changes))


class AuthoredFlowControls(unittest.TestCase):
    def test_full_scripted_collection_keeps_native_unknown_and_authored_separate(self):
        from test_original_flow import OriginalFlowControls
        OriginalFlowControls().run_fixture(route=True, authored_route=True)

    def test_requested_authored_route_missing_stays_unknown(self):
        from test_original_flow import OriginalFlowControls
        OriginalFlowControls().run_fixture(route=True, authored_route=False)

    def test_exact_positive_is_only_authored_wire(self):
        parsed = parse(marker())
        self.assertEqual(Evidence().accept(parsed), 'passed-authored-wire-only')
        self.assertEqual(parsed['numericalParity'], 'failed')
        self.assertFalse(parsed['nativeQualified'])
        self.assertIsNone(parsed['metricPose'])

    def test_absence_and_old_authored_marker_are_unknown(self):
        for text in ('', 'WALKTHU_AUTHORED_WORKER_V1 {}', 'WALKTHU_ORIGINAL_FLOW_STATUS {}'):
            self.assertIsNone(parse(text))
        self.assertEqual(Evidence().accept(None), 'unknown')

    def test_partial_and_failed_are_not_completed(self):
        self.assertEqual(Evidence().accept(parse(marker(phase='processing', completedFrames=1))), 'unknown')
        for phase in ('failed', 'cancelled'):
            self.assertEqual(Evidence().accept(parse(marker(phase=phase))), 'failed')

    def test_incomplete_counts_or_disposal_fail_closed(self):
        for key in ('completedFrames', 'backendEmissions', 'casesCompleted', 'frontendDisposals',
                    'backendDisposals', 'workerTerminationRequests', 'assetsStopped'):
            with self.subTest(key=key), self.assertRaises(ValueError):
                Evidence().accept(parse(marker(**{key: 0})))

    def test_observations_and_heartbeat_are_declared_controls(self):
        for change in ({'observations160First': None}, {'observations240Second': 35},
                       {'maxJsHeartbeatGapMs': 250.001}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                Evidence().accept(parse(marker(**change)))
        self.assertEqual(Evidence().accept(parse(marker(maxJsHeartbeatGapMs=250))), 'passed-authored-wire-only')

    def test_authority_cannot_be_promoted(self):
        for change in ({'nativeQualified': True}, {'metricPose': {}}, {'numericalParity': 'passed'},
                       {'geometricVerification': True}, {'qualification': 'acquired-camera'},
                       {'responsivenessRealm': 'android-camera'}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                parse(marker(**change))

    def test_strict_primitive_bounds_schema_duplicates(self):
        for change in ({'expectedFrames': True}, {'completedFrames': True}, {'casesCompleted': 3},
                       {'maxJsHeartbeatGapMs': float('nan')}, {'maxJsHeartbeatGapMs': True},
                       {'reason': 'private details with spaces'}, {'unexpected': 1}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                parse(marker(**change))
        with self.assertRaises(ValueError):
            parse(marker()[:-1] + ',"phase":"completed"}')

    def test_rewind_and_terminal_replacement_rejected(self):
        e = Evidence()
        e.accept(parse(marker(phase='processing', completedFrames=2, backendEmissions=2)))
        with self.assertRaises(ValueError):
            e.accept(parse(marker(phase='processing', completedFrames=1)))
        e = Evidence()
        e.accept(parse(marker()))
        with self.assertRaises(ValueError):
            e.accept(parse(marker(phase='processing')))

    def test_snapshot_is_distinct_from_native_and_old_authored(self):
        s = Snapshot(xml(node('Indoor cloud self-test'), node(marker())), PACKAGE)
        self.assertIsNone(s.worker)
        self.assertIsNone(s.authored)
        self.assertIsNone(s.original_flow)
        self.assertEqual(Evidence().accept(s.authored_flow), 'passed-authored-wire-only')

    def test_conflicting_same_scope_markers_rejected(self):
        with self.assertRaises(ValueError):
            Snapshot(xml(node('Indoor cloud self-test'), node(marker()),
                         node(marker(phase='failed'))), PACKAGE)

    def test_raw_authored_clocks_preserved_and_required_at_completion(self):
        parsed = parse(marker())
        self.assertEqual(parsed['consumedNs160First'], '1000000000')
        for change in ({'consumedNs160First': 1000000000}, {'consumedNs160Second': '01'},
                       {'consumedNs160Second': '-1'}, {'consumedNs160Second': '999999999'},
                       {'consumedNs160Second': '9223372036854775808'}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                parse(marker(**change))
        with self.assertRaises(ValueError):
            Evidence().accept(parse(marker(consumedNs240Second=None)))
