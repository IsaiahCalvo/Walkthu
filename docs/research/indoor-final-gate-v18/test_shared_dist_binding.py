"""Authored tiny outputs only; never touches ROOT outputs or invokes Node/build."""
import ast
import os
from pathlib import Path
import tempfile
import unittest
from next_binding import NextBinding, identity, snapshot, WORKSPACE_ADMISSION_BYTES, require_workspace_admission
from shared_dist_binding import SharedDistBinding, snapshot_directory, BuildInfoBinding, snapshot_build_info
import derive

HERE = Path(__file__).resolve().parent


class SharedDistTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='shared-dist-', dir=os.environ['V18_FIXTURE_ROOT'])
        self.base = Path(self.temp.name)
        self.dist = self.base/'dist'; self.dist.mkdir()
        (self.dist/'old.js').write_bytes(b'old generated artifact')
        self.expected = snapshot_directory(self.dist)
        self.retained = self.base/'retained'
        self.binding = SharedDistBinding(self.dist, self.retained, self.expected)

    def tearDown(self):
        self.temp.cleanup()

    def begin(self):
        self.binding.begin(); (self.dist/'new.js').write_bytes(b'new generated artifact')

    def test_success_retains_old_bytes_and_keeps_new_output(self):
        self.begin(); new_identity = identity(self.dist)
        self.assertTrue(self.binding.finish(True, True)['preserved_target_verified'])
        self.assertEqual(snapshot_directory(self.retained/'original.dist'), self.expected)
        self.assertEqual(identity(self.dist), new_identity)
        self.assertEqual((self.dist/'new.js').read_bytes(), b'new generated artifact')

    def test_failure_retains_new_bytes_and_restores_original_inode(self):
        self.begin(); fresh = identity(self.dist)
        self.binding.finish(False, True)
        self.assertEqual(snapshot_directory(self.dist), self.expected)
        self.assertEqual(identity(self.retained/'failed-attempt.dist'), fresh)
        self.assertEqual((self.retained/'failed-attempt.dist/new.js').read_bytes(), b'new generated artifact')

    def test_unconfirmed_cleanup_and_foreign_owner_refuse_overwrite(self):
        self.begin()
        with self.assertRaisesRegex(RuntimeError, 'cleanup'): self.binding.finish(False, False)
        os.rename(self.dist, self.base/'detached-fresh'); self.dist.mkdir()
        with self.assertRaisesRegex(RuntimeError, 'owner changed'): self.binding.finish(False, True)
        self.assertEqual(snapshot_directory(self.retained/'original.dist'), self.expected)
        self.assertTrue((self.base/'detached-fresh/new.js').is_file())

    def test_preserved_drift_denies_success_and_retains_all_outputs(self):
        self.begin(); (self.retained/'original.dist/old.js').write_bytes(b'foreign write')
        result = self.binding.finish(True, True)
        self.assertFalse(result['preserved_target_verified'])
        self.assertEqual((self.dist/'old.js').read_bytes(), b'foreign write')
        self.assertTrue((self.retained/'failed-attempt.dist/new.js').is_file())

    def test_late_failure_demotes_success_and_restores_original(self):
        self.begin(); self.binding.finish(True, True); self.binding.finish(False, True)
        self.assertEqual(snapshot_directory(self.dist), self.expected)
        self.assertTrue((self.retained/'failed-attempt.dist/new.js').is_file())

    def test_failed_second_cutover_restores_already_cut_over_next(self):
        oldnext = self.base/'old-next'; oldnext.mkdir(); (oldnext/'old').write_bytes(b'old Next')
        link = self.base/'.next'; link.symlink_to(oldnext, target_is_directory=True)
        expected = snapshot(link); nxt = NextBinding(link, self.base/'next-retained', expected)
        nxt.begin(); (self.dist/'old.js').write_bytes(b'changed before dist cutover')
        with self.assertRaisesRegex(RuntimeError, 'changed before'): self.binding.begin()
        nxt.finish(False, True)
        self.assertEqual(snapshot(link), expected)
        self.assertFalse(self.retained.exists())

    def test_rename_boundary_collision_and_original_symlink_refuse(self):
        self.retained.mkdir()
        with self.assertRaisesRegex(RuntimeError, 'fresh'): self.binding.begin()
        original = self.base/'original'; os.rename(self.dist, original); self.dist.symlink_to(original)
        with self.assertRaisesRegex(RuntimeError, 'real shared'): snapshot_directory(self.dist)
        self.assertEqual((original/'old.js').read_bytes(), b'old generated artifact')
        require_workspace_admission(WORKSPACE_ADMISSION_BYTES)
        with self.assertRaises(RuntimeError): require_workspace_admission(WORKSPACE_ADMISSION_BYTES-1)

    def test_build_info_success_then_late_failure_restores_exact_original(self):
        cache = self.base/'tsconfig.tsbuildinfo'; cache.write_bytes(b'old cache')
        expected = snapshot_build_info(cache)
        binding = BuildInfoBinding(cache, self.base/'cache-retained', expected)
        binding.begin(); fresh = identity(cache); cache.write_bytes(b'new cache')
        binding.finish(True, True)
        self.assertEqual(snapshot_build_info(binding.saved), expected)
        self.assertEqual(cache.read_bytes(), b'new cache')
        binding.finish(False, True)
        self.assertEqual(snapshot_build_info(cache), expected)
        self.assertEqual(identity(binding.failed)['ino'], fresh['ino'])
        self.assertEqual(binding.failed.read_bytes(), b'new cache')

    def test_build_info_foreign_owner_and_unconfirmed_cleanup_refuse(self):
        cache = self.base/'tsconfig.tsbuildinfo'; cache.write_bytes(b'old cache')
        expected = snapshot_build_info(cache)
        binding = BuildInfoBinding(cache, self.base/'cache-retained', expected)
        binding.begin()
        with self.assertRaisesRegex(RuntimeError, 'cleanup'): binding.finish(False, False)
        os.rename(cache, self.base/'detached-cache'); cache.write_bytes(b'foreign cache')
        with self.assertRaisesRegex(RuntimeError, 'owner changed'): binding.finish(False, True)
        self.assertEqual(snapshot_build_info(binding.saved), expected)
        self.assertEqual(cache.read_bytes(), b'foreign cache')

    def test_exact_derivation_and_all_workspace_temporary_bindings(self):
        body = (HERE/'run.py').read_text()
        env = next(n.value for n in ast.walk(ast.parse(body)) if isinstance(n, ast.Assign)
                   and any(isinstance(t, ast.Name)and t.id=='env'for t in n.targets))
        bindings = {k.value:ast.unparse(v)for k,v in zip(env.keys,env.values)if isinstance(k,ast.Constant)}
        for name in ('TMPDIR','TMP','TEMP'): self.assertEqual(bindings[name], 'str(temporary)')
        self.assertEqual(bindings['NODE_COMPILE_CACHE'], "str(temporary / 'node-compile-cache')")
        for before, after in reversed(derive.EDITS):
            self.assertEqual(body.count(after), 1); body = body.replace(after, before, 1)
        self.assertEqual(__import__('hashlib').sha256(body.encode()).hexdigest(),
            __import__('json').loads((HERE/'derivation.json').read_text())['original_sha256'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
