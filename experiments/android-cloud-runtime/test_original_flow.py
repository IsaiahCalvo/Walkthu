"""Authored parsing/UI transport controls, never Android/Worker/camera success evidence."""
import json
import unittest
from unittest.mock import patch

from selftest import ORIGINAL_FLOW_PREFIX, OriginalFlowEvidence, original_flow_status, collect
from test_selftest import node, xml, snapshot, diagnostic, authored_diagnostic, PACKAGE


def marker(**changes):
    value = dict(protocol='walkthu-cloud-original-flow-status/v1', phase='ready',
        reason='actual-frame-completed-unqualified', generation=1, completedFrames=1,
        observations=0, kernelReadyObserved=True, lastConsumedDerivedGridRecords=3,
        startupFramesNotAdmitted=0, startupImuRecordsUnknown=0, retirements=0,
        captureCounterScope='controller-instance-lifetime', captureGeneration=1,
        transportAckSuccesses=2, transportAckFailures=0, frameAckSuccesses=1,
        imuAckSuccesses=1, auxiliaryAckSuccesses=0, nativeQualified=False, metricPose=None)
    value.update(changes)
    return ORIGINAL_FLOW_PREFIX + json.dumps(value)


class OriginalFlowControls(unittest.TestCase):
    def test_exact_twenty_fields_and_zero_observations_do_not_mean_pose(self):
        value = original_flow_status(marker())
        self.assertEqual(len(value), 20)
        self.assertEqual(OriginalFlowEvidence().accept(snapshot(node(marker()))), 'passed')
        self.assertEqual(value['observations'], 0)
        self.assertFalse(value['nativeQualified'])
        self.assertIsNone(value['metricPose'])

    def test_total_or_imu_ack_cannot_substitute_for_frame_ack(self):
        for changes in ({'frameAckSuccesses': 0, 'imuAckSuccesses': 2},
                        {'frameAckSuccesses': 2, 'imuAckSuccesses': 0},
                        {'lastConsumedDerivedGridRecords': None}, {'kernelReadyObserved': False},
                        {'completedFrames': 0}):
            with self.subTest(changes=changes):
                self.assertEqual(OriginalFlowEvidence().accept(snapshot(node(marker(**changes)))), 'pending')

    def test_missing_model_and_assets_remain_unknown(self):
        self.assertEqual(OriginalFlowEvidence().accept(snapshot(node(marker(
            phase='waiting-model', completedFrames=0, startupFramesNotAdmitted=2,
            kernelReadyObserved=False, lastConsumedDerivedGridRecords=None)))), 'unknown-model')
        self.assertEqual(OriginalFlowEvidence().accept(snapshot(node(marker(phase='unavailable',
            kernelReadyObserved=False)))), 'unknown-unavailable')

    def test_primitive_authority_types_schema_scope_and_bounds_fail_closed(self):
        for changes in ({'nativeQualified': True}, {'metricPose': {}}, {'generation': True},
                        {'completedFrames': None}, {'observations': 513}, {'observations': float('nan')},
                        {'lastConsumedDerivedGridRecords': 65}, {'retirements': -1}, {'retirements': True},
                        {'captureCounterScope': None}, {'auxiliaryAckSuccesses': None},
                        {'transportAckSuccesses': 3}, {'phase': 'tracking-physically'},
                        {'reason': 'x' * 97}, {'extra': 1}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                original_flow_status(marker(**changes))
        with self.assertRaises(ValueError):
            original_flow_status(marker().replace('"completedFrames": 1', '"completedFrames": 0,"completedFrames": 1'))

    def test_one_initial_generation_transition_then_rewind_or_scope_change_rejected(self):
        evidence = OriginalFlowEvidence()
        self.assertEqual(evidence.accept(snapshot(node(marker(generation=0, captureGeneration=0,
            phase='waiting-model', completedFrames=0, kernelReadyObserved=False)))), 'pending')
        self.assertEqual(evidence.accept(snapshot(node(marker()))), 'passed')
        for changes in ({'generation': 2}, {'captureGeneration': 2}, {'completedFrames': 0},
                        {'imuAckSuccesses': 0, 'transportAckSuccesses': 1}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                evidence.accept(snapshot(node(marker(**changes))))

    def test_actual_failure_retirement_and_frame_ack_failure_not_hidden(self):
        for changes in ({'phase': 'failed'}, {'phase': 'retiring'}, {'retirements': 1},
                        {'transportAckFailures': 1}):
            with self.subTest(changes=changes):
                self.assertEqual(OriginalFlowEvidence().accept(snapshot(node(marker(**changes)))), 'failed')
        self.assertEqual(OriginalFlowEvidence().accept(snapshot(node('Camera source'), node('failed'))), 'failed')

    def test_foreign_missing_and_ambiguous_marker_are_not_transport_proof(self):
        self.assertEqual(OriginalFlowEvidence().accept(snapshot(node(marker(), package='other.app'))), 'pending')
        self.assertEqual(OriginalFlowEvidence().accept(snapshot()), 'pending')
        with self.assertRaises(ValueError):
            snapshot(node(marker()), node(marker(completedFrames=2)))

    def test_optional_route_keeps_acquired_unknown_and_authored_independent(self):
        self.run_fixture(route=True)

    def test_requested_missing_new_route_stays_unknown(self):
        self.run_fixture(route=False)

    def test_failed_acquired_routes_still_collect_both_separate_authored_routes(self):
        self.run_fixture(route=True, authored_route=True, failed_routes=True)

    def run_fixture(self, route, authored_route=None, failed_routes=False):
        button = lambda text: node(text, clickable=True)
        title = node('Indoor cloud self-test')
        menu = xml(title, button('Open capture diagnostics'), button('Open offline Basalt'),
            button('Run authored Worker check'), *([button('Experimental camera tracking')] if route else []),
            *([button('Run authored OriginalFlow check')] if authored_route else []))
        capture = (node('Frames accepted 2 · ACK successes (all channels) 2 · failures 0'),
                   node('Frame ACK successes 1 · IMU ACK successes 1 · failures 0'))
        pages = [menu, xml(title, button('Start sources'), button('Close')),
            xml(title, *capture, button('Stop sources'), button('Close')),
            xml(title, *capture, button('Start sources'), button('Close')), menu,
            xml(title, button('☐ Use experimental camera tracking'), button('Close')),
            xml(title, node(diagnostic(phase='waiting-host', completedFrames=0,
                kernelReadyObserved=False, captureGeneration=0)), button('Start camera'), button('Close')),
            xml(title, node(diagnostic(phase='failed' if failed_routes else 'waiting-model', completedFrames=0,
                kernelReadyObserved=False)), button('Stop camera'), button('Close')),
            xml(title, button('☐ Use experimental camera tracking'), button('Close')), menu,
            xml(title, node(authored_diagnostic()), button('Close')), menu]
        if route:
            pages += [xml(title, button('☐ Use experimental camera tracking'), button('Close')),
                xml(title, node(marker(phase='waiting-model', generation=0, captureGeneration=0,
                    completedFrames=0, kernelReadyObserved=False)), button('Start camera'), button('Close')),
                xml(title, node(marker(phase='failed' if failed_routes else 'ready')), button('Stop camera'), button('Close')),
                xml(title, node(marker(phase='retired', retirements=1, kernelReadyObserved=False,
                    lastConsumedDerivedGridRecords=None)), button('☐ Use experimental camera tracking'), button('Close')), menu]
        if authored_route:
            from test_authored_flow import marker as authored_flow_marker
            pages += [xml(title, node(authored_flow_marker()), button('Close')), menu]
        iterator = iter(pages)
        def fixture(argv, _label):
            return next(iterator) if 'exec-out' in argv else ''
        with patch('selftest.time.sleep'):
            result = collect(fixture, ['authored-UI-transport-only'], PACKAGE, lambda _: None,
                             include_original_flow=True, include_authored_original_flow=authored_route is not None)
        self.assertEqual(result['protocol'], 'walkthu-cloud-selftest-collection/v5' if authored_route is not None else 'walkthu-cloud-selftest-collection/v4')
        if authored_route is not None:
            self.assertEqual(result['authored_original_flow'], 'passed-authored-wire-only' if authored_route else 'unknown')
            self.assertEqual(result['authored_original_flow_outcome'], 'passed-authored-wire-only' if authored_route else 'unknown-route-not-present')
        self.assertEqual(result['worker'], 'failed' if failed_routes else 'unknown')
        self.assertEqual(result['authored_worker'], 'passed')
        self.assertEqual(result['original_flow'], ('failed' if failed_routes else 'passed') if route else 'unknown')
        self.assertEqual(result['original_flow_outcome'], ('failed' if failed_routes else 'passed') if route else 'unknown-route-not-present')
        self.assertEqual(result['status'], 'failed' if failed_routes else 'completed-with-unknown')
        self.assertFalse(result['native_qualified'])
        self.assertIsNone(result['physical_accuracy'])
        with self.assertRaises(StopIteration):
            next(iterator)


if __name__ == '__main__':
    unittest.main()
