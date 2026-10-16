"""MIT source controls; execute only after the parent releases the controls lease."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('postbuild_artifact_authority', Path(__file__).with_name('postbuild_admission.py'))
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)


class PostbuildSourceControls(unittest.TestCase):
    def failures(self):
        return ({'passed': False, 'status': 'failed', 'steps': [{'wall_s': 176.672619516, 'exit_code': 124}]},
                {'passed': False, 'status': 'failed', 'child': {'exit_code': 0}, 'inclusive_wall_s': 137.044632152})

    def artifact_and_audit(self):
        artifacts = {'binaries_sha256': {t: 'actual-after-compile' for t in runner.stage.TARGETS},
                     'actual_current_dependencies_sha256': {'actual-dependency': 'actual-after-compile'}}
        audit = {'schema': 'walkthu-basalt-frontend-independent-postbuild-artifacts-v1',
                 'passed': True, 'authority': runner.AUTHORITY, 'historically_fully_preattested_build': False,
                 'artifact_manifest_sha256': 'manifest', 'postbuild_method_source_freeze_sha256': 'method',
                 'binaries_sha256': dict(artifacts['binaries_sha256']),
                 'actual_current_dependencies_sha256': dict(artifacts['actual_current_dependencies_sha256']),
                 'source_and_failed_history_pins_unchanged': True, 'native_qualified_positions': 0}
        return artifacts, audit

    def test_both_failures_remain_failed_and_history_is_charged(self):
        native, continuation = self.failures()
        history = runner.require_failure_history(native, continuation)
        self.assertAlmostEqual(history['charged_historical_wall_s'], 313.717251668)
        for changed in [dict(continuation, passed=True), dict(continuation, status='passed')]:
            with self.assertRaises(ValueError):
                runner.require_failure_history(native, changed)

    def test_system_TBB_is_new_supplement_not_cached_library(self):
        self.assertEqual(runner.classify_dependency(runner.SYSTEM_TBB, runner.SYSTEM_TBB_SHA, {}, set()),
                         'genuinely-not-predeclared-postcompilation-runtime-supplement')
        with self.assertRaises(ValueError):
            runner.classify_dependency(runner.SYSTEM_TBB, 'different-system-TBB-bytes', {}, set())

    def test_preserved_cache_object_is_a_genuine_pre_pin(self):
        with tempfile.TemporaryDirectory() as directory:
            obj = Path(directory) / 'scalar-fast-object.o'
            obj.write_bytes(b'authored metadata-only object stand-in')
            known = {str(obj.resolve()): runner.sha(obj)}
            self.assertEqual(runner.classify_dependency(obj, runner.sha(obj), known, set()), 'genuinely-predeclared-input')
            with self.assertRaises(ValueError):
                runner.classify_dependency(obj, runner.sha(obj), {}, set())

    def test_exact_four_artifact_independent_audit_required(self):
        artifacts, audit = self.artifact_and_audit()
        runner.require_independent_audit(artifacts, audit, 'manifest', 'method')
        for changed in [{}, dict(audit, artifact_manifest_sha256='different'), dict(audit, historically_fully_preattested_build=True)]:
            with self.assertRaises(ValueError):
                runner.require_independent_audit(artifacts, changed, 'manifest', 'method')
        artifacts['binaries_sha256'].pop('frontend_scalar')
        with self.assertRaises(ValueError):
            runner.require_independent_audit(artifacts, audit, 'manifest', 'method')

    def test_observed_binary_bytes_and_loaded_graph_cannot_be_substituted(self):
        observed = {'targets': {'scalar': {'sha256': 'observed-binary', 'loaded_files': {'observed-library': {}}}},
                    'actual_dependencies': {'observed-library': {'sha256': 'observed-library-bytes'}}}
        binary = {'scalar': 'observed-binary'}
        deps = {'observed-library': 'observed-library-bytes'}
        loaded = {'scalar': ['observed-library']}
        runner.require_observed_artifacts(binary, deps, loaded, observed)
        for replacement in [{'scalar': 'different-binary'}, {}]:
            with self.assertRaises(ValueError):
                runner.require_observed_artifacts(replacement, deps, loaded, observed)
        with self.assertRaises(ValueError):
            runner.require_observed_artifacts(binary, deps, {'scalar': ['different-loaded-library']}, observed)

    def test_new_authority_does_not_make_original_stage_guard_pass(self):
        _, continuation = self.failures()
        with self.assertRaisesRegex(ValueError, 'Completed exact-cache stage required'):
            runner.controller.require_complete_audited_build(continuation, {'passed': True}, 'receipt', 'stage')

    def test_unchanged_seven_job_engine_binding_restores_even_on_failure(self):
        old = (runner.controller.verify_admission, runner.controller.BINARY_FREEZE, runner.controller.RESULT_NAME)
        jobs = list(runner.controller.JOBS)

        def fail_without_target_execution():
            self.assertIs(runner.controller.verify_admission, runner.verify_admission)
            self.assertEqual(runner.controller.BINARY_FREEZE, runner.SEAL)
            self.assertEqual(runner.controller.RESULT_NAME, runner.RESULT_NAME)
            self.assertEqual(runner.controller.JOBS, jobs)
            raise ValueError('authored controller seam; no child')

        with patch.object(runner.controller, 'run', side_effect=fail_without_target_execution):
            with self.assertRaises(ValueError):
                runner.execute_unchanged_controller()
        self.assertEqual((runner.controller.verify_admission, runner.controller.BINARY_FREEZE, runner.controller.RESULT_NAME), old)

    def test_one_time_metadata_cannot_overwrite_or_seal_without_independent_audit(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'new-authority.json'
            runner.write_new(path, {'source-only': True})
            with self.assertRaises(FileExistsError):
                runner.write_new(path, {'rewritten-history': True})
            seal = Path(directory) / 'absent-seal.json'
            with patch.object(runner.original, 'ROOT', Path(directory)), patch.object(runner, 'SEAL', seal), patch.object(runner, 'audit_current', side_effect=ValueError('independent audit absent')):
                with self.assertRaises(ValueError):
                    runner.seal()
            self.assertFalse(seal.exists())


if __name__ == '__main__':
    unittest.main()
