"""Event-boundary controls for identity joins and past-only radio context."""
import unittest
from candidate import BASE
from replay import generate, assert_protocol, assert_sources, sha
from pathlib import Path
import tempfile
import sys
sys.path.insert(0, str(BASE.parent/'indoor-replay'))
from model import Event
from test_candidate import A


def magnetic(values, start):
    return [Event(1000+start+i*.5, 'magnetic', {'x': v, 'y': 0, 'z': 0},
                  'authored', 100+start+i*.5, 1000+start+i*.5,
                  f'authored:{start}:{i}', ['MAGN', str(1000+start+i*.5),
                                          str(100+start+i*.5)])
            for i,v in enumerate(values)]


def wifi(t, identifier):
    return Event(t, 'wifi', {'id': identifier, 'rssi_dbm': -50}, 'authored')


class ReplayControls(unittest.TestCase):
    def test_frozen_protocol_guard(self):
        assert_protocol(Path(__file__).parent/'protocol.md')
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'changed.md'; path.write_text('edited protocol')
            with self.assertRaisesRegex(RuntimeError, 'pre-data frozen'):
                assert_protocol(path)

    def test_post_run_source_guard(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); path = root/'source.py'; path.write_text('original')
            hashes = {'source.py': sha(path)}; assert_sources(hashes, root)
            path.write_text('edited during worker')
            with self.assertRaisesRegex(RuntimeError, 'source changed'):
                assert_sources(hashes, root)

    def test_reverse_radio_joins_old_start_not_old_end(self):
        # AP a is present at old start, b only at old end, a at return end.
        first = magnetic(A, 0)
        events = [wifi(1000, 'authored-a'), *first[:7], wifi(1003.1, 'authored-b'),
                  *first[7:], *magnetic(A[::-1], 45)[:10], wifi(1050, 'authored-a'),
                  *magnetic(A[::-1], 45)[10:]]
        pairs, diagnostic = generate(events, 'authored-device')
        self.assertEqual(diagnostic['candidate_directions'], {'reverse': 1})
        self.assertEqual(len(pairs), 1)
        self.assertEqual(pairs[0].prior_end_s, 1000)
        self.assertEqual(pairs[0].current_end_s, 1052.5)
        self.assertEqual(pairs[0].radio_gate, 'pass')
        self.assertEqual(diagnostic['missing_anchor_context'], 0)
        self.assertEqual(diagnostic['causal_overlap_violations'], 0)

    def test_future_radio_cannot_change_decisions_or_gates(self):
        events = [*magnetic(A, 0), *magnetic(A, 45)]
        a = generate(events, 'authored')
        b = generate(events+[wifi(1100, 'future-only')], 'authored')
        self.assertEqual(a, b)
        self.assertEqual(a[0][0].radio_gate, 'unavailable')

    def test_receipt_regression_is_not_silently_sorted(self):
        events = magnetic(A, 0)
        with self.assertRaisesRegex(ValueError, 'receipt stream'):
            generate(events[::-1], 'authored')

    def test_future_native_clock_does_not_supply_receipt_epoch(self):
        pairs, _ = generate([*magnetic(A, 0), *magnetic(A, 45)], 'authored')
        self.assertEqual(pairs[0].prior_end_s, 1007.5)
        self.assertNotEqual(pairs[0].prior_end_s, 107.5)


if __name__ == '__main__':
    unittest.main()
