"""Cross-modal labels from the official PROVIDED NCLT trajectory, not physical truth.

Pure stdlib. No magnetic values, descriptors, matching scores or model parameters
are accepted. Public CSV access requires a sealed prediction metadata batch.
"""
from bisect import bisect_left, bisect_right
from collections import Counter
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
import hashlib
import math
from pathlib import Path

SCOPE = 'NCLT:2012-01-08:common-UTIME-us:NED-body-metres'
MAX_REFERENCE_GAP_US = 100_000  # Existing dense-reference availability policy, unchanged.
MIN_TRAIN_SEPARATION_US = 30_000_000
NEGATIVE_DISTANCE_M = 8.0
MAX_REFERENCE_ROWS = 1_000_000
MAX_CSV_BYTES = 128 * 1024 * 1024
_SEAL = object()


def exact_us(value):
    if type(value) is not int or not 0 <= value <= 9223372036854775807:
        raise ValueError('exact nonnegative integer microseconds required; no epoch fit')
    return value


def identifier(value):
    if type(value) is not str or not value or len(value) > 128:
        raise ValueError('bounded opaque row/window identity required')
    return value


@dataclass(frozen=True)
class Window:
    id: str
    start_us: int
    end_us: int
    scope: str = SCOPE


@dataclass(frozen=True)
class Prediction:
    window: Window
    status: str
    matched_training_id: str | None = None
    direction: str | None = None
    prior_anchor_us: int | None = None


@dataclass(frozen=True)
class SealedPredictions:
    training: tuple[Window, ...]
    queries: tuple[Prediction, ...]
    cutoff_us: int
    excluded_split_boundary_windows: int
    _seal: object = field(repr=False)


def checked_window(window):
    if type(window) is not Window or window.scope != SCOPE:
        raise ValueError('fixed source time/frame scope required')
    identifier(window.id)
    if exact_us(window.start_us) >= exact_us(window.end_us):
        raise ValueError('complete positive-span window required')
    return window


def seal_predictions(training, queries, cutoff_us, excluded_split_boundary_windows=0):
    """Call only after all candidate generation. A later replay is a separate batch.

    Training is the actual retained frozen index, not extra unlabeled windows.
    Every complete held-out query must be included, including abstentions.
    No feature-selected subset or held-out enrollment is permitted by this API.
    """
    cutoff_us = exact_us(cutoff_us)
    if type(excluded_split_boundary_windows) is not int or excluded_split_boundary_windows < 0:
        raise ValueError('explicit boundary denominator required')
    if not isinstance(training, (list, tuple)) or not isinstance(queries, (list, tuple)) or len(training) > 1024 or len(queries) > 4096:
        raise ValueError('prediction metadata cap exceeded')
    old = tuple(checked_window(w) for w in training)
    by_id = {w.id: w for w in old}
    if len(by_id) != len(old) or any(w.end_us > cutoff_us for w in old):
        raise ValueError('duplicate or held-out training window')
    if any(b.end_us <= a.end_us for a, b in zip(old, old[1:])):
        raise ValueError('training order must be source order')
    copied = []
    seen = set(by_id)
    last_end = None
    for p in queries:
        if type(p) is not Prediction:
            raise ValueError('prediction metadata only; no feature/score object')
        w = checked_window(p.window)
        if w.id in seen or w.start_us <= cutoff_us or last_end is not None and w.end_us <= last_end:
            raise ValueError('query duplicate/order/split violation')
        seen.add(w.id); last_end = w.end_us
        if p.status not in ('candidate', 'no_match', 'ambiguous', 'low_information', 'invalid'):
            raise ValueError('every complete query needs an explicit status')
        if p.status == 'candidate':
            match = by_id.get(p.matched_training_id)
            if match is None or match.end_us > w.start_us - MIN_TRAIN_SEPARATION_US:
                raise ValueError('candidate not in causal frozen training index')
            exact_us(p.prior_anchor_us)
            if p.direction not in ('forward', 'reverse') or p.prior_anchor_us != (match.start_us if p.direction == 'reverse' else match.end_us):
                raise ValueError('candidate direction/actual source anchor mismatch')
        elif any(v is not None for v in (p.matched_training_id, p.direction, p.prior_anchor_us)):
            raise ValueError('abstention cannot carry a hidden match')
        copied.append(p)
    return SealedPredictions(old, tuple(copied), cutoff_us, excluded_split_boundary_windows, _SEAL)


def require_seal(batch):
    if type(batch) is not SealedPredictions or batch._seal is not _SEAL:
        raise ValueError('seal all predictions before label construction/access')


@dataclass(frozen=True)
class Pose:
    row_id: str
    time_us: int
    position: tuple[float, float, float] | None


@dataclass(frozen=True)
class Envelope:
    status: str
    reason: str
    lower: tuple[float, float, float] | None = None
    upper: tuple[float, float, float] | None = None
    first_row_id: str | None = None
    last_row_id: str | None = None
    first_row_us: int | None = None
    last_row_us: int | None = None
    rows: int = 0


class Trajectory:
    def __init__(self, batch, poses, source_identity='authored-control'):
        require_seal(batch)
        if not isinstance(poses, (tuple, list)) or not 1 <= len(poses) <= MAX_REFERENCE_ROWS:
            raise ValueError('bounded nonempty trajectory required')
        seen = set(); copied = []; previous = None
        for p in poses:
            if type(p) is not Pose or p.row_id in seen or previous is not None and p.time_us <= previous:
                raise ValueError('reference duplicate/order/schema violation; no sorting')
            identifier(p.row_id); exact_us(p.time_us)
            if p.position is not None and (type(p.position) is not tuple or len(p.position) != 3 or any(type(n) not in (int, float) or not math.isfinite(n) for n in p.position)):
                raise ValueError('finite NED body position or explicit missing value required')
            copied.append(p); seen.add(p.row_id); previous = p.time_us
        self._poses = tuple(copied)
        self._times = tuple(p.time_us for p in copied)
        self._batch = batch
        self.source_identity = identifier(source_identity)

    def envelope(self, window):
        checked_window(window)
        first = bisect_right(self._times, window.start_us)-1
        last = bisect_left(self._times, window.end_us)
        if first < 0 or last >= len(self._poses):
            return Envelope('unknown', 'missing-boundary-bracket-no-extrapolation')
        selected = self._poses[first:last+1]
        if any(b.time_us-a.time_us > MAX_REFERENCE_GAP_US for a, b in zip(selected, selected[1:])):
            return Envelope('unknown', 'reference-gap-exceeds-fixed-100ms-policy')
        if any(p.position is None for p in selected):
            return Envelope('unknown', 'missing-position-in-full-window-support')
        # Includes both outside boundary brackets. All segments of the declared
        # piecewise-linear provided-reference curve are inside this conservative box.
        lower = tuple(min(p.position[i] for p in selected) for i in range(3))
        upper = tuple(max(p.position[i] for p in selected) for i in range(3))
        return Envelope('provided-reference-envelope', 'piecewise-linear-body-reference-not-physical-truth', lower, upper,
                        selected[0].row_id, selected[-1].row_id, selected[0].time_us, selected[-1].time_us, len(selected))

    def node_correspondence(self, time_us, covariance_upper=None):
        """Official nearest-at-node approximation, with explicit brackets/quality.

        Covariance is retained as reported quality, never expanded into a
        guaranteed confidence region or silently treated as physical error.
        """
        exact_us(time_us)
        i = bisect_left(self._times, time_us)
        if i < len(self._poses) and self._times[i] == time_us:
            lo = hi = self._poses[i]
        elif i == 0 or i == len(self._poses):
            return {'status': 'unknown', 'reason': 'node-outside-provided-time-range'}
        else:
            lo, hi = self._poses[i-1:i+1]
        if hi.time_us-lo.time_us > MAX_REFERENCE_GAP_US or lo.position is None or hi.position is None:
            return {'status': 'unknown', 'reason': 'node-bracket-gap-or-missing-position'}
        nearest = min((lo, hi), key=lambda p: (abs(p.time_us-time_us), p.time_us))
        quality = {'available': False, 'guaranteed_error_bound': False}
        if covariance_upper is not None:
            if type(covariance_upper) is not tuple or len(covariance_upper) != 21 or any(type(n) not in (int, float) or not math.isfinite(n) for n in covariance_upper):
                raise ValueError('finite reported upper-triangular covariance required')
            diagonal = tuple(covariance_upper[i] for i in (0,6,11,15,18,20))
            quality = {'available': True, 'diagonal_nonnegative': all(n >= 0 for n in diagonal),
                       'positive_semidefinite_verified': False, 'guaranteed_error_bound': False}
        return {'status': 'exact-provided-row' if lo is hi else 'approximate-official-nearest',
                'lower_row_id': lo.row_id, 'upper_row_id': hi.row_id, 'selected_row_id': nearest.row_id,
                'lower_time_us': lo.time_us, 'upper_time_us': hi.time_us, 'node_time_us': time_us,
                'selected_minus_node_us': nearest.time_us-time_us, 'covariance_quality': quality,
                'clock_offset_estimated': False, 'physical_error_bound_m': None}


def read_cached_trajectory(batch, path, expected_sha256):
    """Fixed seven-column public pose CSV. Rejects a magnetic ten-column CSV.

    Call after all predictions are sealed. Raw poses remain local to the caller;
    this function does not serialize, upload, or expose an auto-correction API.
    """
    require_seal(batch)
    path = Path(path)
    if type(expected_sha256) is not str or len(expected_sha256) != 64 or any(c not in '0123456789abcdef' for c in expected_sha256):
        raise ValueError('preselected measured source hash required')
    if path.stat().st_size > MAX_CSV_BYTES:
        raise ValueError('CSV byte cap exceeded')
    digest = hashlib.sha256(); poses = []
    with path.open('rb') as stream:
        for index, line in enumerate(stream):
            if len(line) > 2048 or index >= MAX_REFERENCE_ROWS:
                raise ValueError('CSV line/row cap exceeded')
            digest.update(line); fields = line.decode('ascii').strip().split(',')
            if len(fields) != 7:
                raise ValueError('expected provided trajectory seven-column schema')
            try:
                t = Decimal(fields[0])
                if not t.is_finite() or t != t.to_integral_value(): raise ValueError('noninteger reference timestamp')
                position = tuple(float(v) for v in fields[1:4])
            except (InvalidOperation, ValueError):
                raise ValueError('invalid reference scalar; raw row withheld') from None
            if not all(math.isfinite(v) for v in position): position = None
            poses.append(Pose(str(index), exact_us(int(t)), position))
    if digest.hexdigest() != expected_sha256:
        raise ValueError('cached trajectory identity differs')
    return Trajectory(batch, poses, expected_sha256)


def box_separation(a, b):
    if a.status != 'provided-reference-envelope' or b.status != 'provided-reference-envelope': return None
    deltas = [max(0, a.lower[i]-b.upper[i], b.lower[i]-a.upper[i]) for i in range(3)]
    distance = math.hypot(*deltas)
    return distance if math.isfinite(distance) else None


def label_all_queries(batch, trajectory):
    require_seal(batch)
    if type(trajectory) is not Trajectory or trajectory._batch is not batch:
        raise ValueError('trajectory must belong to this exact sealed prediction batch')
    training = {w.id: trajectory.envelope(w) for w in batch.training}
    counts = Counter({k: 0 for k in ('all_queries', 'candidate_queries', 'nominal_reference_negative_queries',
        'false_candidate_on_nominal_negative', 'negative_abstentions', 'unknown_reference_coverage',
        'no_eligible_training_opportunity', 'not_established_as_negative')})
    statuses = Counter()
    for p in batch.queries:
        counts['all_queries'] += 1; statuses[p.status] += 1
        counts['candidate_queries'] += int(p.status == 'candidate')
        eligible = [w for w in batch.training if w.end_us <= p.window.start_us-MIN_TRAIN_SEPARATION_US]
        if not eligible: counts['no_eligible_training_opportunity'] += 1; continue
        current = trajectory.envelope(p.window)
        distances = [box_separation(current, training[w.id]) for w in eligible]
        if any(d is None for d in distances): counts['unknown_reference_coverage'] += 1; continue
        if min(distances) >= NEGATIVE_DISTANCE_M:
            counts['nominal_reference_negative_queries'] += 1
            counts['false_candidate_on_nominal_negative'] += int(p.status == 'candidate')
            counts['negative_abstentions'] += int(p.status != 'candidate')
        else: counts['not_established_as_negative'] += 1
    n = counts['nominal_reference_negative_queries']
    return {'counts': dict(counts), 'query_statuses': dict(statuses), 'excluded_split_boundary_windows': batch.excluded_split_boundary_windows,
        'conditional_false_candidate_fraction_provided_reference_negatives': counts['false_candidate_on_nominal_negative']/n if n else None,
        'reference': 'official-lidar-RTK-odometry-provided-NED-body-trajectory',
        'label_curve': 'declared-piecewise-linear-provided-reference-with-boundary-brackets',
        'negative_rule_m': NEGATIVE_DISTANCE_M, 'maximum_reference_gap_us': MAX_REFERENCE_GAP_US,
        'source_covariance_or_time_error_used_as_guaranteed_bound': False,
        'magnetic_values_or_scores_accepted_by_label_adapter': False,
        'independent_instrument_noise_claimed': False, 'physical_negative_truth_qualified': False,
        'population_false_positive_rate': None, 'automatic_fix_authorized': False,
        'limits': ['Cross-modal reference-defined benchmark, not independent absolute physical truth',
                   'Published trajectory uses odometry interpolation and shares inertial hardware',
                   'Bounding boxes conservatively enclose the provided curve, not all possible physical motion',
                   'Reference, clock and sensing-origin error bounds are unreported',
                   'Query windows and episodes remain correlated, not independent population trials']}
