"""MIT. Authored controls only; never opens real GT, sensor or pose records."""
import copy
import hashlib
from pathlib import Path
import unittest
from normalized import normalize, score

HERE = Path(__file__).resolve().parent
SCOPE = {k: v for k, v in zip(
    ('source_clock', 'clock_epoch', 'frame_epoch', 'artifact_sha256',
     'calibration_sha256', 'config_sha256', 'processing_sha256'),
    ('authored-source', 'authored-clock', 'authored-world', 'a'*64, 'b'*64, 'c'*64, 'd'*64))}


def rows(n=601):
    return [{'index': i, 'source_camera_index': i, 'source_ns': str(9007199254740993+i*50_000_000),
        'source_consumed_ns': str(9007199254740993+i*50_000_000+1_000_000),
        'source_emission_ns': str(1000+i*60_000_000), 'source_receipt_ns': str(1001+i*60_000_000),
        'position': [i*.01, 0, 0], 'quaternion_wxyz': [1, 0, 0, 0],
        'initialized': True, 'source_pose_validated': True, 'solver_class': 'converged',
        'policy_state': 'conditional', 'policy_reason': 'authored-only', 'scope': dict(SCOPE)}
        for i in range(n)]


def truth(values):
    return [{'t_ns': int(r['source_ns']), 'position': tuple(r['position']),
             'quaternion': tuple(r['quaternion_wxyz'])} for r in values]


class BoundaryControls(unittest.TestCase):
    def test_numerical_port_reverses_exactly(self):
        import json
        p = json.loads((HERE/'numerical-port.json').read_bytes())
        original = HERE.parents[1]/'experiments/causal-solver-accuracy/evaluator.py'
        b = (HERE/'evaluator.py').read_bytes()
        self.assertEqual(hashlib.sha256(b).hexdigest(), p['ported_sha256'])
        reverse = b.replace(b'len(samples)>601', b'len(samples)>201').replace(
            b'fixed601-rate-policy', b'fixed201-rate-policy').replace(b"'all601'", b"'all201'")
        self.assertEqual(reverse, original.read_bytes())
        self.assertEqual(hashlib.sha256(reverse).hexdigest(), p['source_sha256'])

    def test_full601_denominator_and_last_pose_are_scored(self):
        r = rows(); t = truth(r); r[-1]['position'][0] += 2
        result = score(r, t, SCOPE)['summary']
        self.assertEqual(result['queries'], 601)
        self.assertEqual(result['groups']['all601']['ate']['count'], 600)
        self.assertAlmostEqual(result['groups']['all601']['ate']['max'], 2)
        self.assertEqual(result['groups']['all601']['fixedLagTranslation']['count'], 581)
        self.assertIsNone(result['nativePhysicalAccuracy'])
        self.assertFalse(result['GTInputToEstimator'])

    def test_missing_last_row_never_silently_changes_denominator(self):
        with self.assertRaisesRegex(ValueError, 'missing-fixed-source-queries'):
            normalize(rows(600), SCOPE)

    def test_extra602_row_is_refused(self):
        with self.assertRaises(ValueError): normalize(rows(602), SCOPE)

    def test_boolean_index_and_query_count_are_not_integers(self):
        for key in ('index', 'source_camera_index'):
            r = rows(1); r[0][key] = False
            with self.assertRaises(ValueError): normalize(r, SCOPE, 1)
        with self.assertRaises(ValueError): normalize(rows(1), SCOPE, True)

    def test_unknown_initialization_remains_null_and_unscored(self):
        r = rows(3); t = truth(r)
        r[1].update(initialized=None, source_pose_validated=False, position=None, quaternion_wxyz=None)
        s = score(r, t, SCOPE, 3)['summary']['groups']['all601']
        self.assertEqual(s['queries'], 3); self.assertEqual(s['alignedQueries'], 2)
        self.assertEqual(s['adjacentTranslation']['count'], 0)

    def test_unproven_nonnull_pose_cannot_enter_diagnostic_scoring(self):
        r = rows(1); r[0]['source_pose_validated'] = False
        with self.assertRaises(ValueError): normalize(r, SCOPE, 1)

    def test_no_reseed_when_first_valid_pose_has_no_reference(self):
        r = rows(3); result = score(r, truth(r)[1:], SCOPE, 3)['summary']
        self.assertFalse(result['firstSourceAnchorReferenceAvailable'])
        self.assertEqual(result['groups']['all601']['ate']['count'], 0)

    def test_raw_diagnostics_continue_after_sticky_policy_retirement(self):
        r = rows(4); t = truth(r)
        r[1]['policy_state'] = 'lost'
        for value in r[2:]: value['policy_state'] = 'retired'
        s = score(r, t, SCOPE, 4)['summary']
        self.assertEqual(s['groups']['all601']['alignedQueries'], 4)
        self.assertEqual(s['groups']['provider:retired']['queries'], 2)
        self.assertFalse(s['newCandidateAuthority'])

    def test_policy_cannot_recover_after_loss(self):
        r = rows(4); r[1]['policy_state'] = 'lost'
        with self.assertRaisesRegex(ValueError, 'sticky-policy-retirement'):
            normalize(r, SCOPE, 4)

    def test_source_model_and_world_substitutions_are_refused(self):
        for key in SCOPE:
            r = rows(2); r[1]['scope'][key] += 'changed'
            with self.assertRaises(ValueError): normalize(r, SCOPE, 2)

    def test_canonical_large_source_clock_preserved(self):
        self.assertEqual(normalize(rows(1), SCOPE, 1)[0]['t_ns'], 9007199254740993)
        r = rows(1); r[0]['source_ns'] = '09007199254740993'
        with self.assertRaises(ValueError): normalize(r, SCOPE, 1)

    def test_no_receipt_or_consumption_clock_substitution(self):
        for key, value in [('source_consumed_ns', rows(1)[0]['source_ns']),
                           ('source_receipt_ns', '999')]:
            r = rows(1); r[0][key] = value
            with self.assertRaises(ValueError): normalize(r, SCOPE, 1)

    def test_nonfinite_pose_and_bad_quaternion_are_refused(self):
        for key, value in [('position', [float('nan'), 0, 0]),
                           ('quaternion_wxyz', [2, 0, 0, 0])]:
            r = rows(1); r[0][key] = value
            with self.assertRaises(ValueError): normalize(r, SCOPE, 1)

    def test_prefix_trace_is_byte_identical_without_future_alignment(self):
        r = rows(601); t = truth(r); full = score(r, t, SCOPE)
        prefix = score(r[:101], t, SCOPE, 101)
        self.assertEqual(prefix['trace'], full['trace'][:101])

    def test_input_objects_are_not_mutated(self):
        r = rows(3); t = truth(r); old = copy.deepcopy((r, t, SCOPE))
        score(r, t, SCOPE, 3)
        self.assertEqual((r, t, SCOPE), old)


if __name__ == '__main__': unittest.main(verbosity=2)
