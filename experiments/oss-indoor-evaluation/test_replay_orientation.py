"""Verify the causal join independently of the private phone recording."""
import unittest

from replay_orientation import prepare


def event(kind, timestamp, elapsed):
    return {"type": kind, "elapsedMs": elapsed,
            "data": {"timestamp": timestamp, "x": 0, "y": 0, "z": -1}}


class CausalJoinTests(unittest.TestCase):
    def test_future_measurement_and_later_arrival_are_never_used(self):
        rows, meta, result = prepare([
            event("acceleration", 0.95, 1), event("gyroscope", 0.95, 2),
            event("acceleration", 1.10, 3),  # received but future at gyro 1.0
            event("magnetometer", 1.10, 4),
            event("gyroscope", 1.00, 5),
            event("magnetometer", 0.99, 6),  # later arrival cannot affect prior output
        ], -1)
        self.assertEqual(len(rows), 1)
        self.assertEqual(meta[0]["accel_timestamp"], 0.95)
        self.assertIsNone(meta[0]["mag_timestamp"])
        self.assertEqual(result["streams"]["magnetometer"]["out_of_order"], 1)

    def test_gap_restarts_instead_of_integrating_missing_time(self):
        rows, meta, result = prepare([
            event("acceleration", 0.0, 1), event("gyroscope", 0.0, 2),
            event("acceleration", 0.05, 3), event("gyroscope", 0.05, 4),
            event("acceleration", 2.0, 5), event("gyroscope", 2.0, 6),
            event("acceleration", 2.05, 7), event("gyroscope", 2.05, 8),
        ], -1)
        self.assertEqual(len(rows), 2)
        self.assertTrue(all(m["reset"] for m in meta))
        self.assertEqual(result["skipped"]["gyro_gap_restart"], 1)

    def test_duplicate_gyro_and_stale_acceleration_are_rejected(self):
        rows, _, result = prepare([
            event("acceleration", 0, 1), event("gyroscope", 0, 2),
            event("gyroscope", 0.1, 3), event("gyroscope", 0.1, 4),
            event("gyroscope", 0.2, 5), event("gyroscope", 0.3, 6),
        ], -1)
        self.assertEqual(len(rows), 2)
        self.assertEqual(result["streams"]["gyroscope"]["duplicate"], 1)
        self.assertEqual(result["skipped"]["missing_or_stale_acceleration"], 1)


if __name__ == "__main__":
    unittest.main()
