"""Authored parser/UI fixtures only, never evidence of Android execution."""
import json
import unittest
from unittest.mock import patch
from authored_flow import PREFIX as OLD_PREFIX
from generic_flow import PREFIX, parse, Evidence, expected_binding
from selftest import Snapshot, collect
from test_authored_flow import value as base_value
from test_selftest import node, xml, diagnostic, authored_diagnostic, PACKAGE

EXPECTED = expected_binding('a' * 64, 'b' * 64)


def value(**changes):
    result = dict(base_value(), protocol='walkthu-authored-generic-flow-selftest/v1',
                  qualification='authored-generic-native-wire-software-only',
                  sourceKind='authored-packets-only', acquiredSamples=0,
                  contextsCreated=2, contextFramesVerified=4, **EXPECTED)
    result.update(changes)
    return result


def marker(**changes):
    return PREFIX + json.dumps(value(**changes))


class GenericFlowControls(unittest.TestCase):
    def test_cli_declares_explicit_pair_without_enabling_old_lane(self):
        from run import parser
        args=parser().parse_args(['--authored-generic-flow-manifest-sha256','a'*64,'--authored-generic-flow-processing-sha256','b'*64])
        self.assertEqual(args.authored_generic_flow_manifest_sha256,'a'*64)
        self.assertFalse(args.authored_original_flow_selftest)

    def test_requested_generic_lane_without_apk_stops_before_tool_or_namespace_work(self):
        from run import main
        with patch('sys.argv',['run.py','--authored-generic-flow-manifest-sha256','a'*64,'--authored-generic-flow-processing-sha256','b'*64]), self.assertRaisesRegex(ValueError,'exact APK/activity'):
            main()

    def test_positive_scope_is_only_bound_authored_generic_wire(self):
        v = parse(marker())
        self.assertEqual(len(v), 37)
        self.assertEqual(Evidence(EXPECTED).accept(v), 'passed-authored-generic-wire-only')
        self.assertEqual(v['acquiredSamples'], 0)
        self.assertFalse(v['nativeQualified'])
        self.assertIsNone(v['metricPose'])

    def test_old659_or_native_markers_never_substitute(self):
        for prefix in (OLD_PREFIX, 'WALKTHU_WORKER_STATUS ', 'WALKTHU_ORIGINAL_FLOW_STATUS '):
            self.assertIsNone(parse(prefix + json.dumps(value())))
        self.assertEqual(Evidence(EXPECTED).accept(None), 'unknown')

    def test_explicit_inspected_binding_required(self):
        for binding in ({}, None, dict(EXPECTED, backendSha256='0' * 64)):
            with self.subTest(binding=binding), self.assertRaises(ValueError):
                Evidence(binding)
        for k in ('assetManifestSha256', 'processingImplementationSha256'):
            with self.subTest(k=k), self.assertRaises(ValueError):
                Evidence(EXPECTED).accept(parse(marker(**{k: '0' * 64})))

    def test_context_completion_and_disposal_cannot_be_invented(self):
        for changes in ({'contextsCreated': 1}, {'contextsCreated': 0},
                        {'contextFramesVerified': 3}, {'frontendDisposals': 1},
                        {'backendDisposals': 1}, {'workerTerminationRequests': 1},
                        {'assetsStopped': 1}, {'maxJsHeartbeatGapMs': 250.001}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                Evidence(EXPECTED).accept(parse(marker(**changes)))

    def test_strict_scope_schema_and_primitives(self):
        for changes in ({'sourceKind': 'acquired-camera'}, {'acquiredSamples': True},
                        {'acquiredSamples': 1}, {'contextsCreated': True},
                        {'contextsCreated': 3}, {'contextFramesVerified': 5},
                        {'backendSha256': '0' * 64}, {'assetManifestSha256': None},
                        {'nativeQualified': True}, {'metricPose': {}},
                        {'numericalParity': 'passed'}, {'unscoped': 1}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                parse(marker(**changes))
        with self.assertRaises(ValueError):
            parse(marker()[:-1] + ',"contextsCreated":2}')

    def test_unknown_before_any_observation_keeps_all_bindings_null(self):
        v = value(phase='idle', completedFrames=0, backendEmissions=0, casesCompleted=0,
                  contextsCreated=0, contextFramesVerified=0,
                  **{k: None for k in EXPECTED})
        self.assertEqual(Evidence(EXPECTED).accept(parse(PREFIX + json.dumps(v))), 'unknown')

    def test_context_count_and_manifest_rewind_reject(self):
        e = Evidence(EXPECTED)
        e.accept(parse(marker(phase='processing', completedFrames=2, backendEmissions=2,
                              contextFramesVerified=2, contextsCreated=1, casesCompleted=1)))
        for changes in ({'contextsCreated': 0, 'casesCompleted': 0},
                        {'assetManifestSha256': None, 'frontendSha256': None,
                         'backendSha256': None, 'backendHostSha256': None,
                         'softwareQualificationReceiptSha256': None,
                         'processingImplementationSha256': None}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                e.accept(parse(marker(phase='processing', completedFrames=2, backendEmissions=2,
                                      contextFramesVerified=2, **changes)))

    def test_terminal_context_metadata_cannot_change(self):
        e=Evidence(EXPECTED)
        e.accept(parse(marker(phase='failed', contextsCreated=1, casesCompleted=1)))
        with self.assertRaises(ValueError):
            e.accept(parse(marker(phase='failed', contextsCreated=2, casesCompleted=1)))

    def test_foreign_missing_conflicting_snapshot_scope(self):
        s = Snapshot(xml(node('Indoor cloud self-test'), node(marker(), package='other.app')), PACKAGE)
        self.assertIsNone(s.generic_flow)
        with self.assertRaises(ValueError):
            Snapshot(xml(node(marker()), node(marker(phase='failed'))), PACKAGE)

    def test_separate_collection_continues_after_native_model_unknown(self):
        self.run_fixture(True)

    def test_missing_menu_route_keeps_generic_unknown(self):
        self.run_fixture(False)

    def run_fixture(self, route):
        button = lambda text: node(text, clickable=True)
        title = node('Indoor cloud self-test')
        menu = xml(title, button('Open capture diagnostics'), button('Open offline Basalt'),
                   button('Run authored Worker check'),
                   *([button('Run authored generic Worker check')] if route else []))
        capture = (node('Frames accepted 2 · ACK successes (all channels) 2 · failures 0'),
                   node('Frame ACK successes 1 · IMU ACK successes 1 · failures 0'))
        pages = [menu, xml(title, button('Start sources'), button('Close')),
                 xml(title, *capture, button('Stop sources'), button('Close')),
                 xml(title, *capture, button('Start sources'), button('Close')), menu,
                 xml(title, button('☐ Use experimental camera tracking'), button('Close')),
                 xml(title, node(diagnostic(phase='waiting-host', completedFrames=0,
                     kernelReadyObserved=False, captureGeneration=0)), button('Start camera'), button('Close')),
                 xml(title, node(diagnostic(phase='waiting-model', completedFrames=0,
                     kernelReadyObserved=False)), button('Stop camera'), button('Close')),
                 xml(title, button('☐ Use experimental camera tracking'), button('Close')), menu,
                 xml(title, node(authored_diagnostic()), button('Close')), menu]
        if route:
            pages += [xml(title, node(marker()), button('Close')), menu]
        iterator = iter(pages)
        def command(argv, _label):
            return next(iterator) if 'exec-out' in argv else ''
        with patch('selftest.time.sleep'):
            result = collect(command, ['authored-UI-fixture-only'], PACKAGE, lambda _: None,
                             generic_binding=EXPECTED)
        self.assertEqual(result['protocol'], 'walkthu-cloud-selftest-collection/v6')
        self.assertEqual(result['authored_generic_flow'], 'passed-authored-generic-wire-only' if route else 'unknown')
        self.assertEqual(result['worker'], 'unknown')
        self.assertEqual(result['authored_worker'], 'passed')
        self.assertEqual(result['status'], 'completed-with-unknown')
        self.assertFalse(result['native_qualified'])
        with self.assertRaises(StopIteration):
            next(iterator)


if __name__ == '__main__':
    unittest.main()
