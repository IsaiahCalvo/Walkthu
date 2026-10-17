"""MIT. Authored marker controls, never actual Android or native execution."""
import unittest
from native_smoke import parse


class MarkerControls(unittest.TestCase):
    def setUp(self):
        self.binding = {'artifact_sha256': 'a' * 64, 'case_sha256': 'b' * 64}
        self.fields = {'walkthu_status': 'passed-public8-android-service-native-only', 'calls': '18', 'emissions': '8',
                       'max_call_ms': '200', 'independent_kill_zero_absence': 'unknown', 'artifact_sha256': 'a' * 64,
                       'case_sha256': 'b' * 64, 'private_journal_sha256': 'c' * 64, 'native_qualified': 'false', 'hardware_qualified': 'false'}

    def marker(self, code='-1'):
        return '\n'.join('INSTRUMENTATION_RESULT: ' + k + '=' + v for k, v in self.fields.items()) + '\nINSTRUMENTATION_CODE: ' + code

    def test_exact_authored_marker(self):
        value = parse(self.marker(), self.binding)
        self.assertEqual(value['status'], 'passed')
        self.assertEqual(value['qualification'], 'public8-android-service-native-only')
        self.assertEqual(value['independent_kill_zero_absence'], 'unknown')

    def test_canceled_terminal_is_failure(self):
        with self.assertRaises(ValueError): parse(self.marker('0'), self.binding)

    def test_missing_terminal_is_failure(self):
        with self.assertRaises(ValueError): parse(self.marker().split('\nINSTRUMENTATION_CODE:')[0], self.binding)

    def test_duplicate_terminal_is_failure(self):
        with self.assertRaises(ValueError): parse(self.marker() + '\nINSTRUMENTATION_CODE: -1', self.binding)

    def test_duplicate_field_is_failure(self):
        with self.assertRaises(ValueError): parse(self.marker() + '\nINSTRUMENTATION_RESULT: emissions=8', self.binding)

    def test_every_bound_field_is_required(self):
        for key in list(self.fields):
            with self.subTest(key=key):
                value = self.fields.pop(key)
                with self.assertRaises(ValueError): parse(self.marker(), self.binding)
                self.fields[key] = value

    def test_semantic_negative_cases(self):
        for key, bad in [('calls', '17'), ('emissions', '7'), ('artifact_sha256', 'd' * 64), ('case_sha256', 'd' * 64),
                         ('native_qualified', 'true'), ('hardware_qualified', 'true'), ('max_call_ms', '-1'),
                         ('private_journal_sha256', 'invalid'), ('independent_kill_zero_absence', 'EPERM-is-absence'),
                         ('walkthu_status', 'failed-public8-android-service-native-only')]:
            with self.subTest(key=key):
                old = self.fields[key]; self.fields[key] = bad
                with self.assertRaises(ValueError): parse(self.marker(), self.binding)
                self.fields[key] = old

    def test_unknown_fields_rejected(self):
        self.fields['phone_accuracy'] = 'true'
        with self.assertRaises(ValueError): parse(self.marker(), self.binding)

    def test_bound_output(self):
        with self.assertRaises(ValueError): parse('x' * 65537, self.binding)


if __name__ == '__main__':
    unittest.main()
