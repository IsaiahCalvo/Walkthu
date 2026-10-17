"""MIT. Source-only scoring boundary, never an estimator or provider admission."""
from evaluator import aggregate, rigid

SCOPE_KEYS = ('source_clock', 'clock_epoch', 'frame_epoch', 'artifact_sha256',
              'calibration_sha256', 'config_sha256', 'processing_sha256')
ROW_KEYS = {'index', 'source_ns', 'source_camera_index', 'position', 'quaternion_wxyz',
            'initialized', 'source_pose_validated', 'solver_class', 'policy_state',
            'policy_reason', 'scope', 'source_emission_ns', 'source_receipt_ns',
            'source_consumed_ns'}


def normalize(rows, expected_scope, queries=601):
    """Rows must come from a separately pinned, fully checked raw-proof cursor.

    Finite initialized raw poses remain diagnostic after the app policy retires.
    This check cannot substitute for the frontend/continuity proof cursor. The
    future executable runner must bind both that proof and its exact output hash.
    """
    if type(queries) is not int or not 1 <= queries <= 601:
        raise ValueError('fixed-entire-source-prefix-denominator')
    if type(expected_scope) is not dict or set(expected_scope) != set(SCOPE_KEYS):
        raise ValueError('explicit-source-model-scope')
    if any(type(v) is not str or not v or len(v) > 256 for v in expected_scope.values()):
        raise ValueError('bounded-source-model-scope')
    for key in ('artifact_sha256', 'calibration_sha256', 'config_sha256', 'processing_sha256'):
        value = expected_scope[key]
        if len(value) != 64 or any(c not in '0123456789abcdef' for c in value):
            raise ValueError('canonical-model-digest')
    result = []
    prior = None
    retired = False
    for index, row in enumerate(rows):
        if index >= queries or type(row) is not dict or set(row) != ROW_KEYS:
            raise ValueError('bounded-exact-normalized-row')
        if (type(row['index']) is not int or row['index'] != index or
                type(row['source_camera_index']) is not int or row['source_camera_index'] != index):
            raise ValueError('whole-contiguous601-source-cohort')
        if row['scope'] != expected_scope:
            raise ValueError('source-model-scope-changed')
        target = rigid.ns(row['source_ns'])
        if prior is not None and (target <= prior or target-prior > 250_000_000):
            raise ValueError('source-order-or-camera-gap')
        prior = target
        emission, receipt, consumed = (rigid.ns(row[k]) for k in
            ('source_emission_ns', 'source_receipt_ns', 'source_consumed_ns'))
        if receipt < emission or not target < consumed <= target+10_000_000:
            raise ValueError('native-source-consumption-or-receipt-clock')
        if (row['initialized'] is not None and type(row['initialized']) is not bool or
                type(row['source_pose_validated']) is not bool):
            raise ValueError('explicit-unknown-or-boolean-source-state')
        if row['policy_state'] not in ('waiting', 'conditional', 'lost', 'retired'):
            raise ValueError('explicit-policy-state')
        if retired and row['policy_state'] != 'retired':
            raise ValueError('sticky-policy-retirement')
        retired = retired or row['policy_state'] in ('lost', 'retired')
        for key in ('solver_class', 'policy_reason'):
            if type(row[key]) is not str or not row[key] or len(row[key]) > 256:
                raise ValueError('bounded-unknown-or-known-reason')
        admitted = row['source_pose_validated'] and row['initialized'] is True
        position = quaternion = None
        if admitted:
            position = rigid.vector(row['position'], 3)
            quaternion = rigid.quaternion(row['quaternion_wxyz'])
        elif row['position'] is not None or row['quaternion_wxyz'] is not None:
            raise ValueError('unknown-pose-must-remain-null')
        result.append({'index': index, 'source_camera_index': index, 't_ns': target,
            'position': position, 'quaternion': quaternion, 'initialized': row['initialized'],
            'admittedPose': admitted,
            'poseReason': 'separately-validated-initialized-source-pose' if admitted else 'UNKNOWN-source-pose',
            'solverClass': row['solver_class'], 'providerState': row['policy_state'],
            'providerReason': row['policy_reason'], 'sourceReceiptNs': receipt,
            'sourceEmissionNs': emission, 'sourceConsumedNs': consumed})
    if len(result) != queries:
        raise ValueError('missing-fixed-source-queries')
    return result


def score(rows, truth, expected_scope, queries=601):
    result = aggregate(normalize(rows, expected_scope, queries), truth, 20)
    result['summary'].update(
        schema='walkthu-GNU601-diagnostic-accuracy/v1',
        replaySemantics='source-ordered-offline-frozen-file-replay',
        AndroidExecuted=False, nativePhysicalAccuracy=None, appGateChanged=False,
        GTInputToEstimator=False, walkingHeading=None, runtimeProofRequired=True,
        rawProofNormalizationRequired=True)
    return result
