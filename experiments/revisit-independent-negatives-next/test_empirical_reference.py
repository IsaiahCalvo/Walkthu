# SPDX-License-Identifier: MIT
"""Authored controls; no customer/raw data. Not executed until bounded gate admits."""
import hashlib
from io import StringIO
import unittest

from empirical_reference import Window, Query, ReferenceRow, close_inventory, evaluate
from uav_source import raw_rm3100, textual_header, raw_groundstation


class EmpiricalControls(unittest.TestCase):
    def setUp(self):
        self.old = Window('old', 'enrollment', 'chrony-epoch-declared', tuple(range(0, 16_000_000_000, 1_000_000_000)))
        self.new = Window('new', 'heldout', 'chrony-epoch-declared', tuple(range(60_000_000_000, 76_000_000_000, 1_000_000_000)))

    def rows(self, window, x=0, frame='declared-optitrack-frame', bad=None):
        # Dense enough source bracket/gap coverage; this is synthetic known input.
        return [ReferenceRow(window.episode, window.clock, frame, t, (x, 0, 0), t != bad)
                for t in range(window.sample_ns[0], window.sample_ns[-1] + 1, 100_000_000)]

    def score(self, rows, status='candidate'):
        payload = close_inventory([self.old], [Query(self.new, status, self.old.id if status == 'candidate' else None)])
        return evaluate(payload, hashlib.sha256(payload).hexdigest(), rows)

    def test_disagreement_is_distance_not_fpr(self):
        result = self.score(self.rows(self.old) + self.rows(self.new, 3))
        self.assertEqual(result['private_candidate_distances'][0]['minimum_observed_point_distance_m'], 3)
        self.assertIsNone(result['population_FPR'])
        self.assertIsNone(result['physical_negative_denominator'])
        self.assertFalse(result['automaticFixAuthorized'])

    def test_failed_tracking_between_magnetic_samples(self):
        result = self.score(self.rows(self.old) + self.rows(self.new, bad=self.new.sample_ns[0] + 100_000_000))
        self.assertEqual(result['counts']['candidate:unknown_tracking_validity'], 1)

    def test_gap_between_exact_magnetic_matches(self):
        sparse = [r for r in self.rows(self.new) if r.source_ns in self.new.sample_ns]
        result = self.score(self.rows(self.old) + sparse)
        self.assertEqual(result['counts']['candidate:unknown_reference_gap'], 1)

    def test_all_statuses_and_missing_reference_stay_visible(self):
        for status in ('candidate', 'no_match', 'low_information', 'ambiguous', 'unknown'):
            result = self.score([], status)
            self.assertEqual(result['counts']['all_queries'], 1)
            self.assertEqual(result['counts']['status:' + status], 1)
            self.assertEqual(result['private_candidate_distances'], [])

    def test_frame_mismatch_no_distance(self):
        result = self.score(self.rows(self.old) + self.rows(self.new, frame='other-body-frame'))
        self.assertEqual(result['counts']['candidate:unknown_shared_coordinate_frame'], 1)
        wrong_clock = [ReferenceRow(r.episode, 'different-clock', r.frame, r.source_ns, r.xyz_m, True)
                       for r in self.rows(self.new)]
        result = self.score(self.rows(self.old) + wrong_clock)
        self.assertEqual(result['counts']['candidate:unknown_reference_frame_or_clock'], 1)

    def test_closed_inventory_tamper_and_noncausal(self):
        payload = close_inventory([self.old], [Query(self.new, 'candidate', 'old')])
        with self.assertRaises(ValueError):
            evaluate(payload + b' ', hashlib.sha256(payload).hexdigest(), [])
        with self.assertRaises(ValueError):
            close_inventory([self.new], [Query(self.old, 'candidate', 'new')])

    def test_exact_ns_raw_scale_is_not_calibration(self):
        base = 1_649_999_999_123_456_789
        csv = 'rm3100_time_ns,rm3100_x,rm3100_y,rm3100_z,X,cal_rm3100_x\n'
        csv += f'{base},3,4,0,999999,999999\n{base},3,4,0,999999,999999\n{base+1},0,0,0,999999,999999\n'
        rows = list(raw_rm3100(StringIO(csv)))
        self.assertEqual(rows[0].source_ns, base)
        self.assertEqual(rows[0].magnitude_ut, 5)
        self.assertFalse(rows[0].calibrated)
        self.assertEqual(rows[1].status, 'unknown_duplicate_or_backward_source_time')
        self.assertEqual(rows[2].status, 'unknown_zero_or_failed_read')
        back = 'rm3100_time_ns,rm3100_x,rm3100_y,rm3100_z\n10,1,2,3\n9,1,2,3\n10,1,2,3\n'
        self.assertEqual([r.status for r in raw_rm3100(StringIO(back))],
                         ['observed_raw_uncalibrated', 'unknown_duplicate_or_backward_source_time',
                          'unknown_duplicate_or_backward_source_time'])

    def test_no_raw_schema_or_timestamp_inference(self):
        columns, bad = textual_header('u_Time, x, y, z, ')
        self.assertEqual(columns[-1], ' ')
        self.assertEqual(bad, [])
        for header in ('12345,1.2,3.4, ', 'x,,z', 'x,\tbad\x00,z', 'x,☃,z', 'x,:unsupported,z'):
            columns, bad = textual_header(header)
            self.assertIsNone(columns)
            self.assertTrue(bad)
        for csv in ('epoch_time_ns,mag_X,mag_Y,mag_Z\n1,1,2,3\n',
                    'rm3100_time_ns,rm3100_x,rm3100_y,rm3100_z\n1e18,1,2,3\n'):
            with self.assertRaises(ValueError):
                list(raw_rm3100(StringIO(csv)))

    def test_groundstation_epoch_us_is_receipt_not_exposure_or_wrapclock(self):
        header = 'Quad 1,u_Time,x,y,z,qx,qy,qz,qw,trackingValid,state,w1[1],w1[2],w1[3],time_Since_Epoch_us,ntpOffset_ms,\n'
        epoch_us = 1_649_999_999_123_456
        first = f' ,4294967295,1,2,3,0,0,0,1,1,0,0,0,0,{epoch_us},-9999, \n'
        second = f' ,0,1,2,3,0,0,0,1,1,0,0,0,0,{epoch_us},-9999, \n'
        rows = list(raw_groundstation(StringIO(header + first + second)))
        self.assertEqual(rows[0].receipt_epoch_ns, epoch_us * 1000)
        self.assertEqual(rows[0].wrapped_radio_time_text, '4294967295')
        self.assertEqual(rows[0].ntp_offset_ms_text, '-9999')
        self.assertIsNone(rows[0].optical_capture_ns)
        self.assertIsNone(rows[0].clock_error_bound_ns)
        self.assertIsNone(rows[0].coordinate_unit)
        self.assertEqual(rows[1].status, 'unknown_duplicate_or_backward_receipt_time')

    def test_groundstation_tracking_failure_and_schema_guess_refused(self):
        header = 'Quad 1,u_Time,x,y,z,qx,qy,qz,qw,trackingValid,state,w1[1],w1[2],w1[3],time_Since_Epoch_us,ntpOffset_ms,\n'
        row = ' ,123,1,2,3,0,0,0,1,0,0,0,0,0,1649999999000000,0, \n'
        result = list(raw_groundstation(StringIO(header + row)))[0]
        self.assertFalse(result.tracking_valid)
        self.assertEqual(result.status, 'unknown_optical_tracking')
        with self.assertRaises(ValueError):
            list(raw_groundstation(StringIO(header.replace('time_Since_Epoch_us', 'epoch_time_ns') + row)))
        with self.assertRaises(ValueError):
            list(raw_groundstation(StringIO(header + row.replace(',0,0,0,0,0,1649', ',2,0,0,0,0,1649'))))


if __name__ == '__main__':
    unittest.main()
