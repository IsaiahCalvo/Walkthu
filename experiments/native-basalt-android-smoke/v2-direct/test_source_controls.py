"""MIT. Authored protocol/source controls only; no Android/SDK/compiler or JNI."""
import ast
import hashlib
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import derive_builder
import dual_collector


class DualSourceControls(unittest.TestCase):
    def setUp(self):
        self.binding = {'artifact_sha256': 'a' * 64, 'case_sha256': 'b' * 64,
                        'source_receipt_sha256': 'c' * 64, 'facade_sha256': 'd' * 64}
        self.result = {**self.binding, 'walkthu_v2_status': 'passed-public8-android-direct-jni-only',
                       'jni_calls': '19', 'emissions': '8', 'witnesses': '8', 'private_journal_sha256': 'e' * 64,
                       'destroyed': 'true', 'Service_qualified': 'false', 'native_qualified': 'false', 'hardware_qualified': 'false'}

    def text(self, result=None, terminal='-1'):
        return '\n'.join('INSTRUMENTATION_RESULT: ' + k + '=' + v for k, v in (self.result if result is None else result).items()) + '\nINSTRUMENTATION_CODE: ' + terminal + '\n'

    def test_actual_builder_derivation_and_AST(self):
        raw, changes = derive_builder.derive((HERE.parent / 'build.py').read_bytes())
        self.assertEqual(raw, (HERE / 'build_dual.py').read_bytes())
        self.assertEqual(hashlib.sha256(raw).hexdigest(), json.loads((HERE / 'builder-derivation.json').read_text())['derived_sha256'])
        self.assertGreater(len(changes), 8)
        for path in HERE.glob('*.py'):
            ast.parse(path.read_bytes())

    def test_foreign_base_builder_refused(self):
        with self.assertRaises(ValueError):
            derive_builder.derive((HERE.parent / 'build.py').read_bytes() + b'\n')

    def test_authored_direct_positive_has_no_Service_authority(self):
        result = dual_collector.parse_v2(self.text(), self.binding)
        self.assertEqual(result['jni_calls'], 19)
        self.assertFalse(result['Service_qualified'])

    def test_foreign_current_artifact_or_model_scope_refused(self):
        for key in self.binding:
            result = {**self.result, key: 'f' * 64}
            with self.assertRaises(ValueError):
                dual_collector.parse_v2(self.text(result), self.binding)

    def test_denominators_and_qualification_refused(self):
        for key, value in [('jni_calls', '18'), ('witnesses', '7'), ('emissions', '7'), ('destroyed', 'false'),
                           ('Service_qualified', 'true'), ('native_qualified', 'true'), ('hardware_qualified', 'true')]:
            with self.assertRaises(ValueError):
                dual_collector.parse_v2(self.text({**self.result, key: value}), self.binding)

    def test_duplicate_unknown_or_failed_terminal_refused(self):
        for text in [self.text() + 'INSTRUMENTATION_CODE: -1\n', self.text() + 'INSTRUMENTATION_RESULT: jni_calls=19\n',
                     self.text({**self.result, 'unbound': 'extra'}), self.text(terminal='0')]:
            with self.assertRaises(ValueError):
                dual_collector.parse_v2(text, self.binding)

    def test_failed_first_lane_does_not_hide_second_scope(self):
        commands = []
        def command(argv, label, **kwargs):
            commands.append((argv, kwargs))
            if label == 'dual-abi1-instrumentation':
                return {'exit': 0, 'text': 'INSTRUMENTATION_CODE: 0\n'}
            return {'exit': 0, 'text': self.text()}
        binding = {'abi1': {}, 'direct_v2': self.binding}
        with patch.object(Path, 'read_bytes', return_value=json.dumps(binding).encode()):
            result = dual_collector.collect(command, ['authored-adb'], dual_collector.PACKAGE, lambda _: None)
        self.assertEqual(len(commands), 2)
        self.assertEqual(result['status'], 'failed')
        self.assertEqual(result['separate_runtime_scopes']['abi1']['status'], 'failed-or-unknown')
        self.assertEqual(result['separate_runtime_scopes']['direct_v2']['status'], 'passed')
        self.assertTrue(all('timeout_seconds' not in kwargs for _, kwargs in commands))


if __name__ == '__main__':
    unittest.main()
