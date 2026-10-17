"""Authored serialized records; no sealed real support is read by controls."""
from dataclasses import asdict
import hashlib
import json
import unittest

from guard import Window
from saved_support import decode


def encoded(value):
    return (json.dumps(value, sort_keys=True, separators=(',', ':'))+'\n').encode()


class SavedSupportControls(unittest.TestCase):
    def fixture(self):
        scope = 'authored-common-clock-us-unknown-physical-error'
        windows = [Window(str(i), start, start+8_000_000, scope) for i, start in enumerate((0, 6_000_000, 12_000_000))]
        query = Window('99', 100_000_000, 108_000_000, scope)
        batch = {'training': [asdict(w) for w in windows], 'queries': [{'window': asdict(query), 'status': 'candidate',
                 'matched_training_id': '0', 'direction': 'forward', 'prior_anchor_us': 8_000_000}],
                 'cutoff_us': 50_000_000, 'excluded_split_boundary_windows': 0}
        rows = [['query', 99, query.start_us, query.end_us, 'verification',
                 [[int(w.id), w.start_us, w.end_us, True] for w in windows], [0, 1, 2]]]
        for i in range(3):
            for direction in ('forward', 'reverse'):
                rows.append(['direction', 99, i, direction, 'dtw', '0x0.0p+0', '0x0.0p+0', 124, 'finite'])
        rows.append(['groups', 99, [{'ids': [0, 1, 2], 'matches':
            [[int(w.id), w.start_us, w.end_us, '0x0.0p+0', 'forward'] for w in windows],
            'sequential_edges': [[0, 1], [1, 2]], 'overlap_edges': [[0, 1], [1, 2]]}]])
        rows.append(['result', 99, ['candidate', [query.end_us, 8_000_000, 'forward', '0x0.0p+0', 'verification']]])
        return batch, rows

    def parse(self, batch, rows, expected_query_count=1, expected_hash=None):
        body = encoded(batch); lines = [encoded(row) for row in rows]
        return decode(body, lines, hashlib.sha256(body).hexdigest(),
            expected_hash or hashlib.sha256(b''.join(lines)).hexdigest(), 3, expected_query_count)

    def test_actual_ordered_relation_fixture_withdraws_original_candidate(self):
        batch, rows = self.fixture(); result = self.parse(batch, rows)
        self.assertEqual(result[0]['original_prediction'], batch['queries'][0])
        self.assertEqual(result[0]['guard']['confidence'], 'withdrawn')
        self.assertFalse(result[0]['guard']['reference_labels_used'])

    def test_whole_support_hash_mismatch_refuses(self):
        batch, rows = self.fixture()
        with self.assertRaisesRegex(ValueError, 'hash differs'):
            self.parse(batch, rows, expected_hash='0'*64)

    def test_missing_reverse_direction_cannot_claim_complete(self):
        batch, rows = self.fixture(); rows.pop(2)
        with self.assertRaisesRegex(ValueError, 'direction coverage'):
            self.parse(batch, rows)

    def test_fabricated_overlap_edge_rejected(self):
        batch, rows = self.fixture(); rows[-2][2][0]['overlap_edges'].append([0, 2])
        with self.assertRaisesRegex(ValueError, 'edge relation'):
            self.parse(batch, rows)

    def test_missing_result_cannot_shrink_query_denominator(self):
        batch, rows = self.fixture(); rows.pop()
        with self.assertRaisesRegex(ValueError, 'all query statuses'):
            self.parse(batch, rows)

    def test_unqueried_low_information_is_preserved(self):
        batch, rows = self.fixture()
        batch['queries'].append({'window': {'id': '100', 'start_us': 110_000_000, 'end_us': 118_000_000,
            'scope': batch['queries'][0]['window']['scope']}, 'status': 'low_information',
            'matched_training_id': None, 'direction': None, 'prior_anchor_us': None})
        rows.append(['unqueried', '100', 'low_information', 'pinned-orchestrator-no-comparison'])
        result = self.parse(batch, rows, expected_query_count=2)
        self.assertEqual(len(result), 2)
        self.assertEqual(result[1]['guard']['confidence'], 'original-abstention')


if __name__ == '__main__':
    unittest.main(verbosity=2)
