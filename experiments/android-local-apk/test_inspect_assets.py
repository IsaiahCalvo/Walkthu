"""Authored ZIP regression contracts; mocked SDK tools are not APK execution."""
import hashlib
import importlib.util
import json
from pathlib import Path
from types import SimpleNamespace
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
SPEC = importlib.util.spec_from_file_location('walkthu_asset_inspector', HERE / 'inspect.py')
INSPECTOR = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(INSPECTOR)


class PackagedAssetTests(unittest.TestCase):
    def check_zip(self, *, changed=None, extra=False, machine=62, abi='x86_64', manifest_changed=False):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            sdk, java = root / 'sdk', root / 'java'
            (sdk / 'lib').mkdir(parents=True)
            for tool in [sdk / 'aapt2', sdk / 'lib/apksigner.jar', java]:
                tool.write_bytes(b'authored mocked tool')
            payloads = {name: ('authored ' + name).encode() for name in INSPECTOR.ASSETS}
            manifest = {'protocol': 'walkthu-vio-assets/v1', 'files': {
                name: {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
                       'mime': 'application/wasm' if name.endswith('.wasm') else 'text/plain; charset=utf-8'}
                for name, data in payloads.items()}}
            original_manifest = json.dumps(manifest, sort_keys=True).encode()
            if manifest_changed:
                manifest['files']['LICENSES.txt']['mime'] = 'application/changed'
            config = {'android': {'package': INSPECTOR.PACKAGE},
                      'extra': {'walkthuIndoorAndroidBuild': True, 'walkthuIndoorSelfTest': True},
                      'updates': {'enabled': True, 'url': INSPECTOR.UPDATE_URL},
                      'runtimeVersion': {'policy': 'fingerprint'}}
            apk = root / 'authored.apk'
            with zipfile.ZipFile(apk, 'w') as archive:
                prefix = 'assets/walkthu-vio-assets/'
                archive.writestr(prefix + 'manifest.json', json.dumps(manifest, sort_keys=True))
                for name, data in payloads.items():
                    if name == changed:
                        data = b'X' + data[1:]  # Same size, different payload.
                    archive.writestr(prefix + name, data)
                if extra:
                    archive.writestr(prefix + 'unreviewed.js', b'authored extra')
                archive.writestr('assets/app.config', json.dumps(config))
                archive.writestr('assets/fingerprint', 'a' * 40)
                header = b'\x7fELF\x02\x01\x01' + bytes(9) + (3).to_bytes(2, 'little') + machine.to_bytes(2, 'little')
                archive.writestr('lib/' + abi + '/libauthored.so', header + b'authored non-executable fixture')

            def run(command, **_):
                stdout = ("package: name='" + INSPECTOR.PACKAGE + "'\n" if command[0] == str(sdk / 'aapt2')
                          else 'Signer #1 certificate DN: CN=Android Debug\n')
                return SimpleNamespace(returncode=0, stdout=stdout, stderr='')

            with patch.object(INSPECTOR, 'SDK', sdk), patch.object(INSPECTOR, 'JAVA', java), \
                    patch.object(INSPECTOR, 'MANIFEST_SHA256', hashlib.sha256(original_manifest).hexdigest()), \
                    patch.object(INSPECTOR.subprocess, 'run', side_effect=run):
                return INSPECTOR.inspect(apk, 'x86_64', True)

    def test_reviewed_mime_metadata_does_not_masquerade_as_payload_difference(self):
        result = self.check_zip()
        self.assertTrue(result['passed'])
        self.assertEqual(set(result['packaged_assets']), INSPECTOR.ASSETS)
        self.assertEqual(result['packaged_native_headers']['lib/x86_64/libauthored.so']['machine'], 62)
        self.assertEqual(result['embedded_configuration']['js_entry_execution'], 'unknown')

    def test_every_changed_same_size_payload_is_rejected(self):
        for name in INSPECTOR.ASSETS:
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, 'Packaged asset differs'):
                self.check_zip(changed=name)

    def test_manifest_metadata_remains_integrity_pinned(self):
        with self.assertRaisesRegex(ValueError, 'manifest differs'):
            self.check_zip(manifest_changed=True)

    def test_unreviewed_file_is_rejected(self):
        with self.assertRaisesRegex(ValueError, 'Unexpected or missing'):
            self.check_zip(extra=True)

    def test_native_directory_label_does_not_override_actual_elf_machine(self):
        with self.assertRaisesRegex(ValueError, 'ELF header differs'):
            self.check_zip(machine=183)

    def test_other_packaged_abi_is_rejected(self):
        with self.assertRaisesRegex(ValueError, 'sole ABI'):
            self.check_zip(abi='arm64-v8a', machine=183)


if __name__ == '__main__':
    unittest.main()
