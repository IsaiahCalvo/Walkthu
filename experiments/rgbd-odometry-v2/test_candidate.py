import unittest
import cv2
import numpy as np
from candidate import CONFIG, RGBDOdometryV2


def scene():
    gray = np.random.default_rng(42).integers(20, 220, (480, 640), dtype=np.uint8)
    y, x = np.indices(gray.shape)
    depth = (14000 + 2000*np.sin(x/70)*np.cos(y/50)).astype(np.uint16)
    return gray, depth


def shift(gray, pixels):
    return cv2.warpAffine(gray, np.float32([[1, 0, pixels], [0, 1, 0]]), (640, 480))


class CandidateTests(unittest.TestCase):
    def setUp(self):
        self.gray, self.depth = scene()
        self.c = RGBDOdometryV2('synthetic')

    def test_repeated_pixels_do_not_become_position_even_with_changed_metadata_and_time(self):
        self.assertEqual(self.c.accept('1', self.gray, '1', self.depth)['state'], 'initializing')
        for index in range(1, 15):
            t = f'{1+index*.03:.3f}'
            out = self.c.accept(t, self.gray, t, self.depth, capture_metadata={'claimed_native_id': str(index)})
            self.assertEqual(out['reason'], 'repeated-pixels-unqualified-capture')
            self.assertIsNone(out['pose'])
        self.assertEqual(self.c.segment, 1)

    def test_missing_current_depth_uses_same_past_3d_reference_with_honest_time(self):
        self.c.accept('1', self.gray, '1', self.depth)
        out = self.c.accept('1.033', shift(self.gray, 3), None, None)
        self.assertEqual(out['state'], 'tracking')
        self.assertEqual(out['depth_timestamp'], '1')
        self.assertEqual(out['current_depth_timestamp'], None)
        self.assertEqual(out['reference_age_ns'], 33_000_000)
        self.assertEqual(out['current_depth_status'], 'missing-source-time')
        self.assertLess(out['pose'][0, 3], 0)

    def test_future_or_wrong_unit_current_depth_is_ignored_not_borrowed(self):
        for raw, depth in [('2', self.depth), ('1.033', self.depth.astype(float))]:
            c = RGBDOdometryV2('synthetic');c.accept('1', self.gray, '1', self.depth)
            out = c.accept('1.033', shift(self.gray, 3), raw, depth)
            self.assertEqual(out['state'], 'tracking')
            self.assertEqual(out['reference_depth_timestamp'], '1')
            self.assertNotEqual(out['current_depth_status'], 'available')

    def test_reference_expiration_never_creates_a_new_origin(self):
        self.c.accept('1', self.gray, '1', self.depth)
        for index in range(1, 11):
            t = f'{1+index*.03:.3f}'
            out = self.c.accept(t, shift(self.gray, index), None, None)
        self.assertIsNone(out['pose'])
        self.assertEqual(self.c.segment, 1)
        out = self.c.accept('1.330', shift(self.gray, 11), '1.330', self.depth)
        self.assertIsNone(out['pose'])
        self.assertEqual(self.c.origin, '1')

    def test_gap_blank_or_backwards_time_cannot_reinitialize_in_the_same_world_frame(self):
        for event in [('1.2', self.gray), ('.9', self.gray), ('1.033', np.zeros_like(self.gray))]:
            c=RGBDOdometryV2('synthetic');c.accept('1',self.gray,'1',self.depth)
            out=c.accept(event[0],event[1],event[0],self.depth)
            self.assertIsNone(out['pose'])
            out=c.accept('1.25', shift(self.gray,3),'1.25',self.depth)
            self.assertIsNone(out['pose']);self.assertEqual(c.segment,1)

    def test_frame_reset_does_not_authorize_clock_rollback_and_explicit_epochs_are_visible(self):
        self.c.accept('1',self.gray,'1',self.depth)
        out=self.c.accept('.9',self.gray,'.9',self.depth,frame_epoch='new-frame')
        self.assertEqual(out['reason'],'nonincreasing-rgb-time')
        out=self.c.accept('1.1',self.gray,'1.1',self.depth,frame_epoch='new-frame')
        self.assertEqual(out['state'],'initializing');self.assertEqual(out['segment'],2)
        out=self.c.accept('.1',self.gray,'.1',self.depth,clock_epoch='new-clock',frame_epoch='new-frame')
        self.assertEqual(out['state'],'initializing');self.assertEqual(out['clock_epoch'],'new-clock')

    def test_capture_and_clock_history_capacities_fail_closed(self):
        self.c.seen_hashes={str(i) for i in range(CONFIG['max_capture_hashes'])}
        # Enter context first so the test exercises a live context's capacity, not startup reset.
        self.c.context=('dataset-unix-epoch-1','dataset-camera-epoch-1')
        self.assertEqual(self.c.accept('1',self.gray,'1',self.depth)['reason'],'capture-history-exhausted')
        c=RGBDOdometryV2('epochs')
        for i in range(16):c.accept('1',self.gray,'1',self.depth,clock_epoch=str(i))
        self.assertEqual(c.accept('1',self.gray,'1',self.depth,clock_epoch='17')['reason'],'clock-history-exhausted')

    def test_zero_depth_and_planar_relocalization_do_not_fabricate_a_pose(self):
        for index in range(4):
            t=str(1+index*.03)
            self.assertIsNone(self.c.accept(t,shift(self.gray,index),t,np.zeros_like(self.depth))['pose'])
        self.assertIsNone(self.c.origin)
        c=RGBDOdometryV2('planar');planar=np.full_like(self.depth,10000)
        for i in range(2):c._add_keyframe((self.gray+i).astype(np.uint8),planar,str(i),np.eye(4))
        out=c._relocalization((self.gray+2).astype(np.uint8))
        self.assertFalse(out['relocalization_candidate'])

    def test_actual_orb_depth_pnp_consensus_is_still_unknown_under_a_repeated_scene_alias(self):
        self.c.accept('1',self.gray,'1',self.depth)
        self.c._add_keyframe((self.gray+1).astype(np.uint8),self.depth,'1.01',np.eye(4))
        self.c.reference=None
        out=self.c.accept('1.033',(self.gray+2).astype(np.uint8),'1.033',self.depth)
        self.assertTrue(out['relocalization_candidate'])
        self.assertGreaterEqual(out['candidate_support_keyframes'],2)
        self.assertEqual(out['state'],'unknown');self.assertIsNone(out['pose'])
        self.assertEqual(self.c.segment,1)

    def test_returned_pose_and_input_images_do_not_alias_future_state(self):
        gray=self.gray.copy();self.c.accept('1',gray,'1',self.depth);gray[:]=0
        out=self.c.accept('1.033',shift(self.gray,2),None,None)
        self.assertEqual(out['state'],'tracking');out['pose'][0,3]=999
        following=self.c.accept('1.066',shift(self.gray,4),None,None)
        self.assertLess(abs(following['pose'][0,3]),.1)


if __name__=='__main__':unittest.main()
