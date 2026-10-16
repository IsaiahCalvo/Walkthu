"""Authored corruption controls; no APK or native execution is implied."""
import hashlib
import io
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

from original_flow_assets import FILES, PREFIX, PROTOCOL, source_pin, verify_archive, verify_directory


class OriginalFlowAssetTests(unittest.TestCase):
    def fixture(self):
        files = {name: ('authored non-executable ' + name).encode() for name in FILES}
        manifest = {'protocol': PROTOCOL, 'files': {
            name: {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(), 'mime': 'text/plain'}
            for name, data in files.items()}}
        payload = json.dumps(manifest).encode()
        return dict(files, **{'manifest.json': payload}), hashlib.sha256(payload).hexdigest()

    def archive(self, files):
        output = io.BytesIO()
        with zipfile.ZipFile(output, 'w') as archive:
            for name, data in files.items():
                archive.writestr('assets/' + PREFIX + '/' + name, data)
        output.seek(0)
        return zipfile.ZipFile(output)

    def test_optional_absence_and_explicit_required_namespace(self):
        files, pin = self.fixture()
        with self.archive({}) as archive:
            self.assertFalse(verify_archive(archive)['present'])
            with self.assertRaisesRegex(ValueError, 'missing'):
                verify_archive(archive, pin)
        with self.archive(files) as archive:
            self.assertTrue(verify_archive(archive, pin)['present'])
            with self.assertRaisesRegex(ValueError, 'Unrequested'):
                verify_archive(archive)

    def test_each_same_size_corruption_and_missing_file_is_rejected(self):
        files, pin = self.fixture()
        for name in FILES:
            with self.subTest(name=name):
                bad = dict(files, **{name: b'X' + files[name][1:]})
                with self.archive(bad) as archive, self.assertRaisesRegex(ValueError, 'digest'):
                    verify_archive(archive, pin)
                with self.archive({k: v for k, v in files.items() if k != name}) as archive:
                    with self.assertRaisesRegex(ValueError, 'missing'):
                        verify_archive(archive, pin)

    def test_manifest_cannot_appoint_its_own_authority(self):
        files, pin = self.fixture()
        changed = json.loads(files['manifest.json'])
        changed['files']['frontend.wasm']['sha256'] = '0' * 64
        files['manifest.json'] = json.dumps(changed).encode()
        with self.archive(files) as archive, self.assertRaisesRegex(ValueError, 'source pin'):
            verify_archive(archive, pin)

    def test_unknown_extra_file_is_rejected(self):
        files, pin = self.fixture()
        files['unexpected.js'] = b'authored'
        with self.archive(files) as archive, self.assertRaisesRegex(ValueError, 'Unexpected'):
            verify_archive(archive, pin)

    def test_external_namespace_has_identical_identity_and_no_symlink_escape(self):
        files, pin = self.fixture()
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            folder = root / PREFIX
            folder.mkdir()
            for name, data in files.items():
                (folder / name).write_bytes(data)
            result = verify_directory(root, pin)
            with self.archive(files) as archive:
                packaged = verify_archive(archive, pin)
            self.assertEqual(result, {k: v for k, v in packaged.items() if k != 'present'})
            payload = folder / 'frontend.wasm'
            payload.unlink()
            outside = root.parent / (root.name + '-outside')
            try:
                outside.write_bytes(files['frontend.wasm'])
                payload.symlink_to(outside)
                with self.assertRaisesRegex(ValueError, 'Unexpected'):
                    verify_directory(root, pin)
            finally:
                outside.unlink()

    def test_reviewed_source_pin_requires_exactly_one_declaration(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / 'build.gradle'
            line = "def expectedOriginalFlowManifestSha256 = '" + 'a' * 64 + "'\n"
            path.write_text(line)
            self.assertEqual(source_pin(path), 'a' * 64)
            for text in ['', line + line, line.replace('a' * 64, 'short')]:
                path.write_text(text)
                with self.assertRaisesRegex(ValueError, 'Missing or ambiguous'):
                    source_pin(path)


if __name__ == '__main__':
    unittest.main()
