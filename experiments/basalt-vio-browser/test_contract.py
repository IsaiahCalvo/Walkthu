"""Authored parity faults; no source dataset or estimator execution."""
import copy
import unittest
from score import load_comparison


class ComparisonTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.parity = load_comparison()

    def row(self):
        value = {name: None for name in self.parity.FIELDS}
        value.update(target_ns=1600000000000000001, consumed_imu_ns=1600000000002500001,
                     native_qualified_position=False, finite=True, position=[0., 0., 0.],
                     quaternion_wxyz=[1., 0., 0., 0.], emission_steady_ns=1,
                     receipt_steady_ns=2, revision=0)
        return value

    def test_exact_clock_one_nanosecond_and_float_faults(self):
        original = self.row()
        for value in [original['target_ns'] + 1, float(original['target_ns'])]:
            changed = dict(original, target_ns=value)
            self.assertFalse(self.parity.compare([original], [changed])['passed'])

    def test_missing_extra_duplicate_targets_fail(self):
        self.assertFalse(self.parity.coverage([1, 2], [dict(target_ns=2)])['passed'])
        self.assertFalse(self.parity.coverage([1, 2], [dict(target_ns=1), dict(target_ns=1)])['passed'])
        self.assertFalse(self.parity.coverage([1], [dict(target_ns=1), dict(target_ns=2)])['passed'])

    def test_future_backfill_and_native_qualification_fail(self):
        original = self.row()
        for key, value in [('revision', 1), ('native_qualified_position', True), ('consumed_imu_ns', original['consumed_imu_ns'] + 1)]:
            changed = dict(original, **{key: value})
            self.assertFalse(self.parity.compare([original], [changed])['passed'])

    def test_prefix_has_tighter_unchanged_numeric_tolerance(self):
        original = self.row()
        changed = copy.deepcopy(original)
        changed['position'][0] = 1e-8
        self.assertTrue(self.parity.compare([original], [changed])['passed'])
        self.assertFalse(self.parity.compare([original], [changed], True)['passed'])


if __name__ == '__main__':
    unittest.main()
