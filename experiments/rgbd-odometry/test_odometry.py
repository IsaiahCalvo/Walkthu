import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest

import cv2
import numpy as np

from acquire import safe_extract
from odometry import CONFIG, K, RGBDOdometry, depth_points, estimate_transform, nearest_past, timestamp_ns
from replay import run_estimator, score, stream_index, summarize


def texture():
    return np.random.default_rng(321).integers(0, 256, (480, 640), dtype=np.uint8)


class GeometryTests(unittest.TestCase):
    def test_actual_opencv_pnp_recovers_known_metric_transform_with_outliers(self):
        rng = np.random.default_rng(42)
        objects = rng.uniform([-.6, -.4, 1.], [.6, .4, 4.], (120, 3))
        rotation = np.array([.02, -.03, .01])
        translation = np.array([.05, -.02, .01])
        image, _ = cv2.projectPoints(objects, rotation, translation, K, None)
        image = image.reshape(-1, 2)
        image[:20] = rng.uniform([0, 0], [640, 480], (20, 2))
        matrix, info = estimate_transform(objects, image)
        self.assertIsNotNone(matrix)
        expected, _ = cv2.Rodrigues(rotation)
        np.testing.assert_allclose(matrix[:3, :3], expected, atol=1e-5)
        np.testing.assert_allclose(matrix[:3, 3], translation, atol=1e-5)
        self.assertGreaterEqual(info['inliers'], 95)
        self.assertLess(info['median_reprojection_px'], 1e-4)

    def test_pnp_never_turns_few_nonfinite_or_extreme_motion_pairs_into_a_pose(self):
        self.assertIsNone(estimate_transform(np.zeros((3, 3)), np.zeros((3, 2)))[0])
        points = np.random.default_rng(3).uniform([-.3, -.3, 1.], [.3, .3, 3.], (50, 3))
        pixels, _ = cv2.projectPoints(points, np.zeros(3), np.array([1., 0, 0]), K, None)
        self.assertIsNone(estimate_transform(points, pixels)[0])
        points[0, 0] = np.nan
        self.assertIsNone(estimate_transform(points, pixels)[0])

    def test_depth_median_units_holes_edges_and_discontinuities(self):
        depth = np.full((480, 640), 10000, np.uint16)
        mask, xyz = depth_points([[319.5, 239.5], [0, 0]], depth)
        self.assertEqual(mask.tolist(), [True, False])
        np.testing.assert_allclose(xyz, [[0, 0, 2]])
        depth[239:242, 319:322] = 0
        self.assertFalse(depth_points([[320, 240]], depth)[0][0])

    def test_inclusive_depth_spread_boundary_is_independent_of_absolute_depth(self):
        for base in (5000, 10000):
            for difference in (249, 250, 251):
                depth = np.zeros((480, 640), np.uint16)
                depth[240, 319:322] = [base, base, base + difference]
                self.assertEqual(bool(depth_points([[320, 240]], depth)[0][0]), difference <= 250)
        depth[239:242, 319:322] = 10000
        depth[239, 319] = 12000
        self.assertFalse(depth_points([[320, 240]], depth)[0][0])

    def test_real_klt_and_pnp_translate_in_correct_camera_direction_and_metric_scale(self):
        gray = texture()
        moved = cv2.warpAffine(gray, np.float32([[1, 0, 10], [0, 1, 0]]), (640, 480))
        depth = np.full_like(gray, 10000, dtype=np.uint16)
        candidate = RGBDOdometry('synthetic')
        first = candidate.accept('1.000', gray, '1.000', depth)
        second = candidate.accept('1.033', moved, '1.033', depth)
        self.assertEqual(first['state'], 'initializing')
        self.assertIsNone(first['pose'])
        self.assertEqual(second['state'], 'tracking')
        self.assertAlmostEqual(second['pose'][0, 3], -2 * 10 / 525, delta=.003)
        self.assertAlmostEqual(second['pose'][1, 3], 0, delta=.003)
        self.assertIsNone(second['physical_floor'])
        self.assertIsNone(second['physical_up'])
        self.assertIsNone(second['walking_heading'])


class CausalLifecycleTests(unittest.TestCase):
    def setUp(self):
        self.gray = texture()
        self.depth = np.full((480, 640), 10000, np.uint16)

    def test_decimal_source_time_never_becomes_receipt_time_and_past_pairing_excludes_future(self):
        self.assertEqual(timestamp_ns('1320000000.123456'), 1320000000123456000)
        for raw in [None, '', 'nan', 'inf', '-1', '1.0000000001']:
            with self.assertRaises(ValueError): timestamp_ns(raw)
        times = [10, 20, 30]
        self.assertEqual(nearest_past(times, 29, 10), 1)
        self.assertIsNone(nearest_past(times, 9, 10))
        self.assertIsNone(nearest_past(times, 41, 10))
        self.assertEqual(nearest_past(times, 40, 10), 2)

    def test_invalid_future_or_stale_depth_breaks_continuity_and_cannot_rewind_rgb_watermark(self):
        for depth_time in ['1.01', '.9', None]:
            candidate = RGBDOdometry('synthetic')
            output = candidate.accept('1.000', self.gray, depth_time, self.depth)
            self.assertIsNone(output['pose'])
            self.assertEqual(candidate.accept('.99', self.gray, '.99', self.depth)['reason'], 'nonincreasing-rgb-time')

    def test_gap_blank_and_missing_images_never_bridge_local_origins(self):
        candidate = RGBDOdometry('synthetic')
        candidate.accept('1.000', self.gray, '1.000', self.depth)
        first = candidate.accept('1.033', self.gray, '1.033', self.depth)
        self.assertEqual(first['state'], 'tracking')
        blank = candidate.accept('1.066', np.zeros_like(self.gray), '1.066', self.depth)
        self.assertEqual(blank['state'], 'lost')
        self.assertIsNone(blank['pose'])
        initialized = candidate.accept('1.099', self.gray, '1.099', self.depth)
        self.assertEqual(initialized['state'], 'initializing')
        self.assertGreater(initialized['segment'], first['segment'])
        self.assertEqual(candidate.accept('1.299', self.gray, '1.299', self.depth)['reason'], 'source-gap')
        self.assertEqual(candidate.accept('1.332', None, '1.332', self.depth)['reason'], 'invalid-image-contract')

    def test_zero_depth_and_wrong_units_cannot_establish_tracking(self):
        candidate = RGBDOdometry('synthetic')
        for index in range(10):
            raw = f'{1 + index * .03:.3f}'
            result = candidate.accept(raw, self.gray, raw, np.zeros_like(self.depth))
            self.assertIsNone(result['pose'])
        result = candidate.accept('2.000', self.gray, '2.000', self.depth.astype(np.float32))
        self.assertEqual(result['reason'], 'invalid-image-contract')

    def test_future_images_cannot_rewrite_prefix_pose(self):
        candidate = RGBDOdometry('synthetic')
        candidate.accept('1.000', self.gray, '1.000', self.depth)
        output = candidate.accept('1.033', self.gray, '1.033', self.depth)
        saved = output['pose'].copy()
        candidate.accept('1.066', self.gray, '1.066', self.depth)
        np.testing.assert_array_equal(output['pose'], saved)

    def test_caller_pose_mutation_cannot_rewrite_future_reference_pose(self):
        candidate = RGBDOdometry('synthetic')
        candidate.accept('1.000', self.gray, '1.000', self.depth)
        output = candidate.accept('1.033', self.gray, '1.033', self.depth)
        output['pose'][0, 3] = 999
        following = candidate.accept('1.066', self.gray, '1.066', self.depth)
        self.assertAlmostEqual(following['pose'][0, 3], 0, delta=1e-5)


class ScoringAndInputTests(unittest.TestCase):
    def test_scorer_uses_only_first_origin_truth_and_does_not_force_endpoint_or_scale(self):
        origin = np.eye(4); origin[:3, 3] = [10, 20, 30]
        actual = origin.copy(); actual[0, 3] += 1.2
        estimate = np.eye(4); estimate[0, 3] = 1
        result = dict(state='tracking', rgb_timestamp='1.020', origin_rgb_timestamp='1.000', pose=estimate, segment=1)
        scored = score([result], [(timestamp_ns('1.000'), origin), (timestamp_ns('1.020'), actual)])
        self.assertAlmostEqual(scored['first_segment_translation_error_m']['last'], .2)
        future_only = score([result], [(timestamp_ns('1.001'), origin), (timestamp_ns('1.020'), actual)])
        self.assertEqual(future_only['unscorable_tracking_outputs'], 1)
        self.assertEqual(future_only['first_segment_translation_error_m']['count'], 0)

    def test_all_segment_origin_anchoring_is_separate_from_first_segment_errors(self):
        pose = np.eye(4)
        rows = [dict(state='tracking', rgb_timestamp='1.020', origin_rgb_timestamp='1.000', pose=pose, segment=2)]
        scored = score(rows, [(timestamp_ns('1.000'), pose), (timestamp_ns('1.020'), pose)])
        self.assertEqual(scored['first_segment_translation_error_m']['count'], 0)
        self.assertEqual(scored['all_segments_separately_anchored_translation_error_m']['count'], 1)

    def test_runner_counts_missing_and_malformed_rgb_without_reading_any_groundtruth(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            cv2.imwrite(str(root/'rgb.png'), texture())
            cv2.imwrite(str(root/'depth.png'), np.full((480, 640), 10000, np.uint16))
            (root/'rgb.txt').write_text('1.000 rgb.png\n1.033 missing.png\n1.033 rgb.png\nbad rgb.png\n1.066\n')
            (root/'depth.txt').write_text('1.000 depth.png\n1.033 depth.png\n1.066 depth.png\n')
            # Deliberately no groundtruth.txt: the estimator run must still execute.
            outputs, timings, inputs = run_estimator(root, 'synthetic', 'unaltered')
            self.assertEqual(inputs['rgb_frames'], 5)
            self.assertEqual(len(outputs), 5)
            self.assertEqual(outputs[2]['reason'], 'nonincreasing-rgb-time')
            self.assertEqual(outputs[3]['reason'], 'invalid-source')
            aggregate = summarize(outputs, timings)
            self.assertEqual(aggregate['queries'], 5)
            self.assertEqual(aggregate['tracking_availability'], 0)
            json.dumps(aggregate, allow_nan=False)
            (root/'rgb.txt').write_text('1.000 rgb.png\n1.033 rgb.png\n1.066 rgb.png\n1.099 rgb.png\n1.132 rgb.png\n')
            altered, _, _ = run_estimator(root, 'synthetic', 'duplicate-rgb-clock')
            self.assertEqual(altered[2]['source_rgb_index'], 2)
            self.assertEqual(altered[2]['indexed_rgb_timestamp'], '1.066')
            self.assertEqual(altered[2]['rgb_timestamp'], '1.033')
            (root/'depth.txt').write_text('1.000 depth.png\n1.000 depth.png\n')
            with self.assertRaises(ValueError): stream_index(root, 'depth.txt')

    def test_safe_extraction_rejects_traversal_links_and_declared_bombs(self):
        for member_name, kind, size in [('root/../../escape', tarfile.REGTYPE, 1),
                                        ('root/link', tarfile.SYMTYPE, 0),
                                        ('root/bomb', tarfile.REGTYPE, 65*1024**2)]:
            with tempfile.TemporaryDirectory() as name:
                root = Path(name); archive = root/'test.tgz'
                member = tarfile.TarInfo(member_name); member.type = kind; member.size = size
                import gzip
                with gzip.open(archive, 'wb') as output: output.write(member.tobuf() + b'\0'*1024)
                with self.assertRaises(ValueError): safe_extract(archive, root/'out', 'root')
                self.assertFalse((root/'out').exists())

    def test_safe_extraction_checks_actual_file_hash_and_size(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name); archive = root/'test.tgz'; data = b'authored synthetic fixture\n'
            member = tarfile.TarInfo('root/fixture.txt'); member.size = len(data)
            with tarfile.open(archive, 'w:gz') as output: output.addfile(member, io.BytesIO(data))
            result = safe_extract(archive, root/'out', 'root')
            self.assertEqual(result['uncompressed_bytes'], len(data))
            self.assertEqual((root/'out/root/fixture.txt').read_bytes(), data)
            self.assertEqual(len(result['files']['root/fixture.txt']['sha256']), 64)


if __name__ == '__main__':
    unittest.main()
