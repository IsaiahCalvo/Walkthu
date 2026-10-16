"""MIT. Authored mechanical/source controls; no compiler or estimator invocation."""
import hashlib
import unittest
from prepare import derive, derive_host, PORT, PINS, HOST, HOST_SHA


class SourceControls(unittest.TestCase):
    def setUp(self):
        self.reactor = (PORT / 'reactor.cpp').read_text()
        self.residual = (PORT / 'residual_integration.h').read_text()

    def test_exact_existing_input_closure(self):
        for name, expected in PINS.items():
            self.assertEqual(hashlib.sha256((PORT / name).read_bytes()).hexdigest(), expected)
        self.assertEqual(hashlib.sha256(HOST.read_bytes()).hexdigest(), HOST_SHA)

    def test_complete_reverse_replacements_restore_both_sources(self):
        reactor, residual, changes = derive(self.reactor, self.residual)
        for name, old, new in reversed(changes):
            if name in {'remove-fixed-model-macros','explicit-context-argument','remove-fixed-context'}:
                self.assertEqual(residual.count(new), 1)
                residual = residual.replace(new, old, 1)
            else:
                self.assertEqual(reactor.count(new), 1)
                reactor = reactor.replace(new, old, 1)
        self.assertEqual(reactor, self.reactor)
        self.assertEqual(residual, self.residual)

    def test_no_tumvi_constant_fallback_or_packet_model_field(self):
        reactor, residual, _ = derive(self.reactor, self.residual)
        self.assertNotIn('WALKTHU_GEOMETRIC_CALIBRATION_SHA256', reactor + residual)
        self.assertNotIn('WALKTHU_GEOMETRIC_CONFIG_SHA256', reactor + residual)
        self.assertIn('walkthu_generic::load(parse, session->scope)', reactor)
        self.assertIn('generic-requires-fresh-module-instance', reactor)
        self.assertIn('if (action == "create") keys.insert({"mode", "source_clock", "clock_epoch", "frame_epoch", "qualification"});', reactor)

    def test_anchor_drift_or_duplicate_is_rejected(self):
        for changed in [self.reactor.replace('  Json scope;', '  Json other;'), self.reactor + '\n  Json scope;']:
            with self.assertRaises(ValueError):
                derive(changed, self.residual)

    def test_original_numeric_and_lifecycle_calls_remain_exact(self):
        reactor, _, _ = derive(self.reactor, self.residual)
        for anchor in [
            '    session->estimator = std::make_unique<Estimator>(Eigen::Vector3d(0, 0, -9.81), session->calibration, config);',
            '    session->estimator->initialize(Eigen::Vector3d::Zero(), Eigen::Vector3d::Zero());',
            '    const auto status = current->estimator->ingestIncrementalImu(data);',
            '    require(walkthu_continuity::collector().start(session->estimator.get()), "continuity-registration-failed");',
            '    auto continuity_retirement = walkthu_continuity::collector().retirement(current->estimator.get());',
        ]:
            self.assertEqual(self.reactor.count(anchor), 1)
            self.assertEqual(reactor.count(anchor), 1)

    def test_host_exact_three_changes_preserve_readonly_files_and_all_abi_math(self):
        original = HOST.read_text()
        host, changes = derive_host(original)
        self.assertEqual(len(changes),3)
        self.assertIn('Object.keys(files).length !== 3',host)
        self.assertIn('checkedSize(bytes.byteLength, 8192)',host)
        self.assertEqual(host.count('new BoundedFile(bytes, { readonly: true })'),1)
        for old,new in reversed(changes):
            host = host.replace(new,old)
        self.assertEqual(host,original)


if __name__ == '__main__':
    unittest.main()
