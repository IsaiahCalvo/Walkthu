# SPDX-License-Identifier: MIT
"""Source-ready authored calibration schema controls; not executed during full gate."""
import unittest
from inspect_uav_maggie_calibration import calibration_schema


class CalibrationSchemaControls(unittest.TestCase):
    def test_finite_nondefault_is_not_applicability(self):
        result = calibration_schema(b'1\n2 3 4 5 6 7 .1 .2 .3\n')
        self.assertEqual(result['state'], 'finite_count1_parameters9')
        self.assertFalse(result['matches_default_identity'])
        self.assertFalse(result['applied'])
        self.assertEqual(result['applicability'], 'unknown')
        self.assertNotIn('coefficients', result)

    def test_default_identity_is_preserved_without_promotion(self):
        result = calibration_schema(b'1\n1 1 1 0 0 0 0 0 0\n')
        self.assertTrue(result['matches_default_identity'])
        self.assertEqual(result['applicability'], 'unknown')

    def test_bad_count_nonfinite_encoding_and_delimiters_stay_unknown(self):
        cases = ((b'2\n1 1 1 0 0 0 0 0 0', 'unknown_schema'),
                 (b'1\nNaN 1 1 0 0 0 0 0 0', 'unknown_nonfinite_parameters'),
                 (b'1\n1,1,1,0,0,0,0,0,0', 'unknown_schema'),
                 (b'1\n\xff', 'unknown_encoding'),
                 (b'1\nno 1 1 0 0 0 0 0 0', 'unknown_numeric_schema'))
        for source, expected in cases:
            result = calibration_schema(source)
            self.assertEqual(result['state'], expected)
            self.assertFalse(result['applied'])


if __name__ == '__main__':
    unittest.main()
