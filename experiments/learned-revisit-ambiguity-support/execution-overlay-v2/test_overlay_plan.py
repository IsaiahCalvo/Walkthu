"""Authored storage arithmetic/source-commutation controls; no data/runtime run."""
import ast
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('overlay_actual_source_controls', HERE/'run_actual.py')
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)  # Defines stdlib functions; main/verify/worker never called.
MIB = 1024**2


class OverlayPlanControls(unittest.TestCase):
    def sample(self, **changed):
        return dict(forecast=12*1024**3, tmp_free=512*MIB, overlay_free=128*MIB,
                    output_free=352*MIB, oom=0, oom_kill=0, **changed)

    def test_initial_exact_352mib_boundary(self):
        self.assertIsNone(runner.guard_reason(self.sample()))

    def test_initial_one_byte_below_capacity_refuses(self):
        value = self.sample(); value['output_free'] -= 1
        self.assertEqual(runner.guard_reason(value), 'exact-output-filesystem-reserve')

    def test_runtime_all192mib_output_still_preserves160mib(self):
        initial = self.sample(); current = dict(initial, output_free=160*MIB)
        self.assertIsNone(runner.guard_reason(current, initial))
        current['output_free'] -= 1
        self.assertEqual(runner.guard_reason(current, initial), 'exact-output-filesystem-reserve')

    def test_tmp_stays_independent_at512mib(self):
        current = self.sample(); current['tmp_free'] -= 1
        self.assertEqual(runner.guard_reason(current), 'tmp-reserve')

    def test_source_reserve_not_replaced_by_large_output_volume(self):
        current = self.sample(); current['overlay_free'] -= 1
        self.assertEqual(runner.guard_reason(current), 'source-filesystem-reserve')

    def test_large_tmp_does_not_mask_output_shortfall(self):
        current = self.sample(); current.update(tmp_free=10*1024**3, output_free=351*MIB)
        self.assertEqual(runner.guard_reason(current), 'exact-output-filesystem-reserve')

    def test_memory_equality_fails(self):
        current = self.sample(); current['forecast'] = 15*1024**3
        self.assertEqual(runner.guard_reason(current), 'projected-memory-cap')

    def test_both_oom_counters_are_fatal(self):
        for key in ('oom', 'oom_kill'):
            initial = self.sample(); current = dict(initial); current[key] = 1
            self.assertEqual(runner.guard_reason(current, initial), 'oom-counter-delta')

    def test_actual_output_path_has_its_own_statvfs_call(self):
        class Stats:
            f_bavail = 777
            f_frsize = 4096
        original = Path.read_text
        def text(path, *args, **kwargs):
            if str(path) == '/sys/fs/cgroup/memory.stat':
                return 'anon 1\nshmem 2\nkernel 3\n'
            if str(path) == '/sys/fs/cgroup/memory.events':
                return 'oom 0\noom_kill 0\n'
            return original(path, *args, **kwargs)
        with patch.object(Path, 'read_text', text), patch.object(runner.os, 'statvfs', return_value=Stats()) as statvfs:
            # Existing source directory is merely an authored stand-in for the
            # filesystem call; no real output directory or admission is created.
            result = runner.resources({'forecast_growth_bytes': 100, 'external_output_root': str(HERE)})
            self.assertIn(str(HERE), [c.args[0] for c in statvfs.call_args_list])
            self.assertEqual(result['output_free'], 777*4096)

    def test_worker_and_all_numerical_helpers_are_byte_identical(self):
        old = (HERE.parent/'execution/run_actual.py').read_text()
        new = (HERE/'run_actual.py').read_text()
        def functions(text):
            return {node.name: ast.get_source_segment(text, node) for node in ast.parse(text).body
                    if isinstance(node, ast.FunctionDef)}
        a, b = functions(old), functions(new)
        for name in ('worker', 'verify', 'load', 'write', 'sha', 'limits', 'check_outputs'):
            self.assertEqual(a[name], b[name], name)
        self.assertIn('guard_reason', b)


if __name__ == '__main__':
    unittest.main(verbosity=2)
