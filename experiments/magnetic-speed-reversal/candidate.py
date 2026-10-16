"""Past-only bounded DTW magnetic candidates. No position correction interface."""
from collections import deque
from dataclasses import dataclass, replace
import math
from pathlib import Path
import sys

BASE = Path(__file__).resolve().parents[1] / 'magnetic-revisit'
sys.path.insert(0, str(BASE))
from detector import Config, MagneticRevisitDetector, Window


@dataclass(frozen=True)
class Match:
    old: Window
    current: Window
    distance_ut: float
    direction: str
    path_length: int

    @property
    def prior_anchor(self):
        return self.old.samples[0 if self.direction == 'reverse' else -1]


@dataclass(frozen=True)
class Decision:
    status: str
    reason: str
    current: Window | None = None
    candidates: tuple[Match, ...] = ()
    matching_visit_groups: int = 0


def dtw(a, b, threshold=1.5, band=4):
    """Minimum squared-sum endpoint path; bounded row memory and safe pruning.

    The returned RMS normalizes the selected minimum-SUM path, not a claimed
    minimum-RMS path. An infinite distance means safely pruned/no viable path.
    """
    if len(a) != 16 or len(b) != 16:
        raise ValueError('frozen method requires 16-sample windows')
    if band != 4 or threshold != 1.5:
        raise ValueError('frozen band/threshold cannot be silently retuned')
    inf = (math.inf, 0)
    previous = [inf] * 17
    previous[0] = (0.0, 0)
    cells = 0
    for i in range(1, 17):
        current = [inf] * 17
        for j in range(max(1, i-band), min(16, i+band)+1):
            predecessor = min(previous[j-1], previous[j], current[j-1])
            difference = a[i-1]-b[j-1]
            # Multiplication saturates to inf for extreme finite floats; exponent
            # raises OverflowError and would bypass explicit no-match handling.
            current[j] = (predecessor[0] + difference*difference, predecessor[1]+1)
            cells += 1
        if min(item[0] for item in current) > threshold**2 * 31:
            return math.inf, 0, cells
        previous = current
    cost, length = previous[16]
    return math.sqrt(cost/length), length, cells


class SpeedReversalCandidate:
    def __init__(self, config=Config()):
        if config != Config():
            raise ValueError('public candidate uses the frozen baseline config')
        self.config = config
        # Reuse validation/segmentation without running an additional large
        # baseline index. Only emitted validated informative windows are used.
        self._builder = MagneticRevisitDetector(replace(config, max_index_windows=1))
        self._history = deque(maxlen=config.max_index_windows)
        self.comparisons = 0
        self.visited_cells = 0

    @property
    def retained_window_count(self):
        return len(self._history)

    def ingest(self, sample):
        emitted = self._builder.ingest(sample)
        current = emitted.current_window
        if current is None or emitted.status in ('invalid', 'low_information'):
            return Decision(emitted.status, emitted.reason, current)
        matches = []
        for old in self._history:
            if (old.provenance != current.provenance or
                    old.end_s > current.start_s - self.config.min_separation_s):
                continue
            choices = []
            for direction, values in (('forward', old.magnitudes_ut),
                                      ('reverse', old.magnitudes_ut[::-1])):
                distance, length, cells = dtw(values, current.magnitudes_ut)
                self.visited_cells += cells
                self.comparisons += 1
                choices.append((distance, direction == 'reverse', direction, length))
            distance, _, direction, length = min(choices)
            if distance <= self.config.max_rmse_ut:
                matches.append(Match(old, current, distance, direction, length))
        groups = []
        for match in matches:
            if not groups or match.old.start_s > groups[-1][-1].old.end_s:
                groups.append([])
            groups[-1].append(match)
        self._history.append(current)
        if len(groups) > 1:
            return Decision('ambiguous', 'multiple past matching episodes; abstain',
                            current, matching_visit_groups=len(groups))
        if not groups:
            return Decision('no_match', 'no eligible informative past match', current)
        match = min(groups[0], key=lambda m: (m.distance_ut, m.old.start_s))
        return Decision('candidate', 'provisional sequence recurrence; not a position fix',
                        current, (match,), 1)
