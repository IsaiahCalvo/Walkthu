import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import subprocess
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('native_continuation', Path(__file__).with_name('continuation.py'))
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)


class ContinuationControls(unittest.TestCase):
    def actions(self):
        compiler = '/usr/bin/x86_64-linux-gnu-g++-14'
        return [compiler + ' -o ' + p + ' -c authored.cpp' for p in sorted(runner.EXPECTED_COMPILES)] + [
            ': && ' + compiler + ' -o frontend_scalar authored.o && :',
            ': && ' + compiler + ' -o detector_compare authored.o && :']

    def test_exact_remaining_actions_accept(self):
        runner.validate_plan(self.actions())

    def test_regeneration_or_reused_object_rebuild_reject(self):
        actions = self.actions()
        with self.assertRaises(ValueError):
            runner.validate_plan(actions + ['cmake --regenerate-during-build'])
        actions[0] = actions[0].replace(sorted(runner.EXPECTED_COMPILES)[0], 'CMakeFiles/frontend_threaded.dir/probe.cpp.o')
        with self.assertRaises(ValueError):
            runner.validate_plan(actions)

    def test_cache_bytes_and_unpinned_headers_reject(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'input.h'
            path.write_text('original input')
            pins = {str(path): runner.sha(path)}
            runner.check_hashes(pins)
            runner.require_pinned_dependency(path, {str(path.resolve()): runner.sha(path)}, set())
            with self.assertRaisesRegex(ValueError, 'not pre-pinned'):
                runner.require_pinned_dependency(path, {}, set())
            path.write_text('changed actual cached input')
            with self.assertRaisesRegex(ValueError, 'changed'):
                runner.check_hashes(pins)

    def test_deadline_rejects_hashing_before_more_work(self):
        with patch.object(runner, 'DEADLINE', 1), patch.object(runner.time, 'monotonic', return_value=2):
            with self.assertRaises(TimeoutError):
                runner.remaining_time()

    def test_inherited_git_wait_uses_remaining_deadline(self):
        with patch.object(runner, 'DEADLINE', 4), patch.object(runner.time, 'monotonic', return_value=2), patch.object(runner.subprocess, 'check_output', side_effect=subprocess.TimeoutExpired('git', 2)) as child:
            with self.assertRaises(subprocess.TimeoutExpired):
                runner.bounded_git_output(['git', '-C', 'authored-source', 'status', '--porcelain'], text=True)
            self.assertEqual(child.call_args.kwargs['timeout'], 2)

    def test_failure_keeps_uuid_seven_unexecuted_and_original_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            here = Path(directory) / 'repo'
            (here / 'results').mkdir(parents=True)
            frozen = here / 'continuation-freeze.json'
            frozen.write_text('{}')
            original = here / 'results/native-build.json'
            original.write_text('preserved failed original attempt')
            with patch.object(runner, 'RESULTS', here / 'results'), patch.object(runner, 'FREEZE', frozen), patch.object(runner.original, 'HERE', here), patch.object(runner, 'build', side_effect=ValueError('authored rejection')):
                self.assertEqual(runner.dispatch('build'), 1)
            state = json.loads((here / 'results/continuation-build.json').read_text())
            self.assertEqual(len(state['action_id']), 32)
            self.assertEqual(state['status'], 'failed')
            self.assertEqual(len(state['jobs']), 7)
            self.assertTrue(all(x['status'] == 'not-executed' for x in state['jobs'].values()))
            self.assertEqual(original.read_text(), 'preserved failed original attempt')


if __name__ == '__main__':
    unittest.main()
