"""Authored clock/resource polling controls; no emulator or Android outcome."""
import unittest
from run import guarded_pause


class GuardedPauseControls(unittest.TestCase):
    def test_half_second_observation_preserves_two_second_query_pause(self):
        clock = [0.0]
        observations, sleeps = [], []
        def sleep(seconds):
            sleeps.append(seconds)
            clock[0] += seconds
        guarded_pause(2, lambda: observations.append(clock[0]), lambda: clock[0], sleep)
        self.assertEqual(observations, [0, .5, 1, 1.5, 2])
        self.assertEqual(sleeps, [.5, .5, .5, .5])
        self.assertEqual(clock[0], 2)

    def test_resource_failure_interrupts_pause_without_adding_commands(self):
        clock = [0.0]
        def guard():
            if clock[0] >= 1:
                raise RuntimeError('authored-memory-limit')
        def sleep(seconds):
            clock[0] += seconds
        with self.assertRaisesRegex(RuntimeError, 'authored-memory-limit'):
            guarded_pause(2, guard, lambda: clock[0], sleep)
        self.assertEqual(clock[0], 1)

    def test_zero_pause_still_checks_actual_guard(self):
        calls = []
        guarded_pause(0, lambda: calls.append('checked'), lambda: 1,
                      lambda _: self.fail('zero pause slept'))
        self.assertEqual(calls, ['checked'])
