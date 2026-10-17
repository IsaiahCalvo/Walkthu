"""MIT. Fixed normalized-phase provided-reference comparison; no DTW or fit."""
from bisect import bisect_left, bisect_right
from dataclasses import dataclass
from fractions import Fraction
import math

RADIUS_M = 1.0
MAX_CACHED_KNOTS = 2_000_000
MAX_PHASE_ENDPOINTS = 8_000_000


class Work:
    def __init__(self):
        self.reserved_knots = 0
        self.phase_endpoints = 0

    def reserve(self, n):
        self.reserved_knots += n
        if self.reserved_knots > MAX_CACHED_KNOTS:
            raise ValueError('whole-audit-incomplete-curve-knot-work-bound')

    def tick(self):
        self.phase_endpoints += 1
        if self.phase_endpoints > MAX_PHASE_ENDPOINTS:
            raise ValueError('whole-audit-incomplete-phase-endpoint-work-bound')


@dataclass(frozen=True)
class Curve:
    # Rational phases are fixed by source timestamps and window endpoints.
    # Positions use only the source's declared piecewise-linear interpolation.
    knots: tuple


def interpolate(a, b, fraction):
    out = tuple(x+(y-x)*float(fraction) for x, y in zip(a, b))
    return out if all(math.isfinite(v) for v in out) else None


class Curves:
    def __init__(self, trajectory, labels, batch, work):
        labels.require_seal(batch)
        if type(trajectory) is not labels.Trajectory or trajectory._batch is not batch:
            raise ValueError('curve-owner-exact-sealed-reference-batch')
        self.trajectory = trajectory
        self.labels = labels
        self.batch = batch
        self.work = work
        self.cache = {}
        self.reversed = {}

    def get(self, window):
        self.labels.checked_window(window)
        if window.id in self.cache:
            return self.cache[window.id]
        # Reuse the exact existing100ms/full-window/missing-position policy.
        if self.trajectory.envelope(window).status != 'provided-reference-envelope':
            self.cache[window.id] = None
            return None
        times, poses = self.trajectory._times, self.trajectory._poses
        start, end = window.start_us, window.end_us
        left = bisect_right(times, start); right = bisect_left(times, end)
        self.work.reserve(right-left+2)
        def at(t):
            i = bisect_left(times, t)
            if i < len(times) and times[i] == t:
                return poses[i].position
            if not 0 < i < len(times):
                return None
            lo, hi = poses[i-1], poses[i]
            if hi.time_us-lo.time_us > self.labels.MAX_REFERENCE_GAP_US:
                return None
            return interpolate(lo.position, hi.position,
                               Fraction(t-lo.time_us, hi.time_us-lo.time_us))
        first, last = at(start), at(end)
        if first is None or last is None:
            self.cache[window.id] = None
            return None
        knots = [(Fraction(0), first)]
        knots += [(Fraction(p.time_us-start, end-start), p.position) for p in poses[left:right]]
        knots.append((Fraction(1), last))
        curve = Curve(tuple(knots)); self.cache[window.id] = curve
        return curve

    def reverse(self, window):
        if window.id not in self.reversed:
            curve = self.get(window)
            if curve is None:
                self.reversed[window.id] = None
            else:
                self.work.reserve(len(curve.knots))
                self.reversed[window.id] = Curve(tuple((1-phase, point)
                    for phase, point in reversed(curve.knots)))
        return self.reversed[window.id]


def paired_within(a, b, work):
    """Check max distance over the UNION of both exact phase-knot calendars.

    Between consecutive union knots both curves, and thus their difference,
    are affine. The Euclidean norm is convex, so its maximum is at an endpoint.
    This establishes the entire piecewise-linear interval criterion without
    fitting time or sampling a more convenient phase grid.
    """
    if a is None or b is None:
        return None
    ia = ib = 0
    ka, kb = a.knots, b.knots
    if not ka or not kb or ka[0][0] != 0 or kb[0][0] != 0 or ka[-1][0] != 1 or kb[-1][0] != 1:
        raise ValueError('full-fixed-phase-domain')
    next_a = next_b = 0
    while next_a < len(ka) or next_b < len(kb):
        if next_b == len(kb) or next_a < len(ka) and ka[next_a][0] <= kb[next_b][0]:
            phase = ka[next_a][0]
        else:
            phase = kb[next_b][0]
        while next_a < len(ka) and ka[next_a][0] == phase: next_a += 1
        while next_b < len(kb) and kb[next_b][0] == phase: next_b += 1
        while ia+1 < len(ka) and ka[ia+1][0] <= phase: ia += 1
        while ib+1 < len(kb) and kb[ib+1][0] <= phase: ib += 1
        def position(knots, i):
            if knots[i][0] == phase:
                return knots[i][1]
            if i+1 >= len(knots) or not knots[i][0] < phase < knots[i+1][0]:
                raise ValueError('fixed-phase-order')
            return interpolate(knots[i][1], knots[i+1][1],
                (phase-knots[i][0])/(knots[i+1][0]-knots[i][0]))
        x, y = position(ka, ia), position(kb, ib)
        work.tick()
        if x is None or y is None:
            return None
        distance = math.hypot(*(u-v for u, v in zip(x, y)))
        if not math.isfinite(distance):
            return None
        if distance > RADIUS_M:
            return False  # One counterexample suffices; no unknown remainder is called positive.
    return True


def ordered_pair(current, old, compact, minimum_box_distance, curves):
    if compact == 'unknown-reference-coverage':
        return 'unknown-reference-coverage', ()
    if minimum_box_distance > RADIUS_M:
        # Any fixed-phase pair is also a pair in these two conservative boxes.
        return ('provided-reference-negative' if compact == 'provided-reference-negative'
                else 'indeterminate-provided-reference'), ()
    if compact == 'provided-reference-positive':
        # The stronger cross-product bound proves BOTH fixed directions.
        return 'provided-reference-positive', ('forward', 'reverse')
    q = curves.get(current); a = curves.get(old)
    forward = paired_within(q, a, curves.work)
    reverse = paired_within(q, curves.reverse(old), curves.work)
    directions = tuple(name for name, result in [('forward', forward), ('reverse', reverse)] if result is True)
    if directions:
        return 'provided-reference-positive', directions
    if forward is None or reverse is None:
        return 'unknown-reference-coverage', ()
    # Failure of a particular phase correspondence is not the original8m negative definition.
    return 'indeterminate-provided-reference', ()
