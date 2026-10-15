import math
import unittest
from dataclasses import replace
from adapter import G, Acceleration, Attitude, AxisInputAdapter, logger_rotation, rotate


def attitude(t=10., receipt=1., p=0., r=0., y=0., **changes):
    return Attitude(t, receipt, p, r, y, f'attitude-{t}', **changes)


def acceleration(t=10., receipt=1.1, xyz=(0., 0., G), **changes):
    return Acceleration(t, receipt, xyz, f'acceleration-{t}', **changes)


class RotationTests(unittest.TestCase):
    def assertVector(self, a, b):
        for x, y in zip(a, b):
            self.assertAlmostEqual(x, y, places=10)

    def test_identity_and_yaw_quarter_turn(self):
        self.assertVector(rotate(logger_rotation(0, 0, 0), (1, 2, 3)), (1, 2, 3))
        self.assertVector(rotate(logger_rotation(0, 0, 90), (1, 0, 0)), (0, 1, 0))

    def test_pitch_and_roll_quarter_turns(self):
        self.assertVector(rotate(logger_rotation(90, 0, 0), (0, 1, 0)), (0, 0, 1))
        self.assertVector(rotate(logger_rotation(0, 90, 0), (1, 0, 0)), (0, 0, -1))

    def test_mixed_rotations_preserve_norm_and_are_orthogonal(self):
        matrix = logger_rotation(31, -22, 117)
        self.assertAlmostEqual(math.hypot(*rotate(matrix, (2, -5, 7))), math.sqrt(78))
        for i in range(3):
            for j in range(3):
                self.assertAlmostEqual(sum(matrix[k][i]*matrix[k][j] for k in range(3)), float(i == j))

    def test_android_orientation_roundtrip_has_logger_signs(self):
        for p, r, y in [(31, -22, 117), (-47, 63, -155), (0, 0, 90)]:
            m = logger_rotation(p, r, y)
            self.assertAlmostEqual(-math.degrees(math.asin(-m[2][1])), p)
            self.assertAlmostEqual(math.degrees(math.atan2(-m[2][0], m[2][2])), r)
            self.assertAlmostEqual(-math.degrees(math.atan2(m[0][1], m[1][1])), y)

    def test_tilted_static_gravity_becomes_zero_linear(self):
        for p, r, y in [(0, 0, 0), (60, -32, 127), (-45, 73, -116)]:
            m = logger_rotation(p, r, y)
            gravity_device = tuple(G*m[2][i] for i in range(3))
            adapter = AxisInputAdapter('documented-hypothesis')
            adapter.accept_attitude(attitude(p=p, r=r, y=y))
            result = adapter.accept_acceleration(acceleration(xyz=gravity_device))
            self.assertVector(result['linear_world_acceleration_mps2'], (0, 0, 0))

    def test_dynamic_world_signal_survives_phone_rotation(self):
        target = (1., -2., G+0.3)
        for p, r, y in [(0, 0, 0), (35, -60, 90)]:
            m = logger_rotation(p, r, y)
            device = tuple(sum(m[j][i]*target[j] for j in range(3)) for i in range(3))
            adapter = AxisInputAdapter('documented-hypothesis')
            adapter.accept_attitude(attitude(p=p, r=r, y=y))
            out = adapter.accept_acceleration(acceleration(xyz=device))
            self.assertVector(out['linear_world_acceleration_mps2'], (1., -2., 0.3))


class CausalAdapterTests(unittest.TestCase):
    def test_strict_default_does_not_promote_documentation_to_binary_proof(self):
        adapter = AxisInputAdapter()
        adapter.accept_attitude(attitude())
        result = adapter.accept_acceleration(acceleration())
        self.assertIsNone(result['packet'])
        self.assertFalse(result['physical_qualification_verified'])

    def test_future_native_attitude_already_received_is_still_excluded(self):
        adapter = AxisInputAdapter('documented-hypothesis')
        adapter.accept_attitude(attitude(t=10.02))
        self.assertIsNone(adapter.accept_acceleration(acceleration(t=10.01))['packet'])

    def test_later_receipt_cannot_rewrite_preceding_estimate(self):
        adapter = AxisInputAdapter('documented-hypothesis')
        earlier = adapter.accept_acceleration(acceleration())
        adapter.accept_attitude(attitude(receipt=1.2))
        self.assertIsNone(earlier['packet'])

    def test_latest_eligible_attitude_not_future_sample_is_used(self):
        adapter = AxisInputAdapter('documented-hypothesis')
        adapter.accept_attitude(attitude(t=10., receipt=1.))
        adapter.accept_attitude(attitude(t=10.04, receipt=1.01, y=90))
        result = adapter.accept_acceleration(acceleration(t=10.02, receipt=1.02))
        self.assertEqual(result['attitude_sample_id'], 'attitude-10.0')

    def test_clock_epoch_and_frame_mismatches_remain_unknown(self):
        for change in ({'clock_id':'other'}, {'epoch':'new'}, {'frame_id':'other'}):
            adapter = AxisInputAdapter('documented-hypothesis')
            adapter.accept_attitude(attitude())
            self.assertIsNone(adapter.accept_acceleration(acceleration(**change))['packet'])

    def test_native_and_receipt_epochs_stay_separate(self):
        adapter = AxisInputAdapter('documented-hypothesis')
        adapter.accept_attitude(attitude(t=200000., receipt=1.))
        packet = adapter.accept_acceleration(acceleration(t=200000.01, receipt=1.02))['packet']
        self.assertEqual(packet['source_ms'], 200000010.)
        self.assertEqual(packet['received_ms'], 1020.)
        self.assertEqual(packet['qualification_tier'], 'conditional_analytic_model_not_verified_device')

    def test_stale_attitude_and_gimbal_lock_abstain(self):
        for prior, later, reason in [(attitude(), acceleration(t=10.5), 'stale_native_attitude'),
                                     (attitude(p=90), acceleration(), 'near_euler_gimbal_lock')]:
            adapter = AxisInputAdapter('documented-hypothesis')
            adapter.accept_attitude(prior)
            self.assertEqual(adapter.accept_acceleration(later)['reason'], reason)

    def test_same_receipt_timestamp_with_advancing_native_is_valid(self):
        adapter = AxisInputAdapter('documented-hypothesis')
        adapter.accept_attitude(attitude(receipt=1.))
        a = adapter.accept_acceleration(acceleration(t=10., receipt=1.))
        b = adapter.accept_acceleration(acceleration(t=10.02, receipt=1.))
        self.assertIsNotNone(a['packet'])
        self.assertIsNotNone(b['packet'])

    def test_nonfinite_and_nonincreasing_samples_are_rejected(self):
        adapter = AxisInputAdapter('documented-hypothesis')
        self.assertEqual(adapter.accept_attitude(attitude(p=float('nan'))), 'invalid_euler')
        self.assertEqual(adapter.accept_attitude(attitude()), 'buffered')
        self.assertEqual(adapter.accept_attitude(attitude()), 'nonincreasing_attitude_native_time')
        adapter.accept_acceleration(acceleration())
        self.assertEqual(adapter.accept_acceleration(acceleration())['reason'], 'nonincreasing_acceleration_native_time')
        self.assertEqual(adapter.accept_acceleration(acceleration(t=float('inf')))['reason'], 'invalid_timestamp')

    def test_rejected_attitude_breaks_segment_without_erasing_native_watermark(self):
        adapter = AxisInputAdapter('documented-hypothesis')
        adapter.accept_attitude(attitude())
        self.assertEqual(adapter.accept_attitude(attitude(t=10.01, receipt=1.01, p=float('nan'))), 'invalid_euler')
        self.assertIsNone(adapter.accept_acceleration(acceleration(t=10.02, receipt=1.02))['packet'])
        self.assertEqual(adapter.accept_attitude(attitude(t=9.9, receipt=1.03)), 'nonincreasing_attitude_native_time')
        self.assertEqual(adapter.accept_attitude(attitude(t=10.03, receipt=1.04)), 'buffered')
        self.assertIsNotNone(adapter.accept_acceleration(acceleration(t=10.04, receipt=1.05))['packet'])

    def test_malformed_vector_and_unrepresentable_clock_are_unknown(self):
        adapter = AxisInputAdapter('documented-hypothesis')
        self.assertEqual(adapter.accept_acceleration(acceleration(xyz=None))['reason'], 'invalid_acceleration')
        self.assertEqual(adapter.accept_acceleration(acceleration(t=10**1000))['reason'], 'invalid_timestamp')

    def test_numeric_overflow_cannot_emit_nonfinite_packet(self):
        adapter = AxisInputAdapter('documented-hypothesis')
        adapter.accept_attitude(attitude(y=45))
        result = adapter.accept_acceleration(acceleration(xyz=(1.7e308, 1.7e308, 0.)))
        self.assertEqual(result['reason'], 'numeric_overflow')
        self.assertIsNone(result['packet'])

    def test_constructor_rejects_invalid_policy_parameters(self):
        for kwargs in ({'mode':'automatic'}, {'max_attitude_age_s':float('inf')},
                       {'max_attitude_age_s':False}, {'buffer_size':0}):
            with self.assertRaises(ValueError):
                AxisInputAdapter(**kwargs)


if __name__ == '__main__':
    unittest.main()
