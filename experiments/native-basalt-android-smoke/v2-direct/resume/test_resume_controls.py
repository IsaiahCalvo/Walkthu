"""MIT. Tiny authored negative controls; never SDK/compiler/JNI/Android evidence."""
import ast
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile
import importlib.util

HERE = Path(__file__).resolve().parent
import derive_resume
import prepare_resume


class FinishControls(unittest.TestCase):
    def test_late_zero_completion_preserves_failure_facts(self):
        spec = importlib.util.spec_from_file_location('authored_finish_observation', HERE / 'finish_dual.py')
        module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
        phase = {'label': 'd8', 'pid': 123, 'start_ticks': '456', 'process_group': 123}
        for wall in (150.0, 150.25):
            with self.assertRaisesRegex(AssertionError, 'observed-child-cap:d8'):
                module.record_observed_completion(phase, 0, wall, 150)
            self.assertEqual(phase['exit_code'], 0)
            self.assertEqual(phase['wall_s'], wall)
            self.assertEqual(phase['pid'], 123)
            self.assertEqual(phase['status'], 'returned')
        module.record_observed_completion(phase, 0, 149.999, 150)

    def test_exact_derivation_has_only_eight_finish_commands(self):
        raw, _ = derive_resume.derive((HERE.parent / 'build_dual.py').read_bytes())
        self.assertEqual(raw, (HERE / 'finish_dual.py').read_bytes())
        tree = ast.parse(raw)
        commands = [n for n in ast.walk(tree) if isinstance(n, ast.Call)
                    and isinstance(n.func, ast.Name) and n.func.id == 'command']
        labels = [n.args[0].value for n in commands]
        self.assertEqual(set(labels), {'d8', 'aapt', 'align', 'debug-key', 'sign', 'signature', 'badging', 'manifest'})
        self.assertEqual(len(commands), 8)
        self.assertEqual(next(n for n in commands if n.args[0].value == 'd8').args[-1].value, 150)

    def test_foreign_base_builder_refused(self):
        with self.assertRaises(ValueError):
            derive_resume.derive((HERE.parent / 'build_dual.py').read_bytes() + b'\n')

    def test_linked_compiled_input_refused(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder); original = root / 'authored.class'; original.write_bytes(b'authored')
            linked = root / 'linked.class'; linked.symlink_to(original)
            with self.assertRaises(ValueError):
                prepare_resume.pin(linked)
            self.assertEqual(original.read_bytes(), b'authored')

    def test_input_changed_during_hash_refused(self):
        with tempfile.TemporaryDirectory() as folder:
            p = Path(folder) / 'authored.class'; p.write_bytes(b'authored')
            digest = hashlib.file_digest
            def changed(source, algorithm):
                result = digest(source, algorithm); p.write_bytes(b'authored-concurrent-writer'); return result
            with patch.object(prepare_resume.hashlib, 'file_digest', changed), self.assertRaisesRegex(ValueError, 'changed'):
                prepare_resume.pin(p)

    def test_foreign_metadata_hash_refused(self):
        with tempfile.TemporaryDirectory() as folder:
            p = Path(folder) / 'authored.json'; p.write_text('{}')
            with self.assertRaises(ValueError):
                prepare_resume.checked_json(p, '0' * 64)

    def fixture(self, folder, java_exit=0):
        root = Path(folder); failed = root / 'authored-failure'; failed.mkdir()
        original = root / 'plan.json'; original.write_text(json.dumps({'output_root': str(failed)}))
        plan_sha = hashlib.sha256(original.read_bytes()).hexdigest()
        receipt = {'status': 'failed', 'error': 'child-cap:d8', 'plan_sha256': plan_sha,
                   'remaining_owned': [], 'group_absence': {'123': True},
                   'phases': [{'label': 'javac', 'exit_code': java_exit}, {'label': 'kotlin', 'exit_code': 0}]}
        metadata = failed / 'receipt.json'; metadata.write_text(json.dumps(receipt))
        return root, failed, original, plan_sha, hashlib.sha256(metadata.read_bytes()).hexdigest()

    def invoke_fixture(self, root, failed, original, plan_sha, receipt_sha):
        argv = ['prepare', '--failed-root', str(failed), '--original-plan', str(original), '--output', str(root / 'never-created-plan.json')]
        with patch.object(prepare_resume, 'PLAN_SHA', plan_sha), patch.object(prepare_resume, 'FAILURE_SHA', receipt_sha), patch.object(sys, 'argv', argv):
            prepare_resume.main()

    def test_failed_javac_never_admits_reused_classes(self):
        with tempfile.TemporaryDirectory() as folder:
            values = self.fixture(folder, java_exit=1)
            with self.assertRaisesRegex(ValueError, 'actual-original-compile'):
                self.invoke_fixture(*values)

    def test_missing_or_changed_archive_classes_refused(self):
        for foreign_name in (False, True):
            with self.subTest(foreign_name=foreign_name), tempfile.TemporaryDirectory() as folder:
                values = self.fixture(folder); root, failed = values[:2]
                for name in ('java', 'kotlin'): (failed / name).mkdir()
                (failed / 'java/Authored.class').write_bytes(b'authored-class')
                with zipfile.ZipFile(failed / 'classes.jar', 'w') as archive:
                    archive.writestr('Foreign.class' if foreign_name else 'Authored.class', b'changed-bytecode')
                with self.assertRaisesRegex(ValueError, 'archive-versus'):
                    self.invoke_fixture(*values)
                self.assertFalse((root / 'never-created-plan.json').exists())


if __name__ == '__main__':
    unittest.main()
