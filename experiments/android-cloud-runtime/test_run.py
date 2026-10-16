"""Pure controls only; importing the runner never launches tools or Android."""
import importlib.util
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
        self.assertIn('hw.ramSize=2048', c)
        self.assertIn('disk.dataPartition.size=512M', c)
        self.assertIn('hw.sdCard=no', c)
        self.assertNotIn('snapshot.present=yes', c)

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


if __name__ == '__main__':
    unittest.main()
