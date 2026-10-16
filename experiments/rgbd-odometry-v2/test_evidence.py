"""Authored clocks/images only; no public trajectory labels enter these tests."""
import tempfile
from pathlib import Path
import time
import unittest
import cv2
import numpy as np
from candidate import RGBDOdometryV2
from replay_v2 import run, origin_qualification
from test_candidate import scene, shift


class EvidenceTests(unittest.TestCase):
    def test_backward_depth_does_not_refresh_reference_and_keeps_actual_raw_times(self):
        gray,depth=scene();c=RGBDOdometryV2('authored')
        c.accept('1',gray,'1',depth)
        self.assertEqual(c.accept('1.03',shift(gray,2),'1.02',depth)['state'],'tracking')
        out=c.accept('1.04',shift(gray,3),'1.01',depth)
        self.assertEqual(out['state'],'tracking')
        self.assertEqual(out['current_depth_status'],'nonincreasing-source-time')
        self.assertEqual(out['current_depth_timestamp'],'1.01')
        self.assertEqual(out['reference_rgb_timestamp'],'1.03')
        self.assertEqual(out['reference_depth_timestamp'],'1.02')
        self.assertEqual(c.reference['depth_time'],'1.02')

    def test_post_mutation_keyframe_count_and_absent_native_qualification_are_explicit(self):
        gray,depth=scene();c=RGBDOdometryV2('authored')
        out=c.accept('1',gray,'1',depth,capture_metadata={'build':'claimed'})
        self.assertEqual(out['keyframes'],len(c.keyframes));self.assertEqual(out['keyframes'],1)
        self.assertIsNone(out['native_capture_identity']);self.assertIsNone(out['native_provider_build'])
        self.assertEqual(out['capture_freshness'],'unqualified-decoded-pixels-only')

    def test_runner_retains_missing_and_duplicate_rgb_queries_and_full_budget_denominator(self):
        gray,depth=scene()
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            cv2.imwrite(str(root/'a.png'),gray);cv2.imwrite(str(root/'b.png'),shift(gray,2))
            cv2.imwrite(str(root/'d.png'),depth)
            (root/'rgb.txt').write_text('1 a.png\n1.03 missing.png\n1.03 b.png\n1.06 b.png\n')
            (root/'depth.txt').write_text('1 d.png\n1.03 d.png\n1.06 d.png\n')
            outputs,summary=run(root,'authored','unaltered',time.monotonic()+10)
            self.assertEqual(summary['source_queries'],4);self.assertEqual(len(outputs),4)
            self.assertEqual([row['source_rgb_index'] for row in outputs],list(range(4)))
            self.assertEqual(outputs[1]['reason'],'invalid-image-contract')
            self.assertEqual(outputs[2]['reason'],'nonincreasing-rgb-time')
            self.assertTrue(all(row['pose'] is None for row in outputs))
            self.assertEqual(summary['tracking_availability_all_source_queries'],0)
            outputs,summary=run(root,'authored','unaltered',time.monotonic()-1)
            self.assertEqual(outputs,[]);self.assertEqual(summary['unprocessed_due_to_compute_budget'],4)
            self.assertEqual(summary['tracking_availability_all_source_queries'],0)

    def test_origin_before_truth_stays_explicitly_unanchored(self):
        outputs=[dict(reason='new-source-epoch-origin',origin_rgb_timestamp='1',segment=1,source_rgb_index=0)]
        later=[(1_030_000_000,np.eye(4))]
        out=origin_qualification(outputs,later)[0]
        self.assertFalse(out['eligible_past_ground_truth_anchor'])
        self.assertIsNone(out['past_anchor_age_ms'])
        self.assertEqual(out['first_ground_truth_relative_to_origin_ms'],30)


if __name__=='__main__':unittest.main()
