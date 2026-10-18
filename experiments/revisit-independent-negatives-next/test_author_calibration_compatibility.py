# SPDX-License-Identifier: MIT
"""Authored design only; no runtime while full-app gate owns compute."""
from fractions import Fraction
import unittest
from author_calibration_compatibility import audit, parameters, transform, tolerance

HEADER = b'rm3100_time_ns,rm3100_x,rm3100_y,rm3100_z,cal_rm3100_x,cal_rm3100_y,cal_rm3100_z\n'
IDENTITY = b'1\n1 1 1 0 0 0 0 0 0\n'


class FixedAuthorArithmeticControls(unittest.TestCase):
    def test_nontrivial_fixed_dependency_and_quantization_boundary(self):
        p = parameters(b'1\n2 4 5 1 -2 3 .25 .5 -.75\n')
        self.assertEqual(transform((Fraction(3), Fraction(2), Fraction(8)), p),
                         (Fraction(1), Fraction(3, 4), Fraction(11, 8)))
        self.assertEqual(tolerance(parameters(IDENTITY)), (Fraction(1, 10000),) * 3)
        row = b'1,3.0000,4.0000,1.0000,3.0001,4.0000,1.0000\n'
        result = audit(HEADER + row, IDENTITY)
        self.assertEqual(result['counts']['all_axes_inside_positions'], 1)
        result = audit(HEADER + row.replace(b'3.0001', b'3.0002'), IDENTITY)
        self.assertEqual(result['counts']['outside_envelope_positions'], 1)
        self.assertEqual(result['parameter_applicability'], 'unknown')

    def test_first32_positions_never_replace_invalid_with_later_good_row(self):
        good = lambda n: f'{n},3.0000,4.0000,1.0000,3.0000,4.0000,1.0000\n'.encode()
        invalid = b'1,NaN,4.0000,1.0000,3.0000,4.0000,1.0000\n'
        prefix = HEADER + invalid + b''.join(good(n) for n in range(2, 34))
        result = audit(prefix, IDENTITY)['counts']
        self.assertEqual(result['selected_body_positions'], 32)
        self.assertEqual(result['compared_positions'], 31)
        self.assertEqual(result['invalid_source_schema_positions'], 1)

    def test_truncated_missing_duplicate_and_failed_positions_conserved(self):
        row = b'1,3.0000,4.0000,1.0000,3.0000,4.0000,1.0000\n'
        zero = b'2,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000\n'
        counts = audit(HEADER + row + row + zero + b'3,3.0000,', IDENTITY)['counts']
        self.assertEqual(counts['compared_positions'], 1)
        self.assertEqual(counts['duplicate_or_backward_source_positions'], 1)
        self.assertEqual(counts['unknown_zero_or_failed_raw_positions'], 1)
        self.assertEqual(counts['unavailable_truncated_prefix_positions'], 1)
        self.assertEqual(counts['unavailable_missing_prefix_positions'], 28)

    def test_wrong_gain_schema_precision_and_extreme_representation_unknown(self):
        for calibration in (b'1\n0 1 1 0 0 0 0 0 0', b'1\n1e999999999 1 1 0 0 0 0 0 0'):
            self.assertEqual(audit(HEADER, calibration)['counts']['unknown_calibration_positions'], 32)
        row = b'1,3.000000,4.0000,1.0000,3.0000,4.0000,1.0000\n'
        self.assertEqual(audit(HEADER + row, IDENTITY)['counts']['invalid_source_schema_positions'], 1)
        missing = HEADER.replace(b'cal_rm3100_x', b'guessed_alias')
        self.assertEqual(audit(missing + row, IDENTITY)['counts']['unknown_header_positions'], 32)


if __name__ == '__main__':
    unittest.main()
