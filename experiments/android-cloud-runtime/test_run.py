"""Parser/configuration controls plus an actual bounded owned-child cleanup; no Android launch."""
import importlib.util
import ctypes
import os
import subprocess
import sys
import time
from pathlib import Path
import tempfile
import unittest
import zipfile

spec = importlib.util.spec_from_file_location('cloud_runtime', Path(__file__).with_name('run.py'))
r = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r)


class PureControls(unittest.TestCase):
    def test_owned_avd_no_external_image_copy_or_sd(self):
        c = r.avd_config(Path('/owned/a'), Path('/pinned/image'))
        self.assertIn('image.sysdir.1=/pinned/image/', c)
        self.assertIn('hw.ramSize=2560', c)
        self.assertIn('disk.dataPartition.size=6G', c)
        self.assertIn('hw.sdCard=no', c)
        self.assertNotIn('snapshot.present=yes', c)

    def test_finite_declared_boot_allowance_preserves_charged_cost(self):
        self.assertEqual(r.boot_remaining(600, 11.5), 588.5)
        self.assertEqual(r.boot_remaining(1800, 600.5), 1199.5)
        for allowance, prior in ((0, 0), (1801, 0), (True, 0), (600, -1),
                                 (600, 600), (600, float('nan')), (600, float('inf'))):
            with self.subTest(allowance=allowance, prior=prior), self.assertRaises(ValueError):
                r.boot_remaining(allowance, prior)

    def test_auth_bypass_requires_verified_namespace(self):
        for value in (False, None, 'true', 1):
            with self.subTest(value=value), self.assertRaises(ValueError):
                r.emulator_argv(value)
        command = r.emulator_argv(True)
        self.assertIn('-show-kernel', command)
        self.assertIn('-skip-adb-auth', command)
        self.assertEqual(command[command.index('-accel') + 1], 'off')

    def test_framework_diagnostics_are_bounded_readonly_observations(self):
        queries = dict(r.framework_commands())
        self.assertEqual(queries['zygote'], ['getprop', 'init.svc.zygote'])
        self.assertEqual(queries['system-server'], ['pidof', 'system_server'])
        self.assertEqual(queries['framework-errors'],
                         ['logcat', '-d', '-t', '150', '-s', 'AndroidRuntime:E', 'Zygote:E', 'art:E'])
        self.assertNotIn('setprop', repr(queries))

    def test_kernel_progress_does_not_assert_android_boot(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'kernel.log'
            self.assertEqual(r.kernel_summary(p)['state'], 'unavailable')
            p.write_text('Linux version authored-fixture\ninit: authored fixture\n')
            result = r.kernel_summary(p)
            self.assertTrue(result['linux_version_line'])
            self.assertTrue(result['init_started'])
            self.assertEqual(result['boot_completion'], 'unknown-use-adb-property')
            self.assertEqual(result['hardware_qualification'], 'unknown')
            p.write_text('Kernel panic authored fixture')
            self.assertTrue(r.kernel_summary(p)['kernel_panic'])

    def test_kernel_output_read_is_bounded(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'kernel.log'
            p.write_bytes(b'x' * (8 * r.MIB + 1))
            self.assertEqual(r.kernel_summary(p)['state'], 'bounded-prefix-only')

    def test_arm_only_apk_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'a.apk'
            with zipfile.ZipFile(p, 'w') as z:
                z.writestr('lib/arm64-v8a/libapp.so', b'authored-placeholder')
            with self.assertRaises(ValueError):
                r.apk_check(p, r.digest(p))

    def test_missing_corresponding_x86_library_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'a.apk'
            with zipfile.ZipFile(p, 'w') as z:
                z.writestr('lib/arm64-v8a/libapp.so', b'authored-placeholder')
                z.writestr('lib/x86_64/libother.so', b'authored-placeholder')
            with self.assertRaises(ValueError):
                r.apk_check(p, r.digest(p))

    def test_x86_inventory_pass_does_not_assert_install(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'a.apk'
            with zipfile.ZipFile(p, 'w') as z:
                z.writestr('lib/x86_64/libapp.so', b'authored-placeholder')
            actual = r.apk_check(p, r.digest(p))
            self.assertEqual(actual['x86_64_library_count'], 1)
            self.assertIn('actual install still required', actual['abi_scope'])
            with self.assertRaises(ValueError):
                r.apk_check(p, '0' * 64)


class ActualCleanup(unittest.TestCase):
    def test_adopted_child_is_killed_and_reaped(self):
        self.assertEqual(ctypes.CDLL(None).prctl(36, 1, 0, 0, 0), 0)
        # The short helper exits, leaving its real child owned by this subreaper.
        helper = subprocess.Popen([sys.executable, '-c',
            'import subprocess,sys; p=subprocess.Popen([sys.executable,"-c",'
            '"import time; time.sleep(10)"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); print(p.pid,flush=True)'],
            stdout=subprocess.PIPE, text=True)
        try:
            adopted = int(helper.stdout.readline())
            self.assertEqual(helper.wait(timeout=5), 0)
            started = time.monotonic()
            self.assertIsNone(r.reap_owned(started + 5))
            self.assertLess(time.monotonic() - started, 5)
            with self.assertRaises(ProcessLookupError):
                os.kill(adopted, 0)
        finally:
            helper.stdout.close()
            if helper.poll() is None:
                helper.kill()
                helper.wait(timeout=5)
            r.reap_owned(time.monotonic() + 5)


if __name__ == '__main__':
    unittest.main()
