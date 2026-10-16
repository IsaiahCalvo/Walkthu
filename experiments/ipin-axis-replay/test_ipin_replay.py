from dataclasses import dataclass
import math
import unittest

from adapter import G
from run_public import replay


@dataclass
class Event:
    t: float
    kind: str
    native_time: float | None
    values: dict
    raw: list | None = None
    event_id: str = 'synthetic'


def orientation(t, native, yaw=0.):
    return Event(t, 'orientation', native, {}, ['AHRS', str(t), str(native), '0', '0', str(yaw)])


def acceleration(t, native, x=0.):
    return Event(t, 'acceleration', native, {'x':x, 'y':0., 'z':G})


class ReplayTests(unittest.TestCase):
    def test_missing_attitude_never_becomes_raw_xyz_axis(self):
        events = [acceleration(i*.02, 200000+i*.02, math.sin(i)) for i in range(150)]
        result = replay(events)
        self.assertEqual(result['conditional_queries_with_two_axes'], 0)
        self.assertEqual(result['signed_walking_heading_outputs'], 0)
        self.assertEqual(result['position_outputs'], 0)

    def test_qualified_analytic_signal_exercises_real_adapter_and_axis_together(self):
        events = []
        for i in range(150):
            t, native = i*.02, 200000+i*.02
            events.extend([orientation(t, native, yaw=90), acceleration(t, native, math.sin(i*.5))])
        result = replay(events)
        self.assertGreater(result['conditional_queries_with_two_axes'], 0)
        self.assertEqual(result['strict_axis_outputs'], 0)
        self.assertEqual(result['signed_walking_heading_outputs'], 0)
        self.assertEqual(result['position_outputs'], 0)
        self.assertAlmostEqual(result['conditional_world_vertical_acceleration_mps2']['mean'], G)

    def test_bad_native_timestamps_do_not_crash_or_poison_query_bookkeeping(self):
        events = [acceleration(0., 10.), acceleration(.1, None), acceleration(.2, float('nan')),
                  acceleration(.3, 9.), acceleration(.4, 10.4)]
        result = replay(events)
        self.assertEqual(result['invalid_native_query_timestamps'], 3)
        self.assertEqual(result['nonincreasing_native_query_observations'], 1)
        self.assertEqual(result['conditional_axis_queries_at_observations'], 2)

    def test_receipt_reordering_fails_instead_of_sorting_future_data_into_past(self):
        with self.assertRaises(ValueError):
            replay([acceleration(1., 200001.), orientation(.9, 200000.9)])


if __name__ == '__main__':
    unittest.main()
