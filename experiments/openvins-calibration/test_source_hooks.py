"""Exact pinned-source guards; no compile, benchmark sensor/reference input."""
import json
import os
from pathlib import Path
import unittest

from acquire_source import validate_body
from patch_observer import changed, replace_exact

HERE = Path(__file__).resolve().parent
SOURCE = Path(os.environ.get('WALKTHU_OPENVINS_SOURCE', '/workspace/scratch/openvins-calibration-external/source'))


class SourceHooks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not SOURCE.is_dir():
            raise unittest.SkipTest('Pinned source cache absent; acquire before source-specific preflight')
        cls.rows = {row['path']: row for row in json.loads((HERE / 'source-allowlist.json').read_text())['files']}

    def source(self, name):
        body = (SOURCE / name).read_bytes()
        validate_body(self.rows[name], body)
        return body.decode()

    def test_interpolation_and_direct_copies_only_add_observers(self):
        header = 'ov_msckf/src/state/Propagator.h'
        original = self.source(header)
        patched = changed(header, original)
        self.assertEqual(patched.count('walkthu_audit::observe_raw_imu'), 2)
        stripped = patched.replace('#include "utils/walkthu_imu_observer.h"\n', '')
        stripped = stripped.replace('    walkthu_audit::observe_raw_imu(imu_1.timestamp);\n', '')
        stripped = stripped.replace('    walkthu_audit::observe_raw_imu(imu_2.timestamp);\n', '')
        self.assertEqual(stripped, original)
        cpp = 'ov_msckf/src/state/Propagator.cpp'
        original = self.source(cpp)
        patched = changed(cpp, original)
        self.assertEqual(patched.count('walkthu_audit::observe_raw_imu'), 2)
        self.assertEqual(patched.replace('      walkthu_audit::observe_raw_imu(imu_data.at(i).timestamp);\n', ''), original)

    def test_static_initializer_observers_only_at_real_numeric_use(self):
        name = 'ov_init/src/static/StaticInitializer.cpp'
        original = self.source(name)
        patched = changed(name, original)
        self.assertEqual(patched.count('walkthu_audit::observe_raw_imu(data.timestamp);'), 2)
        self.assertGreater(patched.index('walkthu_audit::observe_raw_imu'), patched.index('if (window_1to0.size() < 2'))
        stripped = patched.replace('#include "utils/walkthu_imu_observer.h"\n', '')
        stripped = stripped.replace('    walkthu_audit::observe_raw_imu(data.timestamp);\n', '')
        self.assertEqual(stripped, original)

    def test_both_original_parsers_load_same_sanitized_external_key(self):
        for path in ('ov_msckf/src/core/VioManagerOptions.h', 'ov_init/src/init/InertialInitializerOptions.h'):
            source = self.source(path)
            self.assertIn('parser->parse_external("relative_config_imucam", "cam" + std::to_string(i), "intrinsics", cam_calib1)', source)
            self.assertIn('parser->parse_external("relative_config_imucam", "cam" + std::to_string(i), "distortion_coeffs", cam_calib2)', source)
            self.assertIn('camera_intrinsics.at(i)->set_value(cam_calib)', source)
        driver = (HERE / 'driver.cpp').read_text()
        self.assertIn('params.init_options.camera_intrinsics.at(0)->get_value() != expected', driver)
        self.assertIn('params.camera_intrinsics.at(0)->get_value() != expected', driver)
        self.assertLess(driver.index('check_options(params, fraction, refine)'), driver.index('read_imu(argv[2], epoch)'))

    def test_driver_does_not_call_reference_or_simulation_initialization(self):
        driver = (HERE / 'driver.cpp').read_text()
        for forbidden in ('initialize_with_gt(', 'feed_measurement_simulation(', 'Simulator(', 'print_and_load_simulation(', 'groundtruth', 'mocap'):
            self.assertNotIn(forbidden, driver)
        self.assertIn('std::from_chars(', driver)
        self.assertIn('static_cast<double>(ns - epoch)', driver)
        self.assertIn('original.at<std::uint16_t>(y, x) / 256', driver)

    def test_cmake_only_adds_original_serial_driver_and_keeps_original_library(self):
        name = 'ov_msckf/cmake/ROS1.cmake'
        original = self.source(name)
        patched = changed(name, original)
        addition = '\nadd_executable(walkthu_calibration_driver walkthu_calibration_driver.cpp)\n' \
                   'target_link_libraries(walkthu_calibration_driver ov_msckf_lib ${thirdparty_libraries})\n'
        self.assertEqual(patched.replace(addition, ''), original)

    def test_changed_missing_or_duplicate_hook_anchor_rejected(self):
        for text in ('no anchor', 'x\nx\n'):
            with self.assertRaises(ValueError):
                replace_exact(text, 'x\n', 'new\n')


if __name__ == '__main__':
    unittest.main()
