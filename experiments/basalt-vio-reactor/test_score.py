"""Authored clock-boundary controls; no estimator/reference replay."""
import json
from pathlib import Path
import tempfile
import unittest
from score import ns, normalized


class ExactOutput(unittest.TestCase):
    def test_exact_signed_int64_strings_only(self):
        self.assertEqual(ns('1600000000000000001'), 1600000000000000001)
        self.assertEqual(ns('9223372036854775807'), 9223372036854775807)
        for value in [1600000000000000001, True, None, '', '01', '-1', '1.0', '１', '9223372036854775808']:
            with self.subTest(value=value), self.assertRaises(ValueError):
                ns(value)

    def test_output_does_not_forgive_missing_or_numeric_clock_and_boolean_revision(self):
        row = {'target_ns': '100', 'consumed_imu_ns': '101', 'emission_steady_ns': '200', 'receipt_steady_ns': '201',
               'maximum_consumed_imu_gap_ns': '1', 'revision': 0, 'finite': False, 'synthetic_support_eligible': False}
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / 'authored.jsonl'
            file.write_text(json.dumps(row) + '\n')
            self.assertEqual(normalized(file)[0]['target_ns'], 100)
            for patch in [{'target_ns': 100}, {'revision': False}, {'finite': 1}]:
                file.write_text(json.dumps({**row, **patch}) + '\n')
                with self.assertRaises(ValueError):
                    normalized(file)
            del row['consumed_imu_ns']
            file.write_text(json.dumps(row) + '\n')
            with self.assertRaises(KeyError):
                normalized(file)


if __name__ == '__main__':
    unittest.main()
