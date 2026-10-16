"""Admission/configuration failure controls; no SDK, adb or emulator execution."""
import json
from pathlib import Path
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

import quarantine_avd
import run
import verify_plan


class WarmConfiguration(unittest.TestCase):
    def test_original_parent_admission_default_preserved(self):
        self.assertEqual(verify_plan.parent_minimum({}), 1536 * 1024 ** 2)

    def test_private_reuse_parent_reserve_is_explicit_and_bounded(self):
        plan = {'reuse_checkpoint': {'manifest_sha256': 'a' * 64},
                'parent_free_minimum_bytes': 576 * 1024 ** 2}
        self.assertEqual(verify_plan.parent_minimum(plan), 576 * 1024 ** 2)
        for size in [True, 512 * 1024 ** 2, -1, 32 * 1024 ** 3]:
            with self.subTest(size=size), self.assertRaises(ValueError):
                verify_plan.parent_minimum({**plan, 'parent_free_minimum_bytes': size})

    def test_reduced_parent_reserve_without_private_reuse_rejected(self):
        with self.assertRaisesRegex(ValueError, 'requires reviewed'):
            verify_plan.parent_minimum({'parent_free_minimum_bytes': 576 * 1024 ** 2})

    def test_measured_forecast_cannot_borrow_cache_or_negative_headroom(self):
        forecasts = {'private_copy_bytes': 660180992, 'new_guest_writes_bytes': 256 * 1024 ** 2,
                     'qemu_estimate_bytes': int(4.25 * 1024 ** 3), 'other_work_estimate_bytes': 128 * 1024 ** 2,
                     'sampled_shared_stop_bytes': 15 * 1024 ** 3}
        plan = {'reuse_checkpoint': True, 'resource_forecast': forecasts}
        self.assertEqual(verify_plan.projected_reuse_memory(plan, 10479890431), 15 * 1024 ** 3 - 1)
        with self.assertRaisesRegex(RuntimeError, 'does not fit'):
            verify_plan.projected_reuse_memory(plan, 10479890432)
        for invalid in [-1, True, float('nan'), float('inf')]:
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                verify_plan.projected_reuse_memory({**plan, 'resource_forecast':
                    {**forecasts, 'private_copy_bytes': invalid}}, 0)

    def test_reuse_without_manifest_or_finite_retention_fails_before_namespace(self):
        cases = [
            ['--reuse-quarantine', '/authored-missing-source'],
            ['--reuse-quarantine', '/authored-missing-source', '--reuse-manifest-sha256', 'a' * 64],
        ]
        with tempfile.TemporaryDirectory() as t:
            for args in cases:
                with self.subTest(args=args), patch.object(run, 'ROOT', Path(t)), \
                        patch.object(sys, 'argv', ['run.py', *args]), \
                        self.assertRaises(ValueError):
                    run.main()
                self.assertEqual(list(Path(t).iterdir()), [])

    def test_previous_apk_allowlist_cannot_silently_bypass_inspection(self):
        with patch.object(sys, 'argv', ['run.py', '--allowed-previous-apk-sha256', 'a' * 64]), \
                self.assertRaisesRegex(ValueError, 'require package-inspection'):
            run.main()

    def test_separate_install_budget_requires_actual_apk_parameter(self):
        with patch.object(sys, 'argv', ['run.py', '--package-install-seconds', '900']), \
                self.assertRaisesRegex(ValueError, 'requires exact APK'):
            run.main()

    def test_complete_inventory_retained_before_predicted_copy_storage_failure(self):
        with tempfile.TemporaryDirectory() as t:
            source, destination = Path(t) / 'source', Path(t) / 'copy'
            source.mkdir()
            (source / 'userdata-qemu.img').write_bytes(b'authored storage-control only')
            # Initial512MiB reserve passes, but fullcopy+1MiB metadata does not.
            space = type('Space', (), {'f_bavail': 512 * 1024 + 512, 'f_frsize': 1024})()
            with patch.object(quarantine_avd, 'namespace_fence', return_value={}), \
                    patch.object(quarantine_avd.os, 'statvfs', return_value=space), \
                    self.assertRaisesRegex(ValueError, 'full quarantine copy'):
                quarantine_avd.quarantine(source, destination, {}, time.monotonic() + 10)
            saved = json.loads((destination / 'quarantine.json').read_text())
            self.assertTrue(saved['inventory_complete'])
            self.assertEqual(saved['copied_regular_files'], [])
            self.assertEqual(saved['copy_storage_admission']['status'], 'insufficient-parent-space')
            self.assertFalse(saved['restoration_ready'])
            self.assertEqual((source / 'userdata-qemu.img').read_bytes(), b'authored storage-control only')


if __name__ == '__main__':
    unittest.main()
