"""MIT. Authored source/ADB/temporary-file controls, never Android/real-AVD proof."""
import ast
import contextlib
import hashlib
import io
import json
import os
import pathlib
import sys
import tempfile
import unittest
from unittest.mock import patch

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import collector
import cleanup_new_avd
import prepare_workspace_runtime


def sha(data):
    return hashlib.sha256(data).hexdigest()


class RetentionControls(unittest.TestCase):
    def setUp(self):
        self.body = b'\n{"authored-control":true}\n'
        self.digest = sha(self.body)

    def command(self, argv, label, **kwargs):
        self.assertTrue(kwargs.get('return_observation'))
        if label == 'native-private-journal':
            self.assertTrue(kwargs.get('raw_bytes'))
            return {'exit': 0, 'bytes': self.body}
        if label == 'native-private-logcat':
            self.assertTrue(kwargs.get('raw_bytes'))
            self.assertEqual(kwargs.get('timeout_seconds'), 30)
            return {'exit': 0, 'bytes': b'authored-logcat-control\n'}
        self.assertEqual(label, 'native-private-journal-guest-hash')
        return {'exit': 0, 'text': self.digest + '  ' + collector.JOURNAL}

    def test_exact_bytes_including_whitespace(self):
        value = collector.retain(self.command, ['authored-adb'], collector.PACKAGE, self.digest)
        self.assertEqual(value['status'], 'saved-exact-private-journal')
        self.assertEqual(value['observed_bytes'], len(self.body))
        self.assertTrue(value['new_disk_cleanup_eligible'])

    def test_failure_case_can_retain_without_success_marker(self):
        value = collector.retain(self.command, ['authored-adb'], collector.PACKAGE)
        self.assertTrue(value['guest_hash_verified'])
        self.assertFalse(value['instrumentation_digest_verified'])
        self.assertTrue(value['new_disk_cleanup_eligible'])

    def test_wrong_instrumentation_digest_holds_disk(self):
        self.assertFalse(collector.retain(self.command, [], collector.PACKAGE, 'd' * 64)['new_disk_cleanup_eligible'])

    def test_wrong_guest_digest_holds_disk(self):
        def fake(argv, label, **kwargs):
            if label == 'native-private-journal': return {'exit': 0, 'bytes': self.body}
            if label == 'native-private-logcat': return {'exit': 0, 'bytes': b'authored-logcat-control\n'}
            return {'exit': 0, 'text': 'd' * 64 + '  ' + collector.JOURNAL}
        self.assertFalse(collector.retain(fake, [], collector.PACKAGE)['new_disk_cleanup_eligible'])

    def test_denied_read_is_unknown_not_absent(self):
        value = collector.retain(lambda *_a, **_kw: {'exit': 13, 'bytes': b'permission denied'}, [], collector.PACKAGE)
        self.assertEqual(value['status'], 'failed-or-unknown')
        self.assertFalse(value['new_disk_cleanup_eligible'])

    def test_wrong_package_is_refused(self):
        with self.assertRaises(ValueError): collector.retain(self.command, [], 'foreign.package')

    def test_logcat_attempted_even_when_journal_denied(self):
        attempted = []
        def fake(argv, label, **kwargs):
            attempted.append(label)
            if label == 'native-private-journal': return {'exit': 13, 'bytes': b'authored-denial'}
            return {'exit': 0, 'bytes': b'authored-logcat-on-denial\n'}
        value = collector.retain(fake, [], collector.PACKAGE)
        self.assertEqual(attempted, ['native-private-journal', 'native-private-logcat'])
        self.assertEqual(value['logcat']['status'], 'saved-exact-bounded-logcat')
        self.assertFalse(value['new_disk_cleanup_eligible'])

    def test_logcat_failure_holds_otherwise_saved_journal(self):
        def fake(argv, label, **kwargs):
            if label == 'native-private-logcat': return {'exit': 13, 'bytes': b'authored-denial'}
            return self.command(argv, label, **kwargs)
        self.assertFalse(collector.retain(fake, [], collector.PACKAGE)['new_disk_cleanup_eligible'])


class SourceOverlayControls(unittest.TestCase):
    def test_actual_source_anchors_and_generated_AST_only(self):
        source = pathlib.Path('/workspace/scratch/indoor-runtime/experiments/android-cloud-runtime')
        before = {name: sha((source / name).read_bytes()) for name in prepare_workspace_runtime.RUNTIME_FILES}
        with tempfile.TemporaryDirectory(prefix='native-basalt-android-smoke-guest-authored-source-', dir='/workspace/scratch') as temp:
            root = pathlib.Path(temp)
            binding = root / 'binding.json'
            binding.write_text(json.dumps({'artifact_sha256': 'a' * 64, 'case_sha256': 'b' * 64}))
            runs = root / 'never-created-run-root'
            args = ['prepare', '--runtime-source', str(source), '--expected-run-sha256', before['run.py'],
                    '--binding', str(binding), '--binding-sha256', sha(binding.read_bytes()),
                    '--output', str(root / 'generated-source'), '--run-output-root', str(runs)]
            with patch.object(sys, 'argv', args), contextlib.redirect_stdout(io.StringIO()): prepare_workspace_runtime.main()
            generated = root / 'generated-source'
            for path in generated.glob('*.py'): ast.parse(path.read_bytes())
            run = (generated / 'run.py').read_text()
            admission = (generated / 'verify_plan.py').read_text()
            self.assertFalse(runs.exists())
            self.assertIn("SDK = Path('/tmp/walkthu-android-cloud-runtime/sdk')", run)
            self.assertIn('Workspace128MiB-or-tmp512MiB-reserve', run)
            self.assertIn('new_disk_cleanup_eligible', run)
            self.assertIn('raw_bytes=False, return_observation=False', run)
            self.assertIn('Fresh post-copy guest memory forecast does not fit', run)
            self.assertIn("outer['inner_runtime_process_group']", run)
            self.assertIn("outer['outer_runtime_process']", run)
            self.assertNotIn("['mount', '-t', 'tmpfs'", run)
            self.assertIn("sdk = EXTERNAL / 'sdk'", admission)
            self.assertIn("os.statvfs(OUTPUT_ROOT.parent)", admission)
            self.assertIn('parent_minimum = 660180992 + (4 + 256 + 128) * MIB', run)
            self.assertIn('clone_allocated + (4 + 256 + 128) * MIB', (generated / 'reuse_avd.py').read_text())
            # Run only the generated pure threshold helper, never admission.main
            # (which would read the SDK and exec the real runtime on success).
            function = next(n for n in ast.parse(admission).body
                            if isinstance(n, ast.FunctionDef) and n.name == 'parent_minimum')
            namespace = {}
            exec(compile(ast.Module(body=[function], type_ignores=[]), '<authored-threshold-only>', 'exec'), namespace)
            required = 660180992 + (4 + 256 + 128) * 1024 ** 2
            self.assertEqual(namespace['parent_minimum']({'parent_free_minimum_bytes': required, 'reuse_checkpoint': True}), required)
            for insufficient in (required - 1, required - 256 * 1024 ** 2, 128 * 1024 ** 2):
                with self.assertRaises(ValueError):
                    namespace['parent_minimum']({'parent_free_minimum_bytes': insufficient, 'reuse_checkpoint': True})
            self.assertEqual(json.loads((generated / 'overlay.json').read_bytes())['release'], False)
        self.assertEqual(before, {name: sha((source / name).read_bytes()) for name in before})


class NewOnlyCleanupControls(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='native-basalt-android-smoke-guest-authored-cleanup-', dir='/workspace/scratch')
        self.addCleanup(self.temp.cleanup)
        parent = pathlib.Path(self.temp.name)
        self.root = parent / 'authored-run'
        self.root.mkdir(mode=0o700)
        self.avd = self.root / 'avd'
        self.avd.mkdir()
        self.disk = self.avd / 'authored-small-disk'
        self.disk.write_bytes(b'only-new-authored-temporary-bytes')
        self.original = parent / 'authored-original-never-delete'
        self.original.write_bytes(b'original-preserved')
        journal = b'{"authored-control":true}\n'
        (self.root / 'native-private-journal.log').write_bytes(journal)
        logcat = b'authored-logcat-control\n'
        (self.root / 'native-private-logcat.log').write_bytes(logcat)
        self.outer = {'status': 'failed', 'sources_unchanged': True, 'adopted_cleanup_error': None,
                      'inner_group_cleanup': {'cleanup_failed_or_unknown': False},
                      'inner_runtime_process_group': {'pid': 1073741824, 'process_group': 1073741824, 'start_ticks': '1',
                          'PID_namespace': 'same-host-PID-namespace-user-mount-net-only'},
                      'outer_runtime_process': {'pid': 1073741825, 'start_ticks': '1'},
                      'new_workspace_identity': {'run_root': str(self.root), 'run_id': self.root.name,
                          'device': self.root.stat().st_dev, 'inode': self.root.stat().st_ino,
                          'owner_uid': os.getuid(), 'cleanup_relative_path': 'avd',
                          'method': 'NEW-workspace-independent-six-file-sparse-copy'}}
        self.receipt = {'status': 'failed', 'sources_unchanged': True, 'cleanup': {'error': None, 'leaders': []},
                        'original_source_post_guest': {'status': 'forensic-files-and-peer-chain-verified'},
                        'avd_storage': {'path': str(self.avd)}, 'log_hashes': {'native-private-journal.log': sha(journal), 'native-private-logcat.log': sha(logcat)},
                        'raw_retention': {'status': 'saved-exact-private-journal', 'new_disk_cleanup_eligible': True,
                            'host_sha256': sha(journal), 'observed_bytes': len(journal), 'guest_hash_verified': True,
                            'logcat': {'status': 'saved-exact-bounded-logcat', 'exit': 0, 'bytes': len(logcat), 'sha256': sha(logcat)}}}

    def invoke(self):
        outer = json.dumps(self.outer).encode()
        receipt = json.dumps(self.receipt).encode()
        (self.root / 'outer.json').write_bytes(outer)
        (self.root / 'receipt.json').write_bytes(receipt)
        args = ['cleanup', '--run-root', str(self.root), '--outer-sha256', sha(outer), '--receipt-sha256', sha(receipt),
                '--expected-run-id', self.root.name, '--output', str(self.root / 'cleanup-proof.json'), '--seconds', '5']
        with patch.object(sys, 'argv', args), contextlib.redirect_stdout(io.StringIO()): return cleanup_new_avd.main()

    def test_actual_authored_file_cleanup_preserves_external_raw_and_original(self):
        self.assertEqual(self.invoke(), 0)
        self.assertFalse(self.avd.exists())
        self.assertEqual(self.original.read_bytes(), b'original-preserved')
        self.assertTrue((self.root / 'native-private-journal.log').exists())

    def test_unknown_retention_preserves_new_disk(self):
        self.receipt['raw_retention']['new_disk_cleanup_eligible'] = False
        with self.assertRaises(ValueError): self.invoke()
        self.assertTrue(self.disk.exists())

    def test_symlink_preserves_both_sources(self):
        (self.avd / 'foreign-symlink').symlink_to(self.original)
        with self.assertRaises(ValueError): self.invoke()
        self.assertTrue(self.disk.exists())
        self.assertEqual(self.original.read_bytes(), b'original-preserved')

    def test_hardlink_refused_without_modifying_original(self):
        os.link(self.original, self.avd / 'authored-hardlink-negative')
        with self.assertRaises(ValueError): self.invoke()
        self.assertTrue(self.disk.exists())
        self.assertEqual(self.original.read_bytes(), b'original-preserved')

    def test_foreign_root_identity_preserves_disk(self):
        self.outer['new_workspace_identity']['inode'] += 1
        with self.assertRaises(ValueError): self.invoke()
        self.assertTrue(self.disk.exists())

    def test_changed_raw_log_preserves_disk(self):
        (self.root / 'native-private-journal.log').write_bytes(b'changed-authored-bytes')
        with self.assertRaises(ValueError): self.invoke()
        self.assertTrue(self.disk.exists())

    def test_live_or_unknown_owned_group_preserves_disk(self):
        self.receipt['cleanup']['leaders'] = [{'pid': 12345, 'exit': 0}]
        with patch.object(cleanup_new_avd, 'group_absent', lambda _: False):
            with self.assertRaises(ValueError): self.invoke()
        self.assertTrue(self.disk.exists())

    def test_missing_inner_runtime_identity_holds_disk(self):
        del self.outer['inner_runtime_process_group']
        with self.assertRaises(ValueError): self.invoke()
        self.assertTrue(self.disk.exists())

    def test_live_inner_runtime_group_holds_disk(self):
        with patch.object(cleanup_new_avd, 'group_absent', lambda _: False):
            with self.assertRaises(ValueError): self.invoke()
        self.assertTrue(self.disk.exists())

    def test_live_outer_runtime_process_holds_disk(self):
        raw = pathlib.Path('/proc/self/stat').read_text()
        self.outer['outer_runtime_process'] = {'pid': os.getpid(), 'start_ticks': raw[raw.rfind(')') + 2:].split()[19]}
        with self.assertRaises(ValueError): self.invoke()
        self.assertTrue(self.disk.exists())

    def test_missing_logcat_proof_holds_disk(self):
        del self.receipt['raw_retention']['logcat']
        with self.assertRaises(ValueError): self.invoke()
        self.assertTrue(self.disk.exists())


if __name__ == '__main__':
    unittest.main()
