"""NEW exact retirement guards on tiny authored fixtures only, no real roots."""
import ast
import hashlib
import json
import os
from pathlib import Path
import stat
import tempfile
import unittest
from unittest import mock

SOURCE = Path(__file__).with_name('retire-resource-partial-duplicates.py')
READONLY = Path(__file__).with_name('qualify-resource-partial-checkout.py')


class Retirement(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='walkthu-resource-retirement-authored-')
        self.base = Path(self.temp.name)
        self.original = self.base / 'original/input.txt'
        self.target = self.base / 'candidate/input.txt'
        self.original.parent.mkdir()
        self.target.parent.mkdir()
        self.body = b'authored duplicate ordinary input\n'
        self.original.write_bytes(self.body)
        self.target.write_bytes(self.body)
        self.ns = {'Path': Path, 'os': os, 'stat': stat, 'hashlib': hashlib, 'json': json, 'M': 1024 ** 2}
        ro = ast.parse(READONLY.read_text())
        selected = ast.Module(body=[node for node in ro.body if isinstance(node, ast.FunctionDef)
                                   and node.name != 'main'], type_ignores=[])
        exec(compile(selected, str(READONLY), 'exec'), self.ns)
        parsed = ast.parse(SOURCE.read_text())
        for node in parsed.body:
            if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name) and node.targets[0].id in ('FIXED', 'STAT_NAMES'):
                self.ns[node.targets[0].id] = ast.literal_eval(node.value)
        selected = ast.Module(body=[node for node in parsed.body if isinstance(node, ast.FunctionDef)
                                   and node.name != 'main'], type_ignores=[])
        exec(compile(selected, str(SOURCE), 'exec'), self.ns)
        blob = hashlib.sha1(('blob ' + str(len(self.body)) + '\0').encode() + self.body).hexdigest()
        s = self.target.stat()
        row = self.ns['qualify_pair'](self.original, self.target,
                                     {'identity': [s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_mode]},
                                     {'kind': 'blob', 'mode': '100644', 'blob': blob})
        self.row = {'relative': 'input.txt', 'decision': 'qualified-duplicate', **row}
        self.context = {'root': self.target.parent, 'original': self.original.parent,
                        'prefixes': ['protected/'], 'exact': set(), 'selected': {'input.txt'},
                        'sealed': False, 'assert_identity': lambda: None}
        self.journal = self.base / 'journal.jsonl'

    def tearDown(self):
        self.temp.cleanup()

    def seal(self):
        with (self.base / 'seal.json').open('x') as stream:
            stream.write('authored complete seal\n')
            stream.flush()
            os.fsync(stream.fileno())
        self.context['sealed'] = True

    def unlink(self):
        with self.journal.open('a') as stream:
            self.ns['unlink_exact'](self.row, stream, self.context)

    def test_exact_sealed_duplicate_unlinked_and_original_held(self):
        self.seal()
        self.unlink()
        self.assertFalse(self.target.exists())
        self.assertEqual(self.original.read_bytes(), self.body)
        events = [json.loads(line) for line in self.journal.read_text().splitlines()]
        self.assertEqual([row['phase'] for row in events], ['intent', 'unlinked-original-held'])

    def test_unsealed_input_is_refused(self):
        with self.assertRaises(AssertionError):
            self.unlink()
        self.assertTrue(self.target.exists())

    def test_changed_original_is_hard_failure(self):
        self.seal()
        self.original.write_bytes(b'x' * len(self.body))
        with self.assertRaises(AssertionError):
            self.unlink()
        self.assertTrue(self.target.exists())
        self.assertEqual(self.journal.read_bytes(), b'')

    def test_replaced_same_body_target_inode_is_hard_failure(self):
        self.seal()
        replacement = self.target.with_name('replacement')
        replacement.write_bytes(self.body)
        os.replace(replacement, self.target)
        with self.assertRaises(AssertionError):
            self.unlink()
        self.assertTrue(self.target.exists())

    def test_changed_target_missing_target_and_new_target_refused(self):
        self.seal()
        self.target.write_bytes(b'y' * len(self.body))
        with self.assertRaises(AssertionError):
            self.unlink()
        self.target.unlink()
        with self.assertRaises(FileNotFoundError):
            self.unlink()
        self.target.write_bytes(self.body)
        self.context['selected'] = set()
        with self.assertRaises(AssertionError):
            self.unlink()
        self.assertTrue(self.target.exists())

    def test_target_multiply_linked_refused(self):
        self.seal()
        self.target.with_name('other-link').hardlink_to(self.target)
        with self.assertRaises(AssertionError):
            self.unlink()
        self.assertTrue(self.target.exists())

    def test_raw_sha_and_git_blob_both_required(self):
        self.seal()
        original = self.row['gitBlob']
        self.row['gitBlob'] = 'authored-wrong-blob'
        with self.assertRaises(AssertionError):
            self.unlink()
        self.row['gitBlob'] = original
        self.row['sha256'] = 'authored-wrong-sha'
        with self.assertRaises(AssertionError):
            self.unlink()
        self.assertTrue(self.target.exists())

    def test_protected_source_pin_and_wrong_binding_refused(self):
        self.seal()
        self.context['exact'].add('input.txt')
        with self.assertRaises(AssertionError):
            self.unlink()
        self.context['exact'].clear()
        self.row['source'] = str(self.base / 'different-original')
        with self.assertRaises(AssertionError):
            self.unlink()
        self.assertTrue(self.target.exists())

    def test_intent_fsync_failure_prevents_unlink(self):
        self.seal()
        with mock.patch.object(os, 'fsync', side_effect=OSError('authored fsync failure')):
            with self.assertRaises(OSError):
                self.unlink()
        self.assertTrue(self.target.exists())
        self.assertEqual(self.original.read_bytes(), self.body)

    def test_fsynced_intent_before_unlink_and_result_after_original_check(self):
        self.seal()
        actual = os.fsync
        existence = []

        def traced(fd):
            existence.append(self.target.exists())
            return actual(fd)

        with mock.patch.object(os, 'fsync', side_effect=traced):
            self.unlink()
        self.assertEqual(existence, [True, False])
        self.assertEqual(self.original.read_bytes(), self.body)

    def test_name_replacement_after_intent_is_refused_and_journal_preserved(self):
        self.seal()
        actual = self.ns['append_synced']

        def replaced(journal, event):
            actual(journal, event)
            if event['phase'] == 'intent':
                replacement = self.target.with_name('replacement')
                replacement.write_bytes(b'authored new unique input\n')
                os.replace(replacement, self.target)

        self.ns['append_synced'] = replaced
        with self.assertRaises(AssertionError):
            self.unlink()
        self.assertEqual(self.target.read_bytes(), b'authored new unique input\n')
        self.assertEqual(json.loads(self.journal.read_text())['phase'], 'intent')

    def test_post_unlink_original_failure_retains_partial_intent(self):
        self.seal()
        actual = os.unlink

        def changed(name, **kwargs):
            actual(name, **kwargs)
            self.original.write_bytes(b'z' * len(self.body))

        with mock.patch.object(os, 'unlink', side_effect=changed):
            with self.assertRaises(AssertionError):
                self.unlink()
        self.assertFalse(self.target.exists())
        self.assertTrue(self.original.exists())
        self.assertEqual(json.loads(self.journal.read_text())['phase'], 'intent')

    def test_scope_exact_count_membership_and_no_duplicate_paths(self):
        self.assertEqual(self.ns['exact_rows']([self.row], self.context, expected=1), [self.row])
        with self.assertRaises(AssertionError):
            self.ns['exact_rows']([self.row], self.context, expected=2)
        with self.assertRaises(AssertionError):
            self.ns['exact_rows']([self.row, self.row], self.context, expected=2)
        self.row['target'] = str(self.base / 'outside-root')
        with self.assertRaises(AssertionError):
            self.ns['exact_rows']([self.row], self.context, expected=1)

    def test_complete_output_forecast_must_fit_before_action(self):
        result = self.ns['output_forecast'](512, [self.row], 32 * 1024 ** 2)
        self.assertGreater(result['totalBytes'], result['reconstructionBytes'] + result['journalBytes'])
        with self.assertRaises(AssertionError):
            self.ns['output_forecast'](32 * 1024 ** 2, [self.row], 32 * 1024 ** 2)

    def test_wrong_root_head_or_attempt_evidence_is_refused(self):
        fixed = self.ns['FIXED']
        plan = {name: {'sha256': value} for name, value in fixed.items()}
        plan.update(candidateRoot='/tmp/walkthu-streaming-resource-policy', originalRoot='/workspace/scratch/indoor-runtime',
                    originalHead='c3aa3244398df8fb8324d4b038a2f4b1ca1ab319', candidateHead='c877869c624dbf3f52198cc1fe5be5a8c9ec9bbd')
        qualification = {'status': 'passed', 'qualifiedRows': 4247, 'candidateRows': 4841,
                         'protectedRows': 589, 'skippedRows': 5, 'qualifiedAllocatedBytes': 212291584,
                         'mutationAdmission': False}
        owner = {'status': 'passed', 'actual_exit': 0, 'source_pre_post_held': True, 'failure': None, 'remaining_owned': {}}
        terminal = {'tool_exit': 0, 'receipt_status': 'passed', 'pins_held': True,
                    'known_pid_absence': {'authored': True}, 'known_group_absence': {'authored': True}}
        fn = self.ns['fixed_evidence_ok']
        self.assertTrue(fn(plan, qualification, owner, terminal))
        self.assertFalse(fn({**plan, 'candidateRoot': '/tmp/other'}, qualification, owner, terminal))
        self.assertFalse(fn({**plan, 'originalHead': 'wrong'}, qualification, owner, terminal))
        self.assertFalse(fn(plan, {**qualification, 'qualifiedRows': 4248}, owner, terminal))
        self.assertFalse(fn(plan, qualification, {**owner, 'source_pre_post_held': False}, terminal))
        self.assertFalse(fn(plan, qualification, owner, {**terminal, 'known_pid_absence': {}}))


if __name__ == '__main__':
    unittest.main()
