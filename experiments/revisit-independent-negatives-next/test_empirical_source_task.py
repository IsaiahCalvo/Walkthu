# SPDX-License-Identifier: MIT
"""Authored offline source/seal controls. Prepared UNRUN, no actual data/network."""
import io
import contextlib
import json
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch, Mock
import zlib
import acquire_empirical_members
from empirical_source_stream import local_header, stream_member, OUTPUT_CHUNK, INPUT_CHUNK
from empirical_inventory_gate import (validate_reference_gate, metric_reference_qualified, digest,
                                     SEAL_PROTOCOL, FEATURE_LENGTHS, FEATURE_COMPRESSED_LENGTHS)
from empirical_reference import Window, Query, close_inventory


class BoundedSink(io.BytesIO):
    def __init__(self, cap):
        super().__init__()
        self.cap = cap

    def write(self, data):
        if len(data) > self.cap:
            raise AssertionError('output chunk exceeded source contract')
        return super().write(data)


class BoundedRead(io.BytesIO):
    def read(self, count=-1):
        if not 0 <= count <= INPUT_CHUNK:
            raise AssertionError('unbounded source read')
        return super().read(count)


def packed(raw):
    compressor = zlib.compressobj(wbits=-15)
    data = compressor.compress(raw) + compressor.flush()
    return data, {'compressed': len(data), 'uncompressed': len(raw), 'crc32': zlib.crc32(raw)}


def sealed():
    old = Window('old', 'test2', 'declared-source-epoch', tuple(range(1, 17)))
    query = Window('query', 'test3', 'declared-source-epoch', tuple(range(40_000_000_000, 40_000_000_016)))
    inventory = close_inventory([old], [Query(query, 'unknown')])
    receipt = json.dumps({'status': 'passed', 'phase': 'features', 'source_pre_held': True,
        'source_post_held': True, 'source_final_held': True, 'content_parsed': False,
        'optical_rows_parsed': False, 'error': None,
        'oom_deltas': {'oom': 0, 'oom_kill': 0, 'oom_group_kill': 0}, 'members': [
        {'id': name, 'name': '20220414_researchData/flight_data/' + name + '.csv',
         'crc32_verified': True, 'deflate_eof_verified': True,
         'expanded_observed_sha256': char * 64, 'compressed_observed_sha256': char * 64,
         'expanded_bytes': expanded, 'compressed_bytes': compressed}
        for (name, char), expanded, compressed in zip(
            [('test2_maggie', 'a'), ('test3_maggie', 'b')], FEATURE_LENGTHS, FEATURE_COMPRESSED_LENGTHS)]}).encode()
    seal = {'protocol': SEAL_PROTOCOL, 'closed': True, 'inventory_sha256': digest(inventory),
            'feature_receipt_sha256': digest(receipt), 'source_streams_consumed_complete': True,
            'optical_reference_accessed': False, 'training_episode': 'test2', 'query_episode': 'test3',
            'verification_enrollment': False, 'producer_source_sha256': 'c' * 64,
            'feature_source_sha256': {'test2_maggie': 'a' * 64, 'test3_maggie': 'b' * 64}}
    return receipt, inventory, seal


class EmpiricalSourceTaskControls(unittest.TestCase):
    def test_bounded_complete_stream_length_crc_eof(self):
        raw = b'authored-opaque-source\n' * 20_000
        compressed, member = packed(raw)
        cs, es = BoundedSink(INPUT_CHUNK), BoundedSink(OUTPUT_CHUNK)
        result = stream_member(BoundedRead(compressed), cs, es, member, lambda: None)
        self.assertEqual(es.getvalue(), raw)
        self.assertEqual(cs.getvalue(), compressed)
        self.assertTrue(result['crc32_verified'])
        self.assertTrue(result['deflate_eof_verified'])
        self.assertFalse(result['whole_archive_hash_validated'])

    def test_wrong_crc_short_stream_and_trailing_deflate_refuse(self):
        compressed, member = packed(b'authored opaque source')
        for data, meta in ((compressed[:-1], member),
                           (compressed, {**member, 'crc32': member['crc32'] ^ 1}),
                           (compressed + b'extra', {**member, 'compressed': len(compressed) + 5})):
            with self.assertRaises(ValueError):
                stream_member(BoundedRead(data), io.BytesIO(), io.BytesIO(), meta, lambda: None)

    def test_inflate_overrun_refuses_before_unbounded_write(self):
        compressed, member = packed(b'x' * 200_000)
        member['uncompressed'] = 31
        with self.assertRaises(ValueError):
            stream_member(BoundedRead(compressed), io.BytesIO(), BoundedSink(OUTPUT_CHUNK), member, lambda: None)

    def test_local_header_flags_sizes_and_exact_length(self):
        member = {'flags': 0, 'compressed': 5, 'uncompressed': 9, 'crc32': 123}
        raw = struct.pack('<4s5H3I2H', b'PK\x03\x04', 20, 0, 8, 0, 0, 123, 5, 9, 5, 0)
        self.assertEqual(local_header(raw, member), (5, 0))
        with self.assertRaises(ValueError):
            local_header(raw + b'x', member)
        with self.assertRaises(ValueError):
            local_header(raw, {**member, 'uncompressed': 10})

    def test_seal_all_status_unknown_preserved_and_metric_stays_blocked(self):
        receipt, inventory, seal = sealed()
        result = validate_reference_gate(receipt, inventory, json.dumps(seal).encode())
        self.assertEqual(result['query_windows'], 1)
        self.assertFalse(result['metric_scoring_allowed'])
        self.assertFalse(result['optical_rows_parsed'])

    def test_missing_closed_seal_prior_reference_and_enrollment_refuse(self):
        receipt, inventory, seal = sealed()
        for change in ({'closed': False}, {'optical_reference_accessed': True},
                       {'source_streams_consumed_complete': False}, {'verification_enrollment': True}):
            with self.assertRaises(ValueError):
                validate_reference_gate(receipt, inventory, json.dumps({**seal, **change}).encode())
        # Exercise the actual acquisition entry point: an initial phase plan has
        # no qualified seal, so it must fail before opening any HTTP response.
        with tempfile.TemporaryDirectory(dir='/dev/shm') as folder:
            root = Path(folder)
            plan = root / 'plan.json'
            plan.write_text(json.dumps({'pins': [], 'members': [{'id': name} for name in
                ('test2_maggie', 'test3_maggie', 'test2_bbg', 'test3_bbg')],
                'reference_gate_inputs': None, 'reference_gate_pins': []}))
            opener = Mock()
            state = {'actual_accounted': 0, 'ceiling': 15 * 1024**3,
                     'raw_memory_current': 0, 'all_memory_stat': {},
                     'oom': 0, 'oom_kill': 0, 'oom_group_kill': 0}
            with patch.object(acquire_empirical_members.resource, 'setrlimit'), \
                 patch.object(acquire_empirical_members.os, 'sched_setaffinity'), \
                 patch.object(acquire_empirical_members.signal, 'signal'), \
                 patch.object(acquire_empirical_members.signal, 'alarm'), \
                 patch.object(acquire_empirical_members, 'memory', return_value=state), \
                 patch.object(acquire_empirical_members.urllib.request, 'build_opener', return_value=opener), \
                 patch.object(acquire_empirical_members.sys, 'argv', ['acquire', str(plan), digest(plan.read_bytes()), 'references', str(root / 'output')]), \
                 contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(acquire_empirical_members.main(), 1)
            opener.open.assert_not_called()

    def test_tampered_or_incomplete_source_inventory_refuses(self):
        receipt, inventory, seal = sealed()
        with self.assertRaises(ValueError):
            validate_reference_gate(receipt, inventory + b' ', json.dumps(seal).encode())
        with self.assertRaises(ValueError):
            validate_reference_gate(receipt, inventory, json.dumps({**seal, 'feature_source_sha256': {}}).encode())

    def test_failed_or_wrong_length_member_cannot_open_reference_gate(self):
        receipt, inventory, seal = sealed()
        for change in ({'source_final_held': False}, {'error': 'failed guard'},
                       {'content_parsed': True}, {'oom_deltas': {'oom': 1, 'oom_kill': 0, 'oom_group_kill': 0}}):
            changed = json.dumps({**json.loads(receipt), **change}).encode()
            with self.assertRaises(ValueError):
                validate_reference_gate(changed, inventory, json.dumps({**seal, 'feature_receipt_sha256': digest(changed)}).encode())
        changed = json.loads(receipt)
        changed['members'][0]['expanded_bytes'] -= 1
        changed = json.dumps(changed).encode()
        with self.assertRaises(ValueError):
            validate_reference_gate(changed, inventory, json.dumps({**seal, 'feature_receipt_sha256': digest(changed)}).encode())

    def test_oversized_external_gate_refuses_before_body_read(self):
        with tempfile.TemporaryDirectory(dir='/dev/shm') as folder:
            path = Path(folder) / 'authored-sparse-oversized.json'
            with path.open('wb') as stream:
                stream.truncate(8 * 1024**2 + 1)
            with self.assertRaises(ValueError):
                acquire_empirical_members.bounded_gate_body(path)

    def test_unit_and_shared_frame_cannot_be_invented_by_acquisition(self):
        self.assertFalse(metric_reference_qualified({'unit_status': 'unqualified', 'shared_frame_status': 'unqualified'}))
        declared = {'unit_status': 'qualified-primary-source', 'shared_frame_status': 'qualified-primary-source',
                    'metric_unit': 'm', 'shared_frame_id': 'author-declared-lab-frame',
                    'unit_evidence_sha256': 'a' * 64, 'frame_evidence_sha256': 'b' * 64}
        self.assertTrue(metric_reference_qualified(declared))
        self.assertFalse(metric_reference_qualified({**declared, 'unit_evidence_sha256': 'x' * 64}))
        self.assertFalse(metric_reference_qualified({**declared, 'shared_frame_status': 'unknown'}))


if __name__ == '__main__':
    unittest.main()
