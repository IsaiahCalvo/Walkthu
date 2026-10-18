"""Authored guards of exact read-only qualifier helpers; no real root access."""
import ast
import hashlib
import os
from pathlib import Path
import stat
import tempfile
import unittest

SOURCE = Path(__file__).with_name('qualify-resource-partial-checkout.py')


class Qualification(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='walkthu-resource-duplicate-authored-')
        self.base = Path(self.temp.name)
        self.original = self.base / 'original/input.txt'
        self.target = self.base / 'new-copy/input.txt'
        self.original.parent.mkdir()
        self.target.parent.mkdir()
        self.original.write_bytes(b'authored immutable ordinary input\n')
        self.target.write_bytes(self.original.read_bytes())
        self.body = self.original.read_bytes()
        self.blob = hashlib.sha1(('blob ' + str(len(self.body)) + '\0').encode() + self.body).hexdigest()
        self.intended = {'mode': '100644', 'kind': 'blob', 'blob': self.blob}
        parsed = ast.parse(SOURCE.read_text())
        names = {'stable_stat', 'parent_fd', 'protection_reason', 'open_hashed',
                 'close_hashed', 'qualify_pair', 'terminal_ok'}
        selected = ast.Module(body=[node for node in parsed.body
                                   if isinstance(node, ast.FunctionDef) and node.name in names], type_ignores=[])
        self.ns = {'os': os, 'Path': Path, 'stat': stat, 'hashlib': hashlib, 'M': 1024 ** 2}
        exec(compile(selected, str(SOURCE), 'exec'), self.ns)

    def tearDown(self):
        self.temp.cleanup()

    def row(self):
        s = self.target.stat()
        return {'identity': [s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_mode]}

    def qualify(self, row=None):
        return self.ns['qualify_pair'](self.original, self.target, row or self.row(), self.intended)

    def test_distinct_same_body_git_and_sha_qualifies(self):
        result = self.qualify()
        self.assertEqual(result['sha256'], hashlib.sha256(self.body).hexdigest())
        self.assertEqual(result['gitBlob'], self.blob)
        self.assertNotEqual(result['sourceStat']['st_ino'], result['targetStat']['st_ino'])
        self.assertTrue(self.original.exists() and self.target.exists())

    def test_modified_target_with_fresh_metadata_is_not_a_duplicate(self):
        self.target.write_bytes(b'x' * len(self.body))
        with self.assertRaises(AssertionError):
            self.qualify()

    def test_wrong_git_blob_is_refused_even_with_identical_body(self):
        self.intended['blob'] = 'authored-wrong-git-blob'
        with self.assertRaises(AssertionError):
            self.qualify()

    def test_replaced_same_body_inode_is_refused(self):
        row = self.row()
        replacement = self.target.with_name('replacement')
        replacement.write_bytes(self.body)
        os.replace(replacement, self.target)
        with self.assertRaises(AssertionError):
            self.qualify(row)

    def test_symlink_original_leaf_and_parent_are_refused(self):
        old = self.original.with_name('held-original')
        self.original.rename(old)
        self.original.symlink_to(old)
        with self.assertRaises(OSError):
            self.qualify()
        self.original.unlink()
        old.rename(self.original)
        held = self.original.parent.with_name('held-directory')
        self.original.parent.rename(held)
        self.original.parent.symlink_to(held, target_is_directory=True)
        with self.assertRaises(OSError):
            self.qualify()

    def test_target_shared_inode_is_refused(self):
        self.target.unlink()
        self.target.hardlink_to(self.original)
        with self.assertRaises(AssertionError):
            self.qualify()

    def test_executable_mode_mismatch_is_refused(self):
        self.target.chmod(0o755)
        with self.assertRaises(AssertionError):
            self.qualify()

    def test_original_change_after_hash_is_refused(self):
        actual = self.ns['open_hashed']

        def changed(path, *args, **kwargs):
            result = actual(path, *args, **kwargs)
            if Path(path) == self.target:
                self.original.write_bytes(b'y' * len(self.body))
            return result

        self.ns['open_hashed'] = changed
        with self.assertRaises(AssertionError):
            self.qualify()

    def test_protection_union_and_raw_cache_build_license(self):
        protect = self.ns['protection_reason']
        for relative in ('experiments/fixture.txt', 'owned/exact.txt', 'apps/web/.next/output',
                         'docs/research/build/proof.json', 'node_modules/cache/file',
                         'LICENSE', 'docs/private-trace.json', 'records/raw-data.json', 'recording.wav'):
            self.assertIsNotNone(protect(relative, ['experiments/'], {'owned/exact.txt'}), relative)
        self.assertIsNone(protect('apps/web/src/ordinary.ts', ['experiments/'], set()))

    def test_path_traversal_is_refused(self):
        for relative in ('../input', '/tmp/input', ''):
            with self.assertRaises(AssertionError):
                self.ns['protection_reason'](relative, [], set())

    def test_only_exact_successful_endurance_evidence_is_accepted(self):
        receipt = {'success': True, 'sourcePreHeld': True, 'sourcePostHeld': True,
                   'expectedCommandOutcomeHeld': True, 'commandExitCode': 0,
                   'knownEpochsRemaining': [], 'remainingGroup': [], 'planSha256': 'authored-pin',
                   'oomAfter': {'oom': '0', 'oom_kill': '0', 'oom_group_kill': '0'}}
        self.assertTrue(self.ns['terminal_ok'](receipt, 'authored-pin'))
        for key in ('success', 'sourcePreHeld', 'sourcePostHeld', 'expectedCommandOutcomeHeld'):
            changed = {**receipt, key: False}
            self.assertFalse(self.ns['terminal_ok'](changed, 'authored-pin'))
        self.assertFalse(self.ns['terminal_ok'](receipt, 'wrong-pin'))
        self.assertFalse(self.ns['terminal_ok']({**receipt, 'knownEpochsRemaining': [{'pid': 123}]}, 'authored-pin'))


if __name__ == '__main__':
    unittest.main()
