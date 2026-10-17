# SPDX-License-Identifier: MIT
"""Post-generation supplied-reference distances, deliberately separate from FPR.

No magnetic values, matcher thresholds, calibration or pose interpolation enter
this module. A caller must close and hash the complete feature-only inventory
before loading reference rows. The hash establishes byte identity, not truth.
"""
from bisect import bisect_left
from collections import Counter
from dataclasses import dataclass
import hashlib
import json
import math


PROTOCOL = 'walkthu-supplied-reference-distances-v1'
MAX_JOIN_NS = 100_000_000  # Declared before sensor/reference acquisition, not fitted.
MAX_WINDOWS = 2048
MAX_REFERENCE_ROWS = 100_000
MAX_PAIR_COMPARISONS = 10_000_000


def _integer(value):
    return type(value) is int and value >= 0


def _text(value):
    return isinstance(value, str) and bool(value.strip())


@dataclass(frozen=True)
class Window:
    id: str
    episode: str
    clock: str
    sample_ns: tuple

    def __post_init__(self):
        if not all(_text(x) for x in (self.id, self.episode, self.clock)):
            raise ValueError('explicit window identity, episode and clock required')
        if (type(self.sample_ns) is not tuple or len(self.sample_ns) != 16
                or not all(_integer(t) for t in self.sample_ns)
                or any(a >= b for a, b in zip(self.sample_ns, self.sample_ns[1:]))):
            raise ValueError('exact sixteen strictly increasing integer source ns required')


@dataclass(frozen=True)
class Query:
    window: Window
    status: str
    old_id: object = None


@dataclass(frozen=True)
class ReferenceRow:
    episode: str
    clock: str
    frame: str
    source_ns: int
    xyz_m: tuple
    tracking_valid: bool

    def __post_init__(self):
        if not all(_text(x) for x in (self.episode, self.clock, self.frame)):
            raise ValueError('reference identity required')
        if not _integer(self.source_ns) or type(self.tracking_valid) is not bool:
            raise ValueError('exact source time and explicit tracking validity required')
        if (type(self.xyz_m) is not tuple or len(self.xyz_m) != 3
                or any(type(x) not in (int, float) or not math.isfinite(x) for x in self.xyz_m)):
            raise ValueError('three finite supplied-reference coordinates required')


def close_inventory(training, queries):
    """Serialize ONLY feature-generation identities/statuses; labels cannot enter.

    Caller durably writes returned bytes before opening any reference member.
    Complete means the declared pilot universe, not all recordings on Zenodo.
    """
    if not 0 < len(training) <= MAX_WINDOWS or len(queries) > MAX_WINDOWS:
        raise ValueError('bounded declared training/query universe required')
    windows = list(training) + [q.window for q in queries]
    if any(not isinstance(w, Window) for w in windows):
        raise ValueError('typed windows required')
    if len({w.id for w in windows}) != len(windows):
        raise ValueError('duplicate training/query identities')
    old = {w.id: w for w in training}
    allowed = {'candidate', 'no_match', 'low_information', 'ambiguous', 'unknown'}
    for q in queries:
        if q.status not in allowed or (q.status == 'candidate') != (q.old_id is not None):
            raise ValueError('preserve every status and candidate association')
        if q.old_id is not None:
            if q.old_id not in old or old[q.old_id].sample_ns[-1] > q.window.sample_ns[0] - 30_000_000_000:
                raise ValueError('candidate must be a frozen old source window, >=30s apart')
            if old[q.old_id].clock != q.window.clock:
                raise ValueError('do not compare unestablished source clock domains')
    def encoded(w):
        return {'id': w.id, 'episode': w.episode, 'clock': w.clock, 'sample_ns': w.sample_ns}
    payload = {'protocol': PROTOCOL, 'training': [encoded(w) for w in training],
               'queries': [{'window': encoded(q.window), 'status': q.status, 'old_id': q.old_id}
                           for q in queries]}
    return json.dumps(payload, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


class ReferenceIndex:
    def __init__(self, rows):
        self.rows = {}
        for number, row in enumerate(rows):
            if number >= MAX_REFERENCE_ROWS or not isinstance(row, ReferenceRow):
                raise ValueError('bounded typed reference rows required')
            key = (row.episode, row.clock, row.frame)
            group = self.rows.setdefault(key, [])
            if group and group[-1].source_ns >= row.source_ns:
                raise ValueError('duplicate/backward reference clock; no sorting or unwrap inference')
            group.append(row)
        self.times = {key: [r.source_ns for r in rows] for key, rows in self.rows.items()}

    def observed_cloud(self, window):
        keys = [k for k in self.rows if k[:2] == (window.episode, window.clock)]
        if len(keys) != 1:
            return None, 'unknown_reference_frame_or_clock'
        key = keys[0]
        rows, times = self.rows[key], self.times[key]
        selected = set()
        for t in window.sample_ns:
            i = bisect_left(times, t)
            # Exact matches still require explicit valid tracking. Otherwise take
            # BOTH actual source brackets; do not invent an interpolated point.
            ids = [i] if i < len(times) and times[i] == t else [i - 1, i]
            if any(j < 0 or j >= len(rows) or abs(times[j] - t) > MAX_JOIN_NS for j in ids):
                return None, 'unknown_reference_sample_coverage'
            selected.update(ids)
        # Observe every actual source row across the entire window, including
        # tracking failures and gaps BETWEEN magnetic samples (not endpoint-only).
        lo, hi = min(selected), max(selected)
        span = rows[lo:hi + 1]
        if any(not r.tracking_valid for r in span):
            return None, 'unknown_tracking_validity'
        if any(b.source_ns - a.source_ns > MAX_JOIN_NS for a, b in zip(span, span[1:])):
            return None, 'unknown_reference_gap'
        return (key[2], tuple(r.xyz_m for r in span)), None


def evaluate(inventory_bytes, expected_sha256, reference_rows):
    """Run after a durably frozen feature-only generation. No binary correctness label.

    Emits private per-candidate separation ranges, plus safe scalar counts. Min/max
    compare all supplied source points in both complete windows. They are neither
    physical lower bounds nor aligned path errors. No 8m class is manufactured in
    a small arena; all abstentions/unknowns stay in the query denominator.
    """
    if not isinstance(inventory_bytes, bytes) or len(inventory_bytes) > 8 * 1024 * 1024:
        raise ValueError('bounded immutable feature-only inventory required')
    if hashlib.sha256(inventory_bytes).hexdigest() != expected_sha256:
        raise ValueError('closed inventory byte identity mismatch')
    obj = json.loads(inventory_bytes)
    if obj.get('protocol') != PROTOCOL:
        raise ValueError('unknown closed-inventory protocol')
    def window(d):
        if set(d) != {'id', 'episode', 'clock', 'sample_ns'}:
            raise ValueError('reference/extra field in feature-only inventory')
        return Window(d['id'], d['episode'], d['clock'], tuple(d['sample_ns']))
    training = [window(w) for w in obj['training']]
    queries = [Query(window(q['window']), q['status'], q['old_id']) for q in obj['queries']]
    if close_inventory(training, queries) != inventory_bytes:
        raise ValueError('noncanonical or incomplete inventory')
    index = ReferenceIndex(reference_rows)
    old = {w.id: w for w in training}
    counts = Counter({'all_queries': len(queries), 'all_training_windows': len(training)})
    old_reference = {}
    for w in training:
        old_reference[w.id] = index.observed_cloud(w)
        failure = old_reference[w.id][1]
        counts['training:' + failure if failure else 'training_windows_with_supplied_reference_coverage'] += 1
    private_distances = []
    comparisons = 0
    for q in queries:
        counts['status:' + q.status] += 1
        current, reason = index.observed_cloud(q.window)
        if reason:
            counts['query:' + reason] += 1
        else:
            counts['queries_with_supplied_reference_coverage'] += 1
        if q.status != 'candidate':
            continue
        previous, old_reason = old_reference[q.old_id]
        failure = reason or old_reason
        if failure:
            counts['candidate:' + failure] += 1
            continue
        if current[0] != previous[0]:
            counts['candidate:unknown_shared_coordinate_frame'] += 1
            continue
        needed = len(current[1]) * len(previous[1])
        if comparisons + needed > MAX_PAIR_COMPARISONS:
            counts['candidate:unknown_evaluation_budget'] += 1
            continue
        comparisons += needed
        low, high = math.inf, -math.inf
        for a in current[1]:
            for b in previous[1]:
                d = math.dist(a, b)
                low, high = min(low, d), max(high, d)
        counts['candidates_with_supplied_reference_distances'] += 1
        private_distances.append({'query': q.window.id, 'old': q.old_id,
                                  'minimum_observed_point_distance_m': low,
                                  'maximum_observed_point_distance_m': high})
    return {'protocol': PROTOCOL, 'inventory_sha256': expected_sha256, 'counts': dict(counts),
            'private_candidate_distances': private_distances, 'pair_comparisons': comparisons,
            'population_FPR': None, 'physical_negative_denominator': None,
            'physical_reference_error_bound_m': None, 'clock_error_bound_ns': None,
            'trial_independence_established': False, 'automaticFixAuthorized': False,
            'interpretation': 'supplied-reference source-point separations only; no physical bounds'}
