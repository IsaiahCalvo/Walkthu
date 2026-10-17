"""Small authored directories only; never resolves the actual application .next."""
import importlib.util
import os
from pathlib import Path
import tempfile
import unittest
from next_binding import NextBinding, identity, snapshot
import derive
import resource_watch

HERE = Path(__file__).resolve().parent


class BindingTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='case-', dir=os.environ['V18_FIXTURE_ROOT'])
        self.base = Path(self.tmp.name)
        self.target = self.base/'old-target'; self.target.mkdir()
        (self.target/'old-body').write_bytes(b'unchanged original output')
        self.link = self.base/'.next'; self.link.symlink_to(self.target, target_is_directory=True)
        self.expected = snapshot(self.link)
        self.keep = self.base/'retained'
        self.binding = NextBinding(self.link, self.keep, self.expected)

    def tearDown(self):
        self.tmp.cleanup()

    def begin(self):
        self.binding.begin()
        (self.link/'fresh').mkdir()
        (self.link/'fresh/body').write_bytes(b'new failed or successful output')

    def test_cutover_preserves_alias_inode_and_target(self):
        self.begin()
        self.assertFalse(self.link.is_symlink())
        self.assertEqual(identity(self.keep/'original.next'), self.expected['link_identity'])
        self.assertEqual((self.target/'old-body').read_bytes(), b'unchanged original output')

    def test_failure_keeps_entire_fresh_tree_and_restores_exact_alias(self):
        self.begin(); before = identity(self.link)
        result = self.binding.finish(False, True)
        self.assertEqual(result['state'], 'failed-output-retained-original-restored')
        self.assertEqual(snapshot(self.link), self.expected)
        self.assertEqual(identity(self.keep/'failed-attempt.next')['ino'], before['ino'])
        self.assertEqual((self.keep/'failed-attempt.next/fresh/body').read_bytes(), b'new failed or successful output')

    def test_success_retains_fresh_and_original_alias_separately(self):
        self.begin(); self.binding.finish(True, True)
        self.assertFalse(self.link.is_symlink())
        self.assertTrue((self.keep/'original.next').is_symlink())
        self.assertFalse((self.keep/'failed-attempt.next').exists())

    def test_changed_target_before_cutover_refuses_without_mutation(self):
        (self.target/'old-body').write_bytes(b'changed')
        with self.assertRaisesRegex(RuntimeError, 'changed before cutover'): self.binding.begin()
        self.assertTrue(self.link.is_symlink()); self.assertFalse(self.keep.exists())

    def test_original_real_directory_refused(self):
        self.link.unlink(); self.link.mkdir()
        with self.assertRaisesRegex(RuntimeError, 'symlink'): self.binding.begin()
        self.assertFalse(self.keep.exists())

    def test_existing_retention_refused(self):
        self.keep.mkdir()
        with self.assertRaisesRegex(RuntimeError, 'fresh'): self.binding.begin()
        self.assertEqual(snapshot(self.link), self.expected)

    def test_foreign_fresh_owner_not_overwritten(self):
        self.begin(); os.rename(self.link, self.base/'detached-owned-output'); self.link.mkdir()
        with self.assertRaisesRegex(RuntimeError, 'owner changed'): self.binding.finish(False, True)
        self.assertTrue((self.keep/'original.next').is_symlink())
        self.assertTrue((self.base/'detached-owned-output/fresh/body').is_file())

    def test_changed_retained_alias_refused(self):
        self.begin(); (self.keep/'original.next').unlink(); (self.keep/'original.next').symlink_to(self.base/'foreign')
        with self.assertRaisesRegex(RuntimeError, 'Retained alias changed'): self.binding.finish(False, True)
        self.assertTrue((self.link/'fresh/body').is_file())

    def test_cleanup_must_complete_before_binding_changes(self):
        self.begin()
        with self.assertRaisesRegex(RuntimeError, 'cleanup'): self.binding.finish(False, False)
        self.assertTrue((self.link/'fresh/body').is_file())

    def test_late_resource_failure_can_demote_success_and_restore(self):
        self.begin(); self.binding.finish(True, True); result = self.binding.finish(False, True)
        self.assertEqual(result['state'], 'failed-output-retained-original-restored')
        self.assertEqual(snapshot(self.link), self.expected)

    def test_target_drift_after_cutover_fails_but_restores_alias(self):
        self.begin(); (self.target/'unexpected').write_bytes(b'external change')
        result = self.binding.finish(True, True)
        self.assertFalse(result['preserved_target_verified'])
        self.assertEqual(identity(self.link), self.expected['link_identity'])
        self.assertTrue((self.keep/'failed-attempt.next/fresh/body').is_file())

    def test_failure_destination_collision_refused(self):
        self.begin(); (self.keep/'failed-attempt.next').mkdir()
        with self.assertRaisesRegex(RuntimeError, 'destination exists'): self.binding.finish(False, True)
        self.assertTrue((self.link/'fresh/body').is_file())

    def test_exact_inverse_preserves_v12_command_and_limits(self):
        body = (HERE/'run.py').read_text()
        for before, after in reversed(derive.EDITS):
            self.assertEqual(body.count(after), 1)
            body = body.replace(after, before, 1)
        self.assertEqual(__import__('hashlib').sha256(body.encode()).hexdigest(),
            __import__('json').loads((HERE/'derivation.json').read_text())['original_sha256'])

    def test_tmp_floor_remains_independent_of_workspace_output(self):
        row = {'anon': 1, 'shmem': 1, 'kernel': 1, 'memory_current': 3,
               'oom': {'oom': 0, 'oom_kill': 0, 'oom_group_kill': 0},
               'tmp_free': 512*1024**2-1, 'overlay_free': 1024**3}
        watch = resource_watch.ResourceWatch(self.base/'sample.jsonl', reader=lambda:row)
        with self.assertRaisesRegex(resource_watch.ResourceLimitError, 'tmp-reserve'): watch.sample('authored')
        self.assertEqual(watch.close()['failure'], 'tmp-reserve')


if __name__ == '__main__':
    unittest.main(verbosity=2)
