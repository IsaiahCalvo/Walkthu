"""UNRUN authored stdio/files only. No source vector, reference or matcher run."""
import importlib.util
import json
from pathlib import Path
import tempfile
import time
from types import SimpleNamespace
import unittest

HERE = Path(__file__).resolve().parent


def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    result = importlib.util.module_from_spec(spec); spec.loader.exec_module(result)
    return result


outer = module('authored_outer', HERE/'run_actual.py')
inner = module('authored_inner', HERE/'inner.py')
observer = module('authored_support', HERE.parent/'observer.py')


def authored_probe(output):
    return {'forecast': 8*1024**3, 'oom': 0, 'oom_kill': 0,
            'tmp_free': 1024**3, 'source_free': 1024**3, 'output_free': 1024**3}


class WatchdogControls(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.output = Path(self.temporary.name)

    def tearDown(self):
        self.temporary.cleanup()

    def run_job(self, source, publisher=outer.PUBLISH, budgets=(.2, 1, 1, .3)):
        return outer.supervise([outer.PYTHON, '-B', '-c', source], self.output, '0'*64,
            budgets=budgets, probe=authored_probe, publisher=publisher, bootstrap=False)

    def valid_fixture(self):
        # A clearly authored receipt fixture, never real numerical/source proof.
        return """import hashlib,json,pathlib
p=pathlib.Path(%r)/'authored-inner.json'
b=json.dumps({'status':'passed','child_exit':0,'source_unchanged':True,'authored_fixture_only':True}).encode();p.write_bytes(b)
print(json.dumps({'receipt':str(p),'sha256':hashlib.sha256(b).hexdigest()}),flush=True)
""" % str(self.output)

    def test_slow_preflight_is_owned_timed_out_and_reaped(self):
        result = self.run_job("import time;print('authored-preflight',flush=True);time.sleep(5)")
        self.assertEqual(result['status'], 'failed')
        self.assertIn('TimeoutError', result['error'])
        self.assertEqual(result['final_owned'], [])
        self.assertIsNotNone(result['actual_inner_exit'])
        self.assertLess(result['postpublication_wall_s_lower_bound'], result['whole_cap_s'])

    def test_slow_postflight_is_inside_same_deadline(self):
        result = self.run_job("import time;print('authored-job-done-postflight-hashing',flush=True);time.sleep(5)")
        self.assertEqual(result['status'], 'failed')
        self.assertEqual(result['final_owned'], [])
        receipt = json.loads((self.output/'receipt.json').read_text())
        self.assertFalse(receipt['job_passed'])
        self.assertIn('TimeoutError', receipt['job_error'])

    def test_slow_receipt_publication_cannot_succeed(self):
        result = self.run_job(self.valid_fixture(), publisher='import time;time.sleep(5)\n'+outer.PUBLISH,
                              budgets=(1, 1, .2, .3))
        self.assertEqual(result['status'], 'failed')
        self.assertIn('publication', result['error'])
        self.assertEqual(result['final_owned'], [])
        self.assertIsNone(result['publication'])

    def test_publication_failure_is_not_a_whole_pass(self):
        result = self.run_job(self.valid_fixture(), publisher="raise RuntimeError('authored write failure')")
        self.assertEqual(result['status'], 'failed')
        self.assertIsNone(result['publication'])
        self.assertEqual(result['final_owned'], [])

    def test_missing_inner_terminal_rejects_zero_exit(self):
        result = self.run_job("print('authored no terminal')")
        self.assertEqual(result['actual_inner_exit'], 0)
        self.assertEqual(result['status'], 'failed')
        self.assertFalse(result['publication']['inner_receipt_verified'])

    def test_valid_authored_receipt_requires_terminal_tail_and_exit(self):
        result = self.run_job(self.valid_fixture(), budgets=(1, 1, 1, .3))
        self.assertEqual(result['status'], 'passed')
        self.assertEqual(result['actual_inner_exit'], 0)
        self.assertEqual(result['final_owned'], [])
        receipt = json.loads((self.output/'receipt.json').read_text())
        self.assertEqual(receipt['status'], 'evidence-published-final-owner-tail-pending')
        self.assertTrue(receipt['inner_receipt_verified'])
        self.assertTrue(result['receipt_terminal_and_actual_exit_all_required'])

    def test_adopted_descendant_never_disappears_from_live_only_scan(self):
        result = self.run_job("import subprocess,sys;subprocess.Popen([sys.executable,'-c','import time;time.sleep(5)'])")
        self.assertEqual(result['status'], 'failed')
        self.assertEqual(result['final_owned'], [])
        self.assertEqual(result['job_cleanup']['remaining'], [])

    def test_corrupted_seal_does_not_enter_reference_factory(self):
        support = self.output/'support.jsonl'; predictions = self.output/'predictions.json'
        batch = SimpleNamespace(training=(), queries=(), cutoff_us=0, excluded_split_boundary_windows=0)
        support.write_bytes(b'')
        predictions.write_bytes(observer.canonical({'training': [], 'queries': [], 'cutoff_us': 0,
                                                  'excluded_split_boundary_windows': 0}))
        seal = observer.PredictionSeal(support, predictions)
        support.write_bytes(b'["unqueried","authored","invalid","fixture"]\n')
        calls = []
        labels = SimpleNamespace(require_seal=lambda batch: None)
        with self.assertRaisesRegex(RuntimeError, 'changed'):
            observer.summarize_reference_support(seal, batch, labels, lambda: calls.append('forbidden-reference'))
        self.assertEqual(calls, [])

    def test_failed_actual_open_keeps_started_false(self):
        state = {'reference_access_started': False, 'reference_opened': False}
        def reader(batch, path, expected):
            with path.open('rb') as stream:
                return stream.read()
        with self.assertRaises(FileNotFoundError):
            inner.observed_reference_read(reader, None, self.output/'missing-authored-fixture', '', state, lambda: None)
        self.assertTrue(state['reference_access_attempted'])
        self.assertTrue(state['reference_open_failed'])
        self.assertFalse(state['reference_opened'])
        self.assertFalse(state['reference_access_started'])

    def test_successful_open_then_parse_failure_is_reported_as_access(self):
        path = self.output/'authored-reference-fixture'; path.write_bytes(b'authored non-position bytes')
        state = {'reference_access_started': False, 'reference_opened': False}
        original_open = Path.open
        def reader(batch, path, expected):
            with path.open('rb') as stream:
                stream.read()
                raise ValueError('authored parse failure')
        with self.assertRaisesRegex(ValueError, 'parse failure'):
            inner.observed_reference_read(reader, None, path, '', state, lambda: None)
        self.assertTrue(state['reference_access_started'])
        self.assertTrue(state['reference_opened'])
        self.assertIs(Path.open, original_open)

    def test_bootstrap_waits_for_exact_output_credit_before_inner(self):
        output = self.output/'supervision'
        marker = self.output/'forbidden-heavy-inner'
        def probe(path):
            value = authored_probe(path)
            value['output_free'] = 351*1024**2 if path.exists() else None
            return value
        result = outer.supervise([outer.PYTHON, '-B', '-c', "import pathlib;pathlib.Path(%r).write_text('forbidden')" % str(marker)],
            output, '0'*64, budgets=(1, 1, 1, .3), probe=probe)
        self.assertEqual(result['status'], 'failed')
        self.assertFalse(marker.exists())
        self.assertEqual(result['final_owned'], [])

    def test_authored_bootstrap_and_real_credit_complete(self):
        output = self.output/'supervision'
        result = outer.supervise([outer.PYTHON, '-B', '-c', self.valid_fixture()], output, '0'*64,
                                 budgets=(1, 1, 1, .3), probe=authored_probe)
        self.assertEqual(result['status'], 'passed')
        self.assertEqual(result['final_owned'], [])


if __name__ == '__main__':
    unittest.main(verbosity=2)
