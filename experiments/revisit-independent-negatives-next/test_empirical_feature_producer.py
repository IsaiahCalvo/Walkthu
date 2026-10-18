# SPDX-License-Identifier: MIT
"""Authored adapter controls; no actual source, trained index or reference I/O."""
from collections import Counter
from dataclasses import dataclass
from fractions import Fraction
import hashlib
import io
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest

from produce_empirical_inventory import (FIELDS, SOURCE, MATCHER_PINS, clock_ns, feature_windows,
    claim_empty_output_directory, load_frozen_engine, rows_from_complete_maggie)
from empirical_inventory_gate import (SEAL_PROTOCOL_V2, reference_scope_v2,
    reference_scope_v2_valid, validate_reference_gate)


@dataclass(frozen=True)
class Sample:
    row_index: int
    raw_time_text: str
    source_time_us: object
    magnitude_ut: object


@dataclass(frozen=True)
class NumericWindow:
    id: int
    samples: tuple
    values: tuple
    source: object = 'historical-NCLT-default-must-not-escape'


def authored(rows, header_change=None):
    names = list(FIELDS) + ['unused_' + str(i) for i in range(117)]
    if header_change:
        header_change(names)
    body = ','.join(names) + '\n'
    for row in rows:
        # Every nonmagnetic field is deliberately nonnumeric, so any attempt to
        # numerically consume those fields fails rather than influencing features.
        body += ','.join(row + ['UNSELECTED-NONNUMERIC'] * 117) + '\n'
    return body.encode()


def parse(body):
    counts = Counter()
    samples = list(rows_from_complete_maggie(io.BytesIO(body), len(body),
        hashlib.sha256(body).hexdigest(), SimpleNamespace(ClockSample=Sample), counts, lambda: None))
    return samples, counts


class FeatureProducerControls(unittest.TestCase):
    def test_nonempty_terminal_maggie_field_and_padding_schema_refusal(self):
        row = ['1000000001', '3', '4', '0', '1', '2', '3']
        samples, _ = parse(authored([row], lambda names: names.__setitem__(-1, 'vl53l1x_time_ns')))
        self.assertEqual(samples[0].magnitude_ut, 5)
        for change in (lambda names: names.__setitem__(-1, ''),
                       lambda names: names.__setitem__(-1, names[-2]),
                       lambda names: names.__setitem__(0, 'undeclared_clock_alias')):
            with self.assertRaises(ValueError):
                parse(authored([row], change))

    def test_fresh_owner_directory_accepted_nonempty_reuse_preserved_and_refused(self):
        with tempfile.TemporaryDirectory(dir='/dev/shm') as folder:
            path = Path(folder) / 'new-output'
            claim_empty_output_directory(path)
            claim_empty_output_directory(path)  # Fresh owner-created EMPTY directory.
            prior = path / 'prior-unique-artifact'
            prior.write_bytes(b'authored-prior-artifact-preserve')
            with self.assertRaises(ValueError):
                claim_empty_output_directory(path)
            self.assertEqual(prior.read_bytes(), b'authored-prior-artifact-preserve')
            target = Path(folder) / 'empty-real-target'
            target.mkdir()
            alias = Path(folder) / 'symbolic-output'
            alias.symlink_to(target, target_is_directory=True)
            with self.assertRaises(ValueError):
                claim_empty_output_directory(alias)
            self.assertTrue(alias.is_symlink())
            self.assertEqual(list(target.iterdir()), [])

    def test_loader_refuses_changed_source_before_execution_or_import_mutation(self):
        with tempfile.TemporaryDirectory(dir='/dev/shm') as folder:
            root = Path(folder)
            first = root / next(iter(MATCHER_PINS.values()))[0]
            first.parent.mkdir()
            first.write_text('raise AssertionError("unreviewed source executed")\n')
            prior = {name: sys.modules.get(name) for name in MATCHER_PINS}
            with self.assertRaises(ValueError):
                with load_frozen_engine(root):
                    self.fail('changed source cannot produce a matcher')
            self.assertEqual(prior, {name: sys.modules.get(name) for name in MATCHER_PINS})

    def test_exact_ns_fraction_and_only_declared_magnetic_fields(self):
        body = authored([['1000000001', '3', '4', '0', '1', '2', '3']])
        samples, counts = parse(body)
        self.assertEqual(samples[0].source_time_us, Fraction(1000000001, 1000))
        self.assertEqual(samples[0].raw_time_text, '1000000001')
        self.assertEqual(samples[0].magnitude_ut, 5)
        self.assertEqual(counts['complete_source_eof_and_sha_held'], 1)

    def test_invalid_magnetic_and_failed_zero_raw_remain_unknown(self):
        body = authored([['1001', '3', '4', '0', '0', '0', '0'],
                         ['2001', 'nan', '4', '0', '1', '2', '3']])
        samples, counts = parse(body)
        self.assertEqual([s.magnitude_ut for s in samples], [None, None])
        self.assertEqual(counts['source_rows'], 2)
        self.assertEqual(counts['invalid_magnetic_rows'], 2)

    def test_duplicate_backward_clocks_reach_builder_without_sort_or_replacement(self):
        body = authored([[t, '3', '4', '0', '1', '2', '3'] for t in ['3001', '3001', '2001']])
        samples, _ = parse(body)
        self.assertEqual([s.raw_time_text for s in samples], ['3001', '3001', '2001'])

    def test_unparseable_zero_and_rounded_clocks_fail_the_run(self):
        for bad in ['0', '-1', '1.0', '1e9', 'NaN', '1' * 25]:
            with self.assertRaises(ValueError):
                clock_ns(bad)

    def test_complete_identity_and_schema_refuse_without_replacement(self):
        body = authored([['1001', '3', '4', '0', '1', '2', '3']])
        for size, sha in [(len(body) - 1, hashlib.sha256(body).hexdigest()), (len(body), '0' * 64)]:
            with self.assertRaises(ValueError):
                list(rows_from_complete_maggie(io.BytesIO(body), size, sha,
                    SimpleNamespace(ClockSample=Sample), Counter(), lambda: None))
        with self.assertRaises(ValueError):
            parse(authored([], lambda names: names.__setitem__(1, names[2])))
        with self.assertRaises(ValueError):
            parse(body.replace(b'UNSELECTED-NONNUMERIC,', b'', 1))

    def test_window_source_override_preserves_values_and_exact_source_times(self):
        samples = tuple(Sample(i, str(1_000_000_001 + i * 500_000_000),
            Fraction(1_000_000_001 + i * 500_000_000, 1000), i + 1) for i in range(16))
        old = NumericWindow(4, samples, tuple(range(16)))
        engine = SimpleNamespace(emit_windows=lambda rows, counts: iter([old]))
        [(numeric, identity)] = list(feature_windows(engine, iter(samples), Counter(), 'test2'))
        self.assertIs(numeric.source, SOURCE)
        self.assertEqual(numeric.values, old.values)
        self.assertIs(numeric.samples, old.samples)
        self.assertEqual(identity.sample_ns, tuple(int(s.raw_time_text) for s in samples))
        self.assertEqual(identity.id, 'test2:w4')
        self.assertFalse(SOURCE.qualified_relocation)
        scoped = reference_scope_v2()
        self.assertTrue(reference_scope_v2_valid({'reference_access_scope': scoped}))
        self.assertFalse(reference_scope_v2_valid({'optical_reference_accessed': False}))
        self.assertTrue(scoped['historical_BBG_schema_prefix_downloaded_and_expanded'])
        for change in ({'optical_numeric_values_consumed': True},
                       {'optical_numeric_values_consumed': 0},
                       {'optical_numeric_values_consumed': None},
                       {'complete_BBG_acquired_in_this_evaluation_before_seal': True},
                       {'historical_BBG_prefix_input_to_producer': True},
                       {'historical_study_fully_reference_blind': True}):
            self.assertFalse(reference_scope_v2_valid({'reference_access_scope': {**scoped, **change}}))
        # Reuse the authored fixed-complete receipt fixture, never actual data.
        from test_empirical_source_task import sealed
        import json
        receipt, inventory, seal = sealed()
        seal.update(protocol=SEAL_PROTOCOL_V2, reference_access_scope=scoped)
        self.assertFalse(validate_reference_gate(receipt, inventory, json.dumps(seal).encode())['metric_scoring_allowed'])
        seal.pop('reference_access_scope')
        with self.assertRaises(ValueError):
            validate_reference_gate(receipt, inventory, json.dumps(seal).encode())


if __name__ == '__main__':
    unittest.main()
