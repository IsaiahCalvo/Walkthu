"""Authored corruption controls; no APK or native execution is implied."""
import hashlib
import io
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

from generic_flow_assets import FILES, MIMES, PREFIX, PROTOCOL, source_pin, verify_archive, verify_directory


class GenericFlowAssetTests(unittest.TestCase):
    def fixture(self):
        files = {name: ((b'\x00asm\x01\x00\x00\x00' if name.endswith('.wasm') else b'') + ('authored non-executable ' + name).encode()) for name in FILES}
        manifest = {'protocol': PROTOCOL, 'files': {
            name: {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(), 'mime': MIMES[name]}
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
            line = "def expectedGenericFlowManifestSha256 = '" + 'a' * 64 + "'\n"
            path.write_text(line)
            self.assertEqual(source_pin(path), 'a' * 64)
            for text in ['', line + line, line.replace('a' * 64, 'short')]:
                path.write_text(text)
                with self.assertRaisesRegex(ValueError, 'Missing or ambiguous'):
                    source_pin(path)


    def test_protocol_and_mime_are_distinct_from_baseline(self):
        for change in ['protocol', 'mime', 'boolean-bytes', 'extra-field']:
            files, _ = self.fixture()
            manifest = json.loads(files['manifest.json'])
            if change == 'protocol':
                manifest['protocol'] = 'walkthu-original-flow-native-worker-assets/v1'
            elif change == 'mime':
                manifest['files']['backend-host.js']['mime'] = 'text/plain'
            elif change == 'boolean-bytes':
                manifest['files']['backend-host.js']['bytes'] = True
            else:
                manifest['files']['backend-host.js']['optional'] = True
            files['manifest.json'] = json.dumps(manifest).encode()
            pin = hashlib.sha256(files['manifest.json']).hexdigest()
            with self.subTest(change=change), self.archive(files) as archive:
                with self.assertRaisesRegex(ValueError, 'protocol|contract'):
                    verify_archive(archive, pin)

    def test_duplicate_manifest_and_duplicate_zip_entries_rejected(self):
        files, _ = self.fixture()
        files['manifest.json'] = b'{"protocol":"x","protocol":"x","files":{}}'
        pin = hashlib.sha256(files['manifest.json']).hexdigest()
        with self.archive(files) as archive, self.assertRaisesRegex(ValueError, 'Duplicate'):
            verify_archive(archive, pin)
        files, pin = self.fixture()
        output = io.BytesIO()
        import warnings
        with warnings.catch_warnings():
            warnings.simplefilter('ignore', UserWarning)
            with zipfile.ZipFile(output, 'w') as archive:
                for name, data in files.items():
                    archive.writestr('assets/' + PREFIX + '/' + name, data)
                archive.writestr('assets/' + PREFIX + '/config.json', files['config.json'])
        output.seek(0)
        with zipfile.ZipFile(output) as archive, self.assertRaisesRegex(ValueError, 'duplicate'):
            verify_archive(archive, pin)

    def test_wasm_header_and_payload_caps_cannot_be_self_declared(self):
        files, _ = self.fixture()
        files['frontend.wasm'] = b'authored invalid header'
        manifest = json.loads(files['manifest.json'])
        manifest['files']['frontend.wasm'].update(bytes=len(files['frontend.wasm']),
            sha256=hashlib.sha256(files['frontend.wasm']).hexdigest())
        files['manifest.json'] = json.dumps(manifest).encode()
        pin = hashlib.sha256(files['manifest.json']).hexdigest()
        with self.archive(files) as archive, self.assertRaisesRegex(ValueError, 'WASM header'):
            verify_archive(archive, pin)
        manifest['files']['frontend.wasm']['bytes'] = 6 * 1024**2 + 1
        files['manifest.json'] = json.dumps(manifest).encode()
        pin = hashlib.sha256(files['manifest.json']).hexdigest()
        with self.archive(files) as archive, self.assertRaisesRegex(ValueError, 'contract'):
            verify_archive(archive, pin)

if __name__ == '__main__':
    unittest.main()
