"""MIT. Authored dual-retention/source controls; no Android, SDK or disk bodies."""
import ast
import contextlib
import copy
import hashlib
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import dual_retention as retention
import prepare_guest as prepare


def sha(body):
    return hashlib.sha256(body).hexdigest()


class RetentionControls(unittest.TestCase):
    def setUp(self):
        self.bodies = {lane: ('authored-' + lane + '\n').encode() for lane in retention.JOURNALS}
        self.attempts = []
        self.scopes = {lane: {'private_journal_sha256': sha(body)} for lane, body in self.bodies.items()}

    def command(self, argv, label, **kwargs):
        self.attempts.append(label)
        self.assertTrue(kwargs['return_observation'])
        if label == 'dual-private-logcat':
            self.assertEqual(kwargs['timeout_seconds'], 30)
            return {'exit': 0, 'bytes': b'authored-logcat\n'}
        for lane, (path, base) in retention.JOURNALS.items():
            if label == base:
                self.assertTrue(kwargs['raw_bytes'])
                return {'exit': 0, 'bytes': self.bodies[lane]}
            if label == base + '-guest-hash':
                return {'exit': 0, 'text': sha(self.bodies[lane]) + '  ' + path}
        raise AssertionError('unexpected-command')

    def run_retention(self, command=None, scopes=None):
        return retention.retain(command or self.command, ['authored-adb'], retention.PACKAGE,
                                self.scopes if scopes is None else scopes)

    def test_both_exact_independent_journals_and_logcat(self):
        r = self.run_retention()
        self.assertTrue(r['new_disk_cleanup_eligible'])
        self.assertEqual(set(r['journals']), {'abi1', 'direct_v2'})
        self.assertNotEqual(r['journals']['abi1']['host_sha256'], r['journals']['direct_v2']['host_sha256'])
        self.assertEqual(len(self.attempts), 5)

    def test_failed_instrumentation_without_success_digest_can_be_retained(self):
        r = self.run_retention(scopes={})
        self.assertTrue(r['new_disk_cleanup_eligible'])
        self.assertTrue(all(not x['expected_instrumentation_digest_available'] for x in r['journals'].values()))

    def test_first_exception_still_attempts_second_and_logcat(self):
        def command(argv, label, **kwargs):
            if label == retention.JOURNALS['abi1'][1]:
                self.attempts.append(label); raise PermissionError('authored-denial')
            return self.command(argv, label, **kwargs)
        r = self.run_retention(command)
        self.assertFalse(r['new_disk_cleanup_eligible'])
        self.assertEqual(r['journals']['direct_v2']['status'], 'saved-exact-private-journal')
        self.assertEqual(self.attempts[-1], 'dual-private-logcat')

    def test_second_journal_denial_holds_cleanup(self):
        def command(argv, label, **kwargs):
            if label == retention.JOURNALS['direct_v2'][1]: return {'exit': 13, 'bytes': b'authored-denial'}
            return self.command(argv, label, **kwargs)
        self.assertFalse(self.run_retention(command)['new_disk_cleanup_eligible'])

    def test_empty_journal_holds_cleanup(self):
        self.bodies['direct_v2'] = b''
        self.assertFalse(self.run_retention()['new_disk_cleanup_eligible'])

    def test_wrong_instrumentation_digest_holds_cleanup(self):
        self.scopes['direct_v2']['private_journal_sha256'] = 'e' * 64
        self.assertFalse(self.run_retention()['new_disk_cleanup_eligible'])

    def test_wrong_guest_digest_holds_cleanup(self):
        def command(argv, label, **kwargs):
            r = self.command(argv, label, **kwargs)
            if label.endswith('-guest-hash'): r['text'] = 'f' * 64 + r['text'][64:]
            return r
        self.assertFalse(self.run_retention(command)['new_disk_cleanup_eligible'])

    def test_logcat_failure_holds_both_exact_journals(self):
        def command(argv, label, **kwargs):
            if label == 'dual-private-logcat': return {'exit': 13, 'bytes': b'authored-denial'}
            return self.command(argv, label, **kwargs)
        self.assertFalse(self.run_retention(command)['new_disk_cleanup_eligible'])

    def test_wrong_package_refused_before_any_command(self):
        with self.assertRaises(ValueError): retention.retain(self.command, [], 'foreign.package')
        self.assertEqual(self.attempts, [])


class CleanupDeltaControls(RetentionControls):
    # Do not inherit/run the retention test methods a second time.
    def checked_block(self, raw, retained):
        source = prepare.cleanup_source()
        tree = ast.parse(source)
        main = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'main')
        block = next(n for n in main.body if isinstance(n, ast.If) and
                     ast.get_source_segment(source, n.test).startswith("raw.get('status') =="))
        exec(compile(ast.Module(body=[block], type_ignores=[]), '<same-generated-cleanup-retention-block>', 'exec'),
             {'raw': raw, 'retained': retained})

    def fixture(self):
        raw = self.run_retention()
        retained = {j['external_log']: {'sha256': j['host_sha256'], 'bytes': j['observed_bytes']}
                    for j in raw['journals'].values()}
        logcat = raw['logcat']; retained[logcat['external_log']] = {'sha256': logcat['sha256'], 'bytes': logcat['bytes']}
        return raw, retained

    def test_cleanup_same_generated_block_accepts_both_saved_journals(self):
        self.checked_block(*self.fixture())

    def test_cleanup_missing_second_journal_holds(self):
        raw, retained = self.fixture(); del raw['journals']['direct_v2']
        with self.assertRaises(ValueError): self.checked_block(raw, retained)

    def test_cleanup_changed_second_raw_log_holds(self):
        raw, retained = self.fixture(); retained['dual-direct-v2-private-journal.log']['sha256'] = '0' * 64
        with self.assertRaises(ValueError): self.checked_block(raw, retained)

    def test_cleanup_missing_logcat_holds(self):
        raw, retained = self.fixture(); del retained['dual-private-logcat.log']
        with self.assertRaises(ValueError): self.checked_block(raw, retained)

    def test_cleanup_original_ownership_and_process_guards_preserved_exactly(self):
        original = prepare.PARENT_CLEANUP.read_text()
        generated = prepare.cleanup_source()
        start = "    if raw.get('status') == 'saved-exact-private-journal':\n"
        newstart = "    if raw.get('status') == 'saved-exact-dual-private-journals':\n"
        end = "    elif raw.get('status') != 'instrumentation-not-attempted':\n"
        self.assertEqual(original.split(start)[0], generated.split(newstart)[0])
        self.assertEqual(original.split(end)[1], generated.split(end)[1])


# Only five new cleanup tests; retention helpers are inherited, not their tests.
for name in list(RetentionControls.__dict__):
    if name.startswith('test_'): setattr(CleanupDeltaControls, name, None)


class OverlayControls(unittest.TestCase):
    def test_actual_small_source_overlay_ast_and_full_growth_guards(self):
        original = Path('/workspace/scratch/indoor-runtime/experiments/android-cloud-runtime')
        before = {p.name: sha(p.read_bytes()) for p in original.glob('*.py')}
        with tempfile.TemporaryDirectory(prefix='native-basalt-android-smoke-guest-dual-controls-', dir='/workspace/scratch') as temporary:
            root = Path(temporary)
            abi = {'artifact_sha256': 'a' * 64, 'case_sha256': 'b' * 64}
            direct = dict(abi, source_receipt_sha256='c' * 64, facade_sha256='d' * 64)
            binding = root / 'abi.json'; binding.write_text(json.dumps(abi))
            dual = root / 'dual.json'; dual.write_text(json.dumps({'abi1': abi, 'direct_v2': direct}))
            runs = root / 'not-created'
            args = ['prepare', '--runtime-source', str(original), '--expected-run-sha256', before['run.py'],
                    '--binding', str(binding), '--binding-sha256', sha(binding.read_bytes()),
                    '--dual-binding', str(dual), '--dual-binding-sha256', sha(dual.read_bytes()),
                    '--output', str(root / 'source'), '--run-output-root', str(runs)]
            with patch.object(sys, 'argv', args), contextlib.redirect_stdout(io.StringIO()): prepare.main()
            out = root / 'source'
            meta = json.loads((out / 'dual-overlay.json').read_bytes())
            self.assertEqual(len(meta['source_files_sha256']), 16)
            self.assertFalse(meta['release']); self.assertFalse(runs.exists())
            for path in out.glob('*.py'): ast.parse(path.read_bytes())
            run = (out / 'run.py').read_text()
            self.assertIn("receipt.get('app_selftest', {}).get('separate_runtime_scopes', {})", run)
            self.assertIn('Fresh post-copy guest memory forecast does not fit', run)
            self.assertIn('660180992 + (4 + 256 + 128) * MIB', run)
            self.assertNotIn("['mount', '-t', 'tmpfs'", run)
            self.assertIn("from dual_retention import retain", (out / 'guest_collector.py').read_text())
            self.assertNotIn('cleanup_dual.py', meta['source_files_sha256'])
        self.assertEqual(before, {p.name: sha(p.read_bytes()) for p in original.glob('*.py')})


if __name__ == '__main__': unittest.main()
