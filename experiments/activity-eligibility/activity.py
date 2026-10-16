"""Original causal rotation-invariant periodic-motion candidate, not walking truth."""
from collections import deque
import copy
import math

CONFIG = dict(protocol_id="harth-causal-eligibility-pilot-v1", samples_per_block=5,
              window_blocks=40, gap_limit_ms=40, min_deviation_g=0.04,
              stationary_max_deviation_g=0.015, min_periodicity=0.50,
              autocorrelation_lags=list(range(3, 11)), nominal_rate_hz=50)


def finite(value):
    try:
        return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)
    except OverflowError:
        return False


class ActivityEligibility:
    def __init__(self):
        self.pending = []
        self.blocks = deque(maxlen=CONFIG["window_blocks"])
        self.context = None
        self.watermarks = {}
        self.last_timestamp = None
        self.last_index = None
        self.segment = 0
        self.output = self._unknown("startup")

    def _unknown(self, reason, event=None):
        return dict(state="unknown", reason=reason, deviation_g=None, periodicity=None,
                    lag_blocks=None, walking_heading_rad=None, position_m=None,
                    source_provenance=None if event is None else {
                        key: event[key] for key in
                        ("source_clock", "frame_id", "epoch", "sample_index", "timestamp_ms",
                         "acceleration_unit", "gravity_included")},
                    source_segment=self.segment, protocol_id=CONFIG["protocol_id"],
                    evidence_tier="body_mounted_periodic_motion_candidate")

    def _reset(self, reason, event=None):
        self.pending.clear()
        self.blocks.clear()
        self.last_timestamp = None
        self.last_index = None
        self.segment += 1
        self.output = self._unknown(reason, event)

    def estimate(self):
        return copy.deepcopy(self.output)

    def accept(self, event):
        """Return a snapshot every complete block; a failure emits unknown immediately."""
        if not isinstance(event, dict):
            self._reset("invalid_event")
            return self.estimate()
        if (not all(isinstance(event.get(key), str) and event[key].strip()
                    for key in ("source_clock", "frame_id", "epoch")) or
                not finite(event.get("timestamp_ms")) or
                not isinstance(event.get("sample_index"), int) or isinstance(event["sample_index"], bool) or
                event.get("acceleration_unit") != "g" or event.get("gravity_included") is not True):
            self._reset("invalid_source_contract")
            return self.estimate()
        context = tuple(event[key] for key in ("source_clock", "frame_id", "epoch"))
        timestamp, index = event["timestamp_ms"], event["sample_index"]
        watermark = self.watermarks.get(context)
        if watermark is not None and (timestamp <= watermark[0] or index <= watermark[1]):
            self._reset("nonincreasing_source_time", event)
            return self.estimate()
        self.watermarks[context] = (timestamp, index)
        if self.context != context:
            self._reset("new_source_context", event)
            self.context = context
        elif (self.last_timestamp is not None and
              (timestamp - self.last_timestamp > CONFIG["gap_limit_ms"] or index != self.last_index + 1)):
            self._reset("source_gap", event)
        xyz = event.get("acceleration_g")
        if not isinstance(xyz, (tuple, list)) or len(xyz) != 3 or not all(finite(v) for v in xyz):
            self._reset("missing_acceleration", event)
            return self.estimate()
        magnitude = math.hypot(*xyz)
        if not finite(magnitude):
            self._reset("numeric_overflow", event)
            return self.estimate()
        self.last_timestamp, self.last_index = timestamp, index
        self.pending.append(magnitude)
        if len(self.pending) < CONFIG["samples_per_block"]:
            return None
        try:
            block = math.fsum(self.pending) / len(self.pending)
            if not finite(block):
                raise OverflowError
            self.blocks.append(block)
            self.pending.clear()
            if len(self.blocks) < CONFIG["window_blocks"]:
                self.output = self._unknown("insufficient_past_window", event)
                return self.estimate()
            mean = math.fsum(self.blocks) / len(self.blocks)
            centered = [value - mean for value in self.blocks]
            deviation = math.sqrt(math.fsum(value*value for value in centered) / len(centered))
            if not finite(deviation):
                raise OverflowError
            correlations = []
            for lag in CONFIG["autocorrelation_lags"]:
                a, b = centered[lag:], centered[:-lag]
                denominator = math.sqrt(math.fsum(v*v for v in a) * math.fsum(v*v for v in b))
                if not finite(denominator):
                    raise OverflowError
                value = math.fsum(x*y for x, y in zip(a, b)) / denominator if denominator else 0.0
                if not finite(value):
                    raise OverflowError
                correlations.append((max(-1.0, min(1.0, value)), lag))
            periodicity, lag = max(correlations, key=lambda pair: pair[0])
            if not finite(deviation):
                raise OverflowError
        except (OverflowError, ValueError, ZeroDivisionError):
            self._reset("numeric_overflow", event)
            return self.estimate()
        self.output = self._unknown("ambiguous_motion", event)
        self.output.update(deviation_g=deviation, periodicity=periodicity, lag_blocks=lag)
        if deviation <= CONFIG["stationary_max_deviation_g"]:
            self.output.update(state="stationary_candidate", reason="low_magnitude_variation")
        elif deviation >= CONFIG["min_deviation_g"] and periodicity >= CONFIG["min_periodicity"]:
            self.output.update(state="locomotion_candidate", reason="periodic_dynamic_magnitude")
        return self.estimate()
