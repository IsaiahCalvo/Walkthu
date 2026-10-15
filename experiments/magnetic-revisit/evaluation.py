"""Held-out scoring only; this module must never feed labels to the detector."""
from bisect import bisect_left
from dataclasses import dataclass
from math import hypot, isfinite


@dataclass(frozen=True)
class Pair:
    current_end_s: float
    prior_end_s: float
    radio_gate: str = 'unavailable'


def radio_gate(current_ids, prior_ids, minimum_jaccard=0.5):
    """Optional trailing-observation overlap; not a probability or surveyed fix."""
    if not 0 <= minimum_jaccard <= 1:
        raise ValueError('Jaccard threshold must be between zero and one')
    if not current_ids or not prior_ids:
        return 'unavailable'
    a, b = set(current_ids), set(prior_ids)
    return 'pass' if len(a & b) / len(a | b) >= minimum_jaccard else 'reject'


def classify_pair(pair, references, tolerance_s=1.0, near_m=3.0, far_m=8.0):
    """Score a proposed return only near independent labels at both endpoints.

    No interpolation or assumed continuous ground truth. Geometric separation
    between near/far cutoffs is deliberately indeterminate. A nearby label is
    still an approximate observation, not an exact current trajectory point.
    """
    if not (all(isfinite(v) for v in (tolerance_s, near_m, far_m))
            and tolerance_s >= 0 and 0 <= near_m < far_m):
        raise ValueError('Invalid evaluation thresholds')
    if not (isfinite(pair.current_end_s) and isfinite(pair.prior_end_s)):
        raise ValueError('Pair times must be finite')
    if pair.prior_end_s >= pair.current_end_s:
        raise ValueError('Candidate must refer to the past')
    times = [r.t for r in references]
    if not all(isfinite(t) for t in times) or times != sorted(times):
        raise ValueError('Reference labels must be chronological')

    def nearest(t):
        i = bisect_left(times, t)
        options = references[max(0, i-1):min(len(references), i+1)]
        result = min(options, key=lambda r: abs(r.t-t), default=None)
        return result if result is not None and abs(result.t-t) <= tolerance_s else None

    a, b = nearest(pair.current_end_s), nearest(pair.prior_end_s)
    if a is None or b is None:
        return 'unscorable_missing_endpoint_reference'
    if a.floor is None or b.floor is None:
        return 'unscorable_missing_floor_label'
    if a.floor != b.floor:
        return 'conflicting'
    if any(v is None or not isfinite(v) for v in (a.x, a.y, b.x, b.y)):
        return 'unscorable_missing_position_label'
    distance = hypot(a.x-b.x, a.y-b.y)
    if distance <= near_m:
        return 'compatible'
    if distance >= far_m:
        return 'conflicting'
    return 'indeterminate_distance'


def summarize(pairs, references):
    counts = {}
    for pair in pairs:
        label = classify_pair(pair, references)
        counts[label] = counts.get(label, 0) + 1
    scored = counts.get('compatible', 0) + counts.get('conflicting', 0)
    return {'proposed_pairs': len(pairs), 'outcomes': counts,
            'scored_pairs': scored,
            'conflicting_fraction_scored': counts.get('conflicting', 0) / scored if scored else None,
            'warning': 'Sparse endpoint checks only; no recall or continuous-location accuracy score'}
