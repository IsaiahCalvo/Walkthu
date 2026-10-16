"""Four authored admission controls, run inside the same90s preflight only."""
import copy
import json
from pathlib import Path
import unittest

from certificate import validate

ORDER = ('post_receipt', 'post_terminal', 'post_outer', 'post_outer_terminal', 'post_outer_final',
         'original_failed_receipt', 'original_failed_outer_final')


class CaptureAdmissionTests(unittest.TestCase):
    def setUp(self):
        self.rows = json.loads((Path(__file__).parent / 'admission-fixture.json').read_bytes())

    def validate(self, rows):
        validate(*(rows[key] for key in ORDER))

    def test_actual_saved_separate_certificate_is_accepted_without_rewriting_failure(self):
        self.validate(self.rows)
        self.assertEqual(self.rows['original_failed_receipt']['status'], 'failed')
        self.assertFalse(self.rows['post_receipt']['runtime_capture_admitted'])

    def test_old_failure_or_new_certificate_cannot_be_relabelled(self):
        for record, key, value in (
                ('original_failed_receipt', 'status', 'passed'),
                ('post_receipt', 'original_failure_rewritten', True),
                ('post_receipt', 'historical_extra_raw_alias_chains_attested', True),
                ('post_receipt', 'new_compiler_actions', 1)):
            rows = copy.deepcopy(self.rows); rows[record][key] = value
            with self.subTest(record=record, key=key), self.assertRaises(ValueError): self.validate(rows)

    def test_nonfinite_boolean_or_overremaining_wall_and_unknown_cleanup_reject(self):
        for record, key, value in (
                ('post_outer_final', 'actual_final_postwrite_wall_s', True),
                ('post_outer_final', 'actual_final_postwrite_wall_s', float('nan')),
                ('post_outer_final', 'actual_final_postwrite_wall_s', 155.693),
                ('post_outer_final', 'no_children_remaining', None),
                ('post_terminal', 'after_all_terminal_durable_writes', False)):
            rows = copy.deepcopy(self.rows); rows[record][key] = value
            with self.subTest(record=record, key=key), self.assertRaises(ValueError): self.validate(rows)

    def test_missing_failed_smoke_or_nonreject_parser_cannot_admit_capture(self):
        rows = copy.deepcopy(self.rows); rows['post_receipt']['processes'].pop()
        with self.assertRaises(ValueError): self.validate(rows)
        for index, exit_code in ((0, 1), (4, 2), (10, 0)):
            rows = copy.deepcopy(self.rows); rows['post_receipt']['processes'][index]['exit_code'] = exit_code
            with self.subTest(index=index), self.assertRaises(ValueError): self.validate(rows)


if __name__ == '__main__': raise SystemExit('Controls run only through the guarded capture entry')
