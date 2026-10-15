"""Causal, bounded magnetic sequence candidates; deliberately no pose API."""

from collections import deque
from dataclasses import dataclass
import math
from typing import Optional


@dataclass(frozen=True)
class Provenance:
    device_id: str
    sensor_id: str
    calibration_id: str
    frame_id: str
    clock_id: str
    calibrated: bool = True
    unit: str = "uT"


@dataclass(frozen=True)
class MagneticSample:
    t_s: float
    sample_id: str
    provenance: Provenance
    magnitude_ut: Optional[float] = None
    vector_ut: Optional[tuple[float, float, float]] = None
    raw_timestamp: Optional[float | str] = None


@dataclass(frozen=True)
class Config:
    cadence_s: float = 0.5
    window_samples: int = 16
    stride_samples: int = 4
    max_gap_s: float = 1.5
    min_separation_s: float = 30.0
    max_rmse_ut: float = 1.5
    min_std_ut: float = 1.0
    min_span_ut: float = 3.0
    max_index_windows: int = 1024

    def __post_init__(self):
        for name in ("cadence_s", "max_gap_s", "min_separation_s", "max_rmse_ut",
                     "min_std_ut", "min_span_ut"):
            value = getattr(self, name)
            if not isinstance(value, (float, int)) or not math.isfinite(value) or value <= 0:
                raise ValueError(f"{name} must be finite and positive")
        for name in ("window_samples", "stride_samples", "max_index_windows"):
            value = getattr(self, name)
            if type(value) is not int or value < 1:
                raise ValueError(f"{name} must be a positive integer")
        if self.window_samples < 3 or self.stride_samples > self.window_samples:
            raise ValueError("need at least three samples and stride <= window")
        if self.max_gap_s < self.cadence_s:
            raise ValueError("max_gap_s must cover cadence_s")


@dataclass(frozen=True)
class Window:
    window_id: str
    provenance: Provenance
    samples: tuple[MagneticSample, ...]
    magnitudes_ut: tuple[float, ...]

    @property
    def start_s(self):
        return self.samples[0].t_s

    @property
    def end_s(self):
        return self.samples[-1].t_s


@dataclass(frozen=True)
class Candidate:
    old: Window
    current: Window
    rmse_ut: float
    score: float
    reason: str = "one prior visit group matches; provisional, not a position fix"


@dataclass(frozen=True)
class Detection:
    status: str
    reason: str
    current: Optional[Window] = None
    candidates: tuple[Candidate, ...] = ()
    matching_visit_groups: int = 0

    @property
    def current_window(self):
        """An emitted decision window; None for skipped/warming/invalid input."""
        return self.current


class MagneticRevisitDetector:
    """One normalized monotonic timeline; unknown/gapped input breaks a window.

    A signature is retained only after it was observed. Matching never enrolls
    the current window until *after* the query. Retention is FIFO and bounded;
    running out of history produces missed candidates, never invented fixes.
    """

    def __init__(self, config: Config = Config()):
        self.config = config
        self._samples = deque(maxlen=config.window_samples)
        self._values = deque(maxlen=config.window_samples)
        self._history = deque(maxlen=config.max_index_windows)
        self._last_input_s = None
        self._last_kept_s = None
        self._provenance = None
        self._since_window = 0
        self._window_counter = 0

    @property
    def retained_window_count(self):
        return len(self._history)

    def _break_window(self):
        self._samples.clear()
        self._values.clear()
        self._last_kept_s = None
        self._since_window = 0

    def _invalid(self, reason):
        self._break_window()
        return Detection("invalid", reason)

    def ingest(self, sample: MagneticSample) -> Detection:
        if not isinstance(sample, MagneticSample):
            return self._invalid("expected MagneticSample")
        t = sample.t_s
        if type(t) not in (int, float) or not math.isfinite(t):
            return self._invalid("normalized time must be finite seconds")
        if self._last_input_s is not None and t <= self._last_input_s:
            return self._invalid("duplicate or out-of-order normalized time")
        gap = self._last_input_s is not None and t - self._last_input_s > self.config.max_gap_s
        self._last_input_s = t
        p = sample.provenance
        if not isinstance(p, Provenance) or any(
            not isinstance(value, str) or not value.strip()
            for value in (p.device_id, p.sensor_id, p.calibration_id, p.frame_id, p.clock_id)
        ) or p.unit != "uT" or p.calibrated is not True:
            return self._invalid("explicit calibrated uT device/sensor/calibration/frame/clock provenance required")
        if not isinstance(sample.sample_id, str) or not sample.sample_id:
            return self._invalid("sample_id required")
        if sample.raw_timestamp is not None and (
            type(sample.raw_timestamp) not in (str, int, float)
            or isinstance(sample.raw_timestamp, (int, float)) and not math.isfinite(sample.raw_timestamp)
        ):
            return self._invalid("raw_timestamp must be a finite scalar or string")
        if (sample.magnitude_ut is None) == (sample.vector_ut is None):
            return self._invalid("supply exactly one magnitude or vector")
        if sample.vector_ut is not None:
            vector = sample.vector_ut
            if not isinstance(vector, (tuple, list)) or len(vector) != 3 or any(
                type(v) not in (int, float) or not math.isfinite(v) for v in vector
            ):
                return self._invalid("vector must contain three finite uT values")
            # Freeze caller-owned lists so later mutation cannot rewrite history.
            sample = MagneticSample(t, sample.sample_id, p, vector_ut=tuple(vector),
                                    raw_timestamp=sample.raw_timestamp)
            magnitude = math.hypot(*vector)
        else:
            magnitude = sample.magnitude_ut
            if type(magnitude) not in (int, float) or not math.isfinite(magnitude) or magnitude < 0:
                return self._invalid("magnitude must be finite and nonnegative uT")
        if not math.isfinite(magnitude):
            return self._invalid("vector magnitude overflow")
        if gap or p != self._provenance:
            self._break_window()
        self._provenance = p
        if self._last_kept_s is not None and t - self._last_kept_s < self.config.cadence_s:
            return Detection("rate_limited", "sample retained only in caller raw log; causal downsampling")
        # A high input rate must not hide a hole in the retained sequence.
        if self._last_kept_s is not None and t - self._last_kept_s > self.config.max_gap_s:
            self._break_window()
        self._last_kept_s = t
        self._samples.append(sample)
        self._values.append(magnitude)
        self._since_window += 1
        if len(self._samples) < self.config.window_samples:
            return Detection("warming_up", "need a complete uninterrupted window")
        if self._since_window < self.config.stride_samples:
            return Detection("warming_up", "waiting for window stride")
        self._since_window = 0
        current = Window(f"w{self._window_counter}", p, tuple(self._samples), tuple(self._values))
        self._window_counter += 1
        values = current.magnitudes_ut
        mean = math.fsum(v / len(values) for v in values)
        std = math.hypot(*(v - mean for v in values)) / math.sqrt(len(values))
        if not math.isfinite(std):
            return Detection("invalid", "window variation overflow", current)
        if std < self.config.min_std_ut or max(values) - min(values) < self.config.min_span_ut:
            return Detection("low_information", "constant/weak magnetic variation; abstain", current)
        matches = []
        for old in self._history:
            if old.provenance != p or old.end_s > current.start_s - self.config.min_separation_s:
                continue
            rmse = math.hypot(*(a-b for a, b in zip(old.magnitudes_ut, values))) / math.sqrt(len(values))
            if rmse <= self.config.max_rmse_ut:
                matches.append((old, rmse))
        # Query before enrolling. Windows from one overlapping temporal episode
        # are a single visit; separated matching episodes are unresolved aliases.
        groups = []
        for old, rmse in matches:
            if not groups or old.start_s > groups[-1][-1][0].end_s:
                groups.append([])
            groups[-1].append((old, rmse))
        self._history.append(current)
        if len(groups) > 1:
            return Detection("ambiguous", "multiple prior visits match; no unique revisit candidate",
                             current, matching_visit_groups=len(groups))
        if not groups:
            return Detection("no_match", "no eligible informative prior match", current)
        old, rmse = min(groups[0], key=lambda item: (item[1], item[0].start_s))
        candidate = Candidate(old, current, rmse, 1 / (1 + rmse / self.config.max_rmse_ut))
        return Detection("candidate", candidate.reason, current, (candidate,), 1)
