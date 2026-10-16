"""Authored configuration/real-file guards, no CMake/native/benchmark input."""
import hashlib
import tempfile
import unittest
from pathlib import Path

from prepare_native import COMPONENTS, SEEDS, VERSION, estimator_config, real_opencv_descriptor, replace_scalar, seed_camera

CAMERA = '''%YAML:1.0
cam0:
  T_cam_imu:
    - [1, 0, 0, 0.1]
    - [0, 1, 0, 0.2]
    - [0, 0, 1, 0.3]
    - [0, 0, 0, 1]
  cam_overlaps: [1]
  camera_model: pinhole
  distortion_coeffs: [0.01, 0.02, 0.03, 0.04]
  distortion_model: equidistant
  intrinsics: [191, 192, 254, 257]
  resolution: [512, 512]
  rostopic: /cam0/image_raw
cam1:
  intrinsics: [199, 199, 256, 256]
'''
ESTIMATOR = '''%YAML:1.0
use_stereo: true
max_cameras: 2
calib_cam_extrinsics: true
calib_cam_intrinsics: true
calib_cam_timeoffset: true
num_opencv_threads: 4
relative_config_imucam: "kalibr_imucam_chain.yaml"
filepath_gt: "/tmp/reference.txt"
filepath_est: "/tmp/output.txt"
filepath_std: "/tmp/std.txt"
mask1: "mask_tumvi1.png"
use_mask: true
mask0: "mask_tumvi0.png"
init_dyn_use: false
num_pts: 200
fast_threshold: 20
'''


class PreparationGuards(unittest.TestCase):
    def test_all_predeclared_seeds_replace_k_before_either_source_parser(self):
        for fraction in SEEDS:
            text = seed_camera(CAMERA, fraction)
            f = fraction * 512
            self.assertIn(f'intrinsics: [{f:.1f}, {f:.1f}, 255.5, 255.5]', text)
            self.assertIn('distortion_coeffs: [0.0, 0.0, 0.0, 0.0]', text)
            self.assertNotIn('[191, 192, 254, 257]', text)
            self.assertNotIn('cam1:', text)
            self.assertIn('- [1, 0, 0, 0.1]', text)
            self.assertIn('distortion_model: equidistant', text)

    def test_seeds_reject_undeclared_invalid_and_bool(self):
        for seed in (True, False, 0.3, float('nan'), float('inf'), '0.5'):
            with self.assertRaises(ValueError):
                seed_camera(CAMERA, seed)

    def test_different_lens_resolution_or_duplicate_intrinsics_fail(self):
        for source in (CAMERA.replace('equidistant', 'radtan'), CAMERA.replace('[512, 512]', '[640, 480]'),
                       CAMERA.replace('  resolution:', '  intrinsics: [1, 2, 3, 4]\n  resolution:')):
            with self.assertRaises(ValueError):
                seed_camera(source, 0.5)

    def test_only_predeclared_estimator_switches_and_paths_change(self):
        for refine in (False, True):
            text = estimator_config(ESTIMATOR, refine)
            self.assertIn('calib_cam_intrinsics: ' + str(refine).lower(), text)
            self.assertIn('calib_cam_extrinsics: false', text)
            self.assertIn('calib_cam_timeoffset: false', text)
            self.assertIn('max_cameras: 1', text)
            self.assertIn('use_stereo: false', text)
            self.assertIn('relative_config_imucam: "guessed-imucam.yaml"', text)
            for line in ('use_mask: true', 'mask0: "mask_tumvi0.png"', 'init_dyn_use: false',
                         'num_pts: 200', 'fast_threshold: 20'):
                self.assertIn(line, text)
            for absent in ('filepath_gt:', 'reference.txt', 'filepath_est:', 'filepath_std:', 'mask1:'):
                self.assertNotIn(absent, text)
            self.assertIn('multi_threading_subs: false', text)
            self.assertIn('multi_threading_pubs: false', text)

    def test_config_missing_duplicate_and_unexpected_scheduling_fail_closed(self):
        for source in (ESTIMATOR.replace('max_cameras: 2\n', ''), ESTIMATOR + 'max_cameras: 3\n',
                       ESTIMATOR + 'multi_threading_subs: true\n'):
            with self.assertRaises(ValueError):
                estimator_config(source, True)
        with self.assertRaises(ValueError):
            estimator_config(ESTIMATOR, 1)

    def test_scalar_comment_replaced_without_accidental_neighbor_edit(self):
        self.assertEqual(replace_scalar('calib_cam_intrinsics: true # old\ninit: 7\n',
                                        'calib_cam_intrinsics', 'false'),
                         'calib_cam_intrinsics: false\ninit: 7\n')

    def fixture(self, root):
        closure = {}
        for component in COMPONENTS:
            name = 'libopencv_' + component + '.so.410'
            path = root / name
            path.write_bytes(('authored file only: ' + name).encode())
            closure[name] = {'path': str(path), 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'SONAME': name}
        return {'resolved_elf_closure': closure}

    def test_descriptor_uses_all_exact_real_paths_without_compiler_or_stub_execution(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            audit = self.fixture(root)
            text = real_opencv_descriptor(audit, root / 'include')
            self.assertEqual(text.count('SHARED IMPORTED'), 8)
            self.assertNotIn('INTERFACE IMPORTED', text)
            for row in audit['resolved_elf_closure'].values():
                self.assertIn('IMPORTED_LOCATION "' + row['path'] + '"', text)
            self.assertIn('Unaudited OpenCV component requested', text)

    def test_changed_missing_or_wrong_soname_runtime_is_rejected(self):
        for kind in ('changed', 'missing', 'soname'):
            with tempfile.TemporaryDirectory() as t:
                root = Path(t)
                audit = self.fixture(root)
                row = audit['resolved_elf_closure']['libopencv_core.so.410']
                if kind == 'changed':
                    Path(row['path']).write_bytes(b'new')
                elif kind == 'missing':
                    Path(row['path']).unlink()
                else:
                    row['SONAME'] = 'libopencv_core.so.3'
                with self.assertRaises(ValueError):
                    real_opencv_descriptor(audit, root / 'include')

    def test_cmake_injection_path_rejected(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            with self.assertRaises(ValueError):
                real_opencv_descriptor(self.fixture(root), root / '${unsafe}')

    def test_major_three_cannot_masquerade_as_four(self):
        # This is a source-shape guard, not a CMake configure execution claim.
        self.assertIn('PACKAGE_FIND_VERSION_MAJOR EQUAL 4', VERSION)
        self.assertIn('set(PACKAGE_VERSION_COMPATIBLE FALSE)', VERSION)


if __name__ == '__main__':
    unittest.main()
