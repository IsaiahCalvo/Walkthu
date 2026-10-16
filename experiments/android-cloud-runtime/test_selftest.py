"""Authored UI/metadata fixtures ONLY. No APK, emulator or Android result is fabricated."""
import json
import unittest
from unittest.mock import patch
from xml.sax.saxutils import escape

from selftest import Snapshot, Evidence, WORKER_PREFIX, worker_status, collect

PACKAGE = 'com.kalvoe.walkthu.indoor'


def node(text='', *, package=PACKAGE, clickable=False, enabled=True, bounds='[10,20][110,60]', children=''):
    return ('<node text="' + escape(text, {'"': '&quot;'}) + '" package="' + package +
            '" content-desc="" clickable="' + str(clickable).lower() + '" enabled="' +
            str(enabled).lower() + '" bounds="' + bounds + '">' + children + '</node>')


def xml(*nodes):
    return '<?xml version="1.0"?><hierarchy>' + ''.join(nodes) + '</hierarchy>'


def diagnostic(**changes):
    value = dict(protocol='walkthu-cloud-worker-status/v2', phase='ready', reason='actual-frame-completed-unqualified',
                 generation=0, completedFrames=1, startupFramesNotAdmitted=2, startupImuRecordsUnknown=3,
                 nativeQualified=False, metricPose=None, kernelReadyObserved=True, lastConsumedDerivedGridRecords=3,
                 imuAbiCommandCount=None, captureGeneration=1, transportAckSuccesses=2, transportAckFailures=0, frameAckSuccesses=1, imuAckSuccesses=1, auxiliaryAckSuccesses=0,
                 transportAckScope='controller-instance-lifetime-all-channels')
    value.update(changes)
    return WORKER_PREFIX + json.dumps(value)


def snapshot(*nodes):
    return Snapshot(xml(node('Indoor cloud self-test'), *nodes), PACKAGE)


class ParserControls(unittest.TestCase):
    def test_no_title_never_yields_evidence(self):
        s = Snapshot(xml(node(diagnostic())), PACKAGE)
        self.assertEqual(Evidence().accept(s), {'capture': 'unknown', 'worker': 'unknown'})

    def test_missing_marker_and_process_only_are_unknown(self):
        for text in ('1234', 'Looking for a tracking signal.', 'Conditional camera signal active.', 'Events 1 · candidates 1 · losses 0'):
            with self.subTest(text=text):
                self.assertEqual(Evidence().accept(snapshot(node(text)))['worker'], 'unknown')

    def test_initialization_not_completed_result(self):
        for phase in ('waiting-host', 'waiting-model', 'initializing', 'ready'):
            with self.subTest(phase=phase):
                self.assertEqual(Evidence().accept(snapshot(node(diagnostic(phase=phase, completedFrames=0))))['worker'], 'unknown')

    def test_missing_handshake_grid_or_ack_remains_unknown(self):
        for changes in ({'kernelReadyObserved': False}, {'lastConsumedDerivedGridRecords': None},
                        {'lastConsumedDerivedGridRecords': 0}, {'transportAckSuccesses': None},
                        {'transportAckFailures': None}, {'frameAckSuccesses': None}, {'imuAckSuccesses': None},
                        {'frameAckSuccesses': 0}, {'imuAckSuccesses': 0},
                        {'captureGeneration': None}, {'generation': None}, {'phase': 'unavailable'}):
            with self.subTest(changes=changes):
                self.assertEqual(Evidence().accept(snapshot(node(diagnostic(**changes))))['worker'], 'unknown')

    def test_prestart_capture_generation_does_not_seal_active_scope(self):
        e = Evidence()
        self.assertEqual(e.accept(snapshot(node(diagnostic(captureGeneration=0, completedFrames=0, transportAckSuccesses=0, frameAckSuccesses=0, imuAckSuccesses=0))))['worker'], 'unknown')
        self.assertEqual(e.accept(snapshot(node(diagnostic())))['worker'], 'passed')
        with self.assertRaises(ValueError):
            e.accept(snapshot(node(diagnostic(captureGeneration=2))))

    def test_ack_failure_never_completed_success(self):
        self.assertEqual(Evidence().accept(snapshot(node(diagnostic(transportAckFailures=1))))['worker'], 'failed')

    def test_retirement_does_not_readmit_changed_generation(self):
        e = Evidence()
        e.accept(snapshot(node(diagnostic())))
        e.retire_worker()
        self.assertEqual(e.accept(snapshot(node(diagnostic(generation=1, completedFrames=0, phase='retired'))))['worker'], 'unknown')
        self.assertEqual(e.worker_previous['generation'], 0)

    def test_actual_failure_is_not_hidden_by_completed_count(self):
        self.assertEqual(Evidence().accept(snapshot(node(diagnostic(phase='failed'))))['worker'], 'failed')

    def test_primitive_marker_predicate_only_not_android_execution(self):
        # This validates the authored predicate, never a real app/ABI execution claim.
        self.assertEqual(Evidence().accept(snapshot(node(diagnostic())))['worker'], 'passed')

    def test_capture_all_channel_counts_alone_do_not_prove_frame_ack(self):
        for frame, ack, failure, expected in ((0, 0, 0, 'unknown'), (1, 0, 0, 'unknown'),
                                             (0, 1, 0, 'unknown'), (1, 1, 0, 'unknown'), (1, 1, 1, 'failed')):
            with self.subTest(frame=frame, ack=ack, failure=failure):
                label = f'Frames accepted {frame} · ACK successes (all channels) {ack} · failures {failure}'
                self.assertEqual(Evidence().accept(snapshot(node(label)))['capture'], expected)

    def test_capture_requires_frame_and_imu_ack_separately(self):
        total = node('Frames accepted 3 · ACK successes (all channels) 3 · failures 0')
        for frame, imu, expected in ((0, 3, 'unknown'), (3, 0, 'unknown'), (1, 2, 'passed')):
            channel = node(f'Frame ACK successes {frame} · IMU ACK successes {imu} · failures 0')
            self.assertEqual(Evidence().accept(snapshot(total, channel))['capture'], expected)

    def test_optional_auxiliary_ack_not_a_frame_imu_gate(self):
        self.assertEqual(Evidence().accept(snapshot(node(diagnostic(auxiliaryAckSuccesses=None))))['worker'], 'passed')
        with self.assertRaises(ValueError):
            worker_status(diagnostic(auxiliaryAckSuccesses=None, transportAckSuccesses=1))

    def test_channel_totals_must_be_consistent(self):
        for changes in ({'transportAckSuccesses': 1}, {'frameAckSuccesses': True}, {'imuAckSuccesses': -1}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                worker_status(diagnostic(**changes))
        with self.assertRaises(ValueError):
            snapshot(node('Frames accepted 1 · ACK successes (all channels) 1 · failures 0'),
                     node('Frame ACK successes 1 · IMU ACK successes 1 · failures 0'))

    def test_legacy_worker_marker_cannot_prove_channel_ack(self):
        value = json.loads(diagnostic()[len(WORKER_PREFIX):])
        value['protocol'] = 'walkthu-cloud-worker-status/v1'
        for key in ('frameAckSuccesses', 'imuAckSuccesses', 'auxiliaryAckSuccesses'):
            del value[key]
        legacy = WORKER_PREFIX + json.dumps(value)
        self.assertEqual(Evidence().accept(snapshot(node(legacy)))['worker'], 'unknown')

    def test_imu_or_aux_ack_alone_not_worker_frame_ack(self):
        for changes in ({'frameAckSuccesses': 0, 'imuAckSuccesses': 2},
                        {'frameAckSuccesses': 0, 'imuAckSuccesses': 0, 'auxiliaryAckSuccesses': 2}):
            self.assertEqual(Evidence().accept(snapshot(node(diagnostic(**changes))))['worker'], 'unknown')

    def test_channel_ack_rewind_rejected(self):
        e = Evidence()
        e.accept(snapshot(node(diagnostic())))
        with self.assertRaises(ValueError):
            e.accept(snapshot(node(diagnostic(frameAckSuccesses=0))))

    def test_actual_source_failure_with_no_ack_counter_is_failed(self):
        for text in ('failed · 0 features · 0 IMU samples received', 'denied · 0 features · 0 IMU samples received'):
            self.assertEqual(Evidence().accept(snapshot(node(text)))['capture'], 'failed')
        self.assertEqual(Evidence().accept(snapshot(node('Camera source'), node('failed')))['capture'], 'failed')

    def test_unavailable_native_source_is_unknown(self):
        self.assertEqual(Evidence().accept(snapshot(node('Indoor capture unavailable in this build')))['capture'], 'unknown')

    def test_foreign_package_ignored(self):
        s = snapshot(node(diagnostic(), package='other.app'))
        self.assertIsNone(s.worker)

    def test_duplicate_conflicting_diagnostics_rejected(self):
        with self.assertRaises(ValueError):
            snapshot(node(diagnostic()), node(diagnostic(completedFrames=2)))

    def test_bad_json_shape_types_authority_and_bounds_rejected(self):
        for changes in ({'completedFrames': True}, {'generation': -1}, {'completedFrames': 9007199254740991},
                        {'completedFrames': 1.1}, {'nativeQualified': True}, {'metricPose': 0},
                        {'phase': 'mounted'}, {'reason': 'x' * 257}, {'extra': 1}, {'imuAbiCommandCount': 1},
                        {'kernelReadyObserved': 1}, {'lastConsumedDerivedGridRecords': 65}, {'transportAckScope': 'frame-ACK-only'}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                worker_status(diagnostic(**changes))

    def test_duplicate_json_fields_rejected(self):
        with self.assertRaises(ValueError):
            worker_status(diagnostic().replace('"completedFrames": 1', '"completedFrames": 1,"completedFrames": 2'))

    def test_untrusted_xml_and_bounds(self):
        for text in ('<!DOCTYPE a><hierarchy/>', '<other/>', 'x' * (1024 * 1024 + 1), '<hierarchy>'):
            with self.subTest(text=text[:30]), self.assertRaises(Exception):
                Snapshot(text, PACKAGE)
        for bounds in ('[0,0][0,1]', '[-1,0][2,3]', '[0,0][20000,1]', 'missing'):
            with self.subTest(bounds=bounds), self.assertRaises(ValueError):
                snapshot(node('Start camera', clickable=True, bounds=bounds)).target('Start camera')

    def test_nearest_actual_clickable_ancestor(self):
        s = snapshot(node(clickable=True, children=node('Start camera')))
        self.assertEqual(s.target('Start camera'), (60, 40))

    def test_disabled_foreign_or_missing_target_never_tapped(self):
        for n in (node('Start camera', clickable=True, enabled=False), node('Start camera'),
                  node('Start camera', clickable=True, package='other.app')):
            self.assertIsNone(snapshot(n).target('Start camera'))

    def test_ambiguous_target_rejected(self):
        with self.assertRaises(ValueError):
            snapshot(node('Close', clickable=True), node('Close', clickable=True)).target('Close')

    def test_same_owner_text_and_label_not_two_targets(self):
        s = snapshot(node('Close', clickable=True, children=node('Close')))
        self.assertEqual(s.target('Close'), (60, 40))

    def test_worker_counter_or_generation_rewind_not_new_run(self):
        for changes in ({'completedFrames': 0}, {'generation': 1}, {'startupFramesNotAdmitted': 1}, {'startupImuRecordsUnknown': 2}):
            with self.subTest(changes=changes):
                e = Evidence()
                e.accept(snapshot(node(diagnostic())))
                with self.assertRaises(ValueError):
                    e.accept(snapshot(node(diagnostic(**changes))))

    def test_capture_counter_rewind(self):
        e = Evidence()
        e.accept(snapshot(node('Frames accepted 2 · ACK successes (all channels) 2 · failures 0')))
        with self.assertRaises(ValueError):
            e.accept(snapshot(node('Frames accepted 1 · ACK successes (all channels) 2 · failures 0')))

    def test_timeout_partial_collection_saved_unknown(self):
        saved = []
        def timeout(*_args, **_kwargs):
            raise TimeoutError('authored command deadline')
        with self.assertRaises(TimeoutError):
            collect(timeout, ['fixture-no-tools'], PACKAGE, saved.append)
        self.assertEqual(saved[-1]['status'], 'unknown')
        self.assertEqual(saved[-1]['worker'], 'unknown')
        self.assertEqual(saved[-1]['capture_ack'], 'unknown')

    def test_command_failure_saved_failed_not_android_result(self):
        saved = []
        def failed(*_args, **_kwargs):
            raise RuntimeError('authored adb failure')
        with self.assertRaises(RuntimeError):
            collect(failed, ['fixture-no-tools'], PACKAGE, saved.append)
        self.assertEqual(saved[-1]['status'], 'failed')
        self.assertEqual(saved[-1]['worker'], 'unknown')

    def test_observation_bound_not_process_success(self):
        saved, commands = [], []
        def fixture(argv, _label):
            commands.append(argv)
            return xml(node('Unknown screen')) if argv[-2] == 'cat' else ''
        with patch('selftest.time.sleep'), self.assertRaises(TimeoutError):
            collect(fixture, ['fixture-no-tools'], PACKAGE, saved.append)
        self.assertEqual(saved[-1]['snapshots'], 64)
        self.assertEqual(saved[-1]['status'], 'unknown')
        self.assertFalse(any('tap' in argv for argv in commands))


if __name__ == '__main__':
    unittest.main()
