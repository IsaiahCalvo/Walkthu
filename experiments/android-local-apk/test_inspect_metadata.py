"""Authored ZIP contract checks; these are not a built APK or Android execution."""
import copy
import importlib.util
import io
import json
from pathlib import Path
import sys
import unittest
import zipfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
SPEC = importlib.util.spec_from_file_location('walkthu_apk_inspector', HERE / 'inspect.py')
INSPECTOR = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(INSPECTOR)


class EmbeddedMetadataTests(unittest.TestCase):
    def setUp(self):
        self.config = {'android': {'package': INSPECTOR.PACKAGE},
                       'extra': {'walkthuIndoorAndroidBuild': True, 'walkthuIndoorSelfTest': True},
                       'updates': {'enabled': True, 'url': INSPECTOR.UPDATE_URL},
                       'runtimeVersion': {'policy': 'fingerprint'}}

    def read(self, config=None, fingerprint='a' * 40, strict=True, raw=None):
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, 'w') as archive:
            archive.writestr('assets/app.config', raw if raw is not None else json.dumps(config or self.config))
            if fingerprint is not None:
                archive.writestr('assets/fingerprint', fingerprint)
        buffer.seek(0)
        with zipfile.ZipFile(buffer) as archive:
            return INSPECTOR.embedded_config(archive, strict)

    def test_packaged_flags_and_exact_runtime_without_execution_claim(self):
        result = self.read()
        self.assertIs(result['self_test_gate'], True)
        self.assertEqual(result['packaged_fingerprint'], 'a' * 40)
        self.assertEqual(result['js_entry_execution'], 'unknown')
        self.assertNotIn('extra', result)

    def test_normal_variant_allowed_but_not_self_test(self):
        self.config['extra']['walkthuIndoorSelfTest'] = False
        self.assertIs(self.read(strict=False)['self_test_gate'], False)
        with self.assertRaises(ValueError):
            self.read()

    def test_flag_types_and_missing_flags(self):
        for key in ('walkthuIndoorAndroidBuild', 'walkthuIndoorSelfTest'):
            for value in (1, 'true', None):
                config = copy.deepcopy(self.config)
                config['extra'][key] = value
                with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                    self.read(config)
            config = copy.deepcopy(self.config)
            del config['extra'][key]
            with self.assertRaises(ValueError):
                self.read(config)

    def test_ordinary_app_package_rejected(self):
        self.config['android']['package'] = 'com.kalvoe.walkthrough'
        with self.assertRaises(ValueError):
            self.read()

    def test_wrong_update_destination_or_disabled_updates_rejected(self):
        for change in ({'url': 'https://example.invalid/manifest.json'}, {'enabled': False}, {'enabled': 1}):
            config = copy.deepcopy(self.config)
            config['updates'].update(change)
            with self.assertRaises(ValueError):
                self.read(config)

    def test_fixed_or_malformed_runtime_policy_rejected(self):
        for value in ('fixed-runtime', None, {'policy': 'sdkVersion'}):
            self.config['runtimeVersion'] = value
            with self.assertRaises(ValueError):
                self.read()

    def test_runtime_is_verbatim_and_not_trimmed(self):
        for value in ('', 'a' * 40 + '\n', ' ' + 'a' * 40, 'file:fingerprint', 'G' * 40):
            with self.subTest(value=value), self.assertRaises(ValueError):
                self.read(fingerprint=value)

    def test_sha256_runtime_supported_without_rewriting(self):
        self.assertEqual(self.read(fingerprint='b' * 64)['packaged_fingerprint'], 'b' * 64)

    def test_missing_fingerprint_stays_failure(self):
        with self.assertRaises(KeyError):
            self.read(fingerprint=None)

    def test_duplicate_json_gate_cannot_override(self):
        raw = json.dumps(self.config).replace('"walkthuIndoorSelfTest": true',
            '"walkthuIndoorSelfTest": false, "walkthuIndoorSelfTest": true')
        with self.assertRaises(ValueError):
            self.read(raw=raw)

    def test_nonobject_config_and_sections_rejected(self):
        for raw in ('[]', 'null'):
            with self.assertRaises(ValueError):
                self.read(raw=raw)
        for key in ('android', 'extra', 'updates'):
            config = copy.deepcopy(self.config)
            config[key] = []
            with self.assertRaises(ValueError):
                self.read(config)

    def test_metadata_byte_limits(self):
        for kwargs in ({'raw': ' ' * (1024 * 1024 + 1)}, {'fingerprint': 'a' * 257}):
            with self.assertRaises(ValueError):
                self.read(**kwargs)


if __name__ == '__main__':
    unittest.main()
