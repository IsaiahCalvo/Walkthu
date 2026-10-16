"""Authored source transformation controls; no compiler/target execution."""
import hashlib
from pathlib import Path
import tempfile
import unittest
import prepare


class PreparationControls(unittest.TestCase):
    def test_actual_pinned_source_exactly_reconstructs_after_stripping_additions(self):
        raw=prepare.BASE.read_bytes(); self.assertEqual(hashlib.sha256(raw).hexdigest(),prepare.BASE_SHA)
        helper=(Path(__file__).parent/'residual_observer.inc').read_text()
        output=prepare.instrument(raw.decode(),helper); restored=output
        for before,after in reversed(prepare.additions(helper)): restored=restored.replace(after,before,1)
        self.assertEqual(restored.encode(),raw)

    def test_ambiguous_source_anchor_is_not_silently_patched(self):
        with self.assertRaises(ValueError): prepare.instrument('namespace basalt {\nnamespace basalt {','')

    def test_actual_reactor_reconstructs_without_any_old_field_or_gate_change(self):
        raw=prepare.REACTOR.read_bytes(); self.assertEqual(hashlib.sha256(raw).hexdigest(),prepare.REACTOR_SHA)
        output=prepare.apply_additions(raw.decode(),prepare.reactor_additions()); restored=output
        for before,after in reversed(prepare.reactor_additions()): restored=restored.replace(after,before,1)
        self.assertEqual(restored.encode(),raw)
        self.assertLess(output.index('register_actual_engine('),output.index('session->estimator->initialize('))
        self.assertLess(output.index('retire_actual_engine('),output.index('current.reset();'))

    def test_optional_transport_overflow_cannot_turn_into_backend_support_gate(self):
        helper=(Path(__file__).parent/'residual_integration.h').read_text()
        self.assertIn('value.dump().size()>256*1024',helper)
        self.assertNotIn('throw ',helper); self.assertNotIn('require(',helper)
        self.assertIn('#define WALKTHU_GEOMETRIC_CALIBRATION_SHA256 ""',helper)
        self.assertIn('record_fault(); return nullptr;',helper)

    def test_base_view_bypasses_private_using_without_changing_class_header(self):
        helper=(Path(__file__).parent/'residual_observer.inc').read_text()
        additions='\n'.join(after for _,after in prepare.additions(helper))
        self.assertEqual(additions.count('static_cast<const BundleAdjustmentBase<Scalar>&>(*this)'),2)
        self.assertNotIn('filterOutliers(',additions)
        self.assertNotIn('lmdb.add',helper); self.assertNotIn('getPoseLin(',helper)

    def test_external_prepare_refuses_any_worktree_or_symlink_ancestor(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory); (root/'.git').write_text('authored worktree marker')
            with self.assertRaises(ValueError): prepare.prepare(root/'must-not-exist')
            self.assertFalse((root/'must-not-exist').exists())


if __name__=='__main__': unittest.main()
