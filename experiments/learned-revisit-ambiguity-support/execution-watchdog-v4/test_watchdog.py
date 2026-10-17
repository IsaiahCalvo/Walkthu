"""Fourteen UNRUN authored controls; includes real-clock delayed observations."""
import importlib.util
from pathlib import Path
import time
import unittest

HERE = Path(__file__).resolve().parent


def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    result = importlib.util.module_from_spec(spec); spec.loader.exec_module(result)
    return result


outer = module('authored_v4_outer', HERE/'run_actual.py')
legacy = module('authored_v3_control_cases', HERE.parent/'execution-watchdog-v3/test_watchdog.py')
legacy.outer = outer  # Exercise all12 existing cases against the corrected owner.


class WatchdogV4Controls(legacy.WatchdogControls):
    def test_late_observed_zero_exit_cannot_spend_cleanup_reserve(self):
        def delayed(phase, deadline, started, observations, exit_code):
            if phase == 'work':
                time.sleep(1.1)  # Authored observer stall, no clock override.
            return outer.observe_completion(phase, deadline, started, observations, exit_code)
        result = outer.supervise([outer.PYTHON, '-B', '-c', 'pass'], self.output, '0'*64,
            budgets=(1, 1, 1, .3), probe=legacy.authored_probe, bootstrap=False, completion_observer=delayed)
        self.assertEqual(result['actual_inner_exit'], 0)
        self.assertEqual(result['status'], 'failed')
        self.assertFalse(result['phase_observations']['work']['within_declared_phase'])
        self.assertIn('work completion observed', result['error'])
        self.assertEqual(result['final_owned'], [])

    def test_late_publisher_return_rejected_even_with_zero_exit(self):
        def delayed(phase, deadline, started, observations, exit_code):
            if phase == 'publication':
                time.sleep(1.1)  # Real delayed completion observation, not fake time.
            return outer.observe_completion(phase, deadline, started, observations, exit_code)
        result = outer.supervise([outer.PYTHON, '-B', '-c', self.valid_fixture()], self.output, '0'*64,
            budgets=(1, 1, 1, .4), probe=legacy.authored_probe, bootstrap=False, completion_observer=delayed)
        self.assertEqual(result['actual_inner_exit'], 0)
        self.assertEqual(result['publisher_exit'], 0)
        self.assertEqual(result['status'], 'failed')
        self.assertFalse(result['phase_observations']['publication']['within_declared_phase'])
        self.assertIn('publication', result['error'])
        self.assertEqual(result['final_owned'], [])


if __name__ == '__main__':
    unittest.main(verbosity=2)
