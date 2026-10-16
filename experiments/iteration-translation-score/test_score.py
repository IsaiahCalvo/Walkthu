"""MIT. New adapter controls only; no real source or reference rows."""
import copy
import unittest
from score import parse_rows, assess_case, full_reference_extent, math

RULE = {'queries': 4, 'first_candidate': 1, 'last_candidate': 2}


def fixtures():
    rows = []
    for i in range(4):
        stamp = str(i*10_000_000)
        candidate = {'qualification': 'conditional', 'nativeQualified': False, 'artifactSha256': math.MODULE_SHA,
                     'targetNs': stamp, 'physicalUp': None, 'reportedErrorM': None, 'walkingHeading': None, 'physicalFloor': None,
                     'xM': float(i), 'yM': 0, 'upM': 0, 'quaternionWxyz': [1, 0, 0, 0],
                     'sourceClock': 'TUMVI-author-common-nanoseconds', 'clockEpoch': 'room1-author-export-1',
                     'frameEpoch': 'test-frame', 'worldEpoch': 'test-world', 'profileId': 'test-profile',
                     'profileRestartKey': 'test-restart', 'reactorHandle': 1, 'observerInstanceEpoch': 'test-observer'} if 1 <= i <= 2 else None
        output = {'target_ns': stamp, 'position': [float(i), 0, 0], 'quaternion_wxyz': [1, 0, 0, 0],
                  'source_clock': 'TUMVI-author-common-nanoseconds', 'clock_epoch': 'room1-author-export-1', 'frame_epoch': 'test-frame',
                  'native_qualified_position': False, 'finite': True, 'revision': 0,
                  'frame': 'Basalt-local-world-from-IMU-body-T_world_imu', 'units': 'm',
                  'source_support_observer': {'metadata_complete': True}}
        rows.append({'input': {'source_ns': stamp, 'source_camera_index': i}, 'output': output,
                     'provider': {'state': 'conditional' if candidate else 'waiting' if i == 0 else 'lost',
                                  'candidate': candidate, 'nativeQualified': False, 'physicalAccuracy': None}})
    return rows


def truth():
    return [{'t_ns': i*10_000_000, 'position': (float(i), 0, 0), 'quaternion': (1, 0, 0, 0)} for i in range(4)]


class AdapterControls(unittest.TestCase):
    def rejects(self, mutation):
        rows = fixtures()
        mutation(rows)
        with self.assertRaises((ValueError, KeyError)):
            parse_rows(rows, RULE)

    def test_complete_denominator_and_unknown_not_filled(self):
        result = assess_case(parse_rows(fixtures(), RULE), truth())
        self.assertEqual(result['all201_denominator'], {'queries': 4, 'conditional_candidates': 2, 'waiting_unknown': 1, 'lost_unknown': 1, 'candidate_fraction': .5, 'scored_fraction': .5})
        self.assertEqual(result['consecutive_reference_path_m'], 1)
        self.assertEqual(result['all201_reference_extent']['camera_query_sampled_reference_path_m'], 3)
        self.assertFalse(result['post_loss_positions_filled'])

    def test_truncated_complete_input_rejected(self):
        self.rejects(lambda r: r.pop())

    def test_reordered_or_duplicate_source_rejected(self):
        self.rejects(lambda r: r[2]['input'].update(source_camera_index=1))
        self.rejects(lambda r: r[2]['input'].update(source_ns=r[1]['input']['source_ns']))

    def test_clock_owner_and_target_drift_rejected(self):
        self.rejects(lambda r: r[1]['provider']['candidate'].update(targetNs='9'))
        self.rejects(lambda r: r[1]['output'].update(source_clock='other-clock'))

    def test_frame_world_profile_or_instance_mix_rejected(self):
        for key in ('frameEpoch', 'worldEpoch', 'profileId', 'observerInstanceEpoch'):
            with self.subTest(key=key):
                self.rejects(lambda r: r[2]['provider']['candidate'].update({key: 'other'}))

    def test_eligibility_and_sticky_lost_exact(self):
        self.rejects(lambda r: r[3]['provider'].update(state='waiting'))
        self.rejects(lambda r: r[1]['provider'].update(candidate=None))
        self.rejects(lambda r: r[0]['provider'].update(candidate=copy.deepcopy(r[1]['provider']['candidate'])))

    def test_pose_artifact_and_physical_claim_rejected(self):
        self.rejects(lambda r: r[1]['provider']['candidate'].update(xM=9))
        self.rejects(lambda r: r[1]['provider']['candidate'].update(artifactSha256='bad'))
        self.rejects(lambda r: r[1]['provider']['candidate'].update(walkingHeading=0))
        self.rejects(lambda r: r[1]['provider'].update(nativeQualified=True))

    def test_nonfinite_or_nonunit_pose_rejected(self):
        for value in (float('nan'), float('inf')):
            def mutation(r):
                r[1]['provider']['candidate']['xM'] = value
                r[1]['output']['position'][0] = value
            self.rejects(mutation)
        self.rejects(lambda r: r[1]['provider']['candidate'].update(quaternionWxyz=[2, 0, 0, 0]))

    def test_full_extent_missing_reference_never_bridges(self):
        reference = [truth()[0], truth()[-1]]
        extent = full_reference_extent([0, 10_000_000, 20_000_000, 30_000_000], reference)
        self.assertEqual(extent['matched'], 2)
        self.assertEqual(extent['adjacent_matched_pairs'], 0)
        self.assertIsNone(extent['camera_query_sampled_reference_path_m'])

    def test_reference_extent_uses_exact_large_clock_differences(self):
        reference = truth()
        start = 1_500_000_000_000_000_000
        for row in reference:
            row['t_ns'] += start
        extent = full_reference_extent([row['t_ns'] for row in reference], reference)
        self.assertAlmostEqual(extent['span_s'], .03)
        self.assertEqual(extent['camera_query_sampled_reference_path_m'], 3)
