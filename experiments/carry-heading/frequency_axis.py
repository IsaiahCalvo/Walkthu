"""Predeclared causal periodic-axis candidate; never a walking-heading claim.

See frequency-axis-protocol.md, committed before implementation or real replay.
Input must already be gravity-removed acceleration in a qualified common frame.
"""
from __future__ import annotations

import copy
import math
import statistics
from types import MappingProxyType


CONFIG = MappingProxyType({
    "protocol_id": "frequency-axis-v1",
    "window_ms": 4000,
    "min_span_ms": 3800,
    "min_samples": 40,
    "max_median_interval_ms": 100,
    "max_gap_ms": 150,
    "max_age_ms": 250,
    "frequency_grid_hz": tuple(1 + index / 4 for index in range(9)),
    "min_rms_mps2": 0.1,
    "min_anisotropy": 0.8,
    "min_peak_fraction": 0.3,
})


def _finite(value):
    try:
        return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)
    except OverflowError:
        return False


def _identifier(value):
    return isinstance(value, str) and bool(value.strip())


def _require_finite(*values):
    if not all(_finite(value) for value in values):
        raise OverflowError("nonfinite derived value")


class FrequencyAxisCandidate:
    """Fixed first-comparison configuration, with past-only window computation."""

    def __init__(self):
        self.samples = []
        self.latest = None
        self.last_receipt = -math.inf
        self.native_watermarks = {}
        self.rejections = 0
        self.reason = "no_samples"

    @staticmethod
    def configuration():
        return dict(CONFIG)

    def _reset(self, reason, reject=False):
        self.samples = []
        self.latest = None
        self.reason = reason
        self.rejections += int(reject)

    @staticmethod
    def _context(event):
        return tuple(event[key] for key in
                     ("source_clock", "frame_id", "epoch", "qualification_tier", "hypothesis_id"))

    def accept(self, event):
        if not isinstance(event, dict):
            self._reset("invalid_packet", reject=True)
            return
        timestamp, receipt = event.get("source_ms"), event.get("received_ms")
        if not _finite(timestamp) or not _finite(receipt):
            self._reset("invalid_clock_envelope", reject=True)
            return
        if receipt < self.last_receipt:
            self._reset("out_of_order_receipt", reject=True)
            return
        self.last_receipt = receipt
        if not all(_identifier(event.get(key)) for key in ("source_clock", "frame_id", "epoch")):
            self._reset("missing_source_provenance", reject=True)
            return
        xy = event.get("linear_acceleration_world_xy_mps2")
        if (event.get("frame_qualified") is not True or event.get("gravity_removed") is not True or
                event.get("tracking") != "tracking" or not isinstance(xy, list) or len(xy) != 2 or
                not all(_finite(value) for value in xy)):
            self._reset("unqualified_or_missing_world_acceleration", reject=True)
            return
        tier = event.get("qualification_tier", "unreported_provider_qualification")
        hypothesis = event.get("hypothesis_id")
        if not _identifier(tier) or (hypothesis is not None and not _identifier(hypothesis)):
            self._reset("invalid_qualification_provenance", reject=True)
            return
        packet = {key: event[key] for key in
                  ("source_ms", "received_ms", "source_clock", "frame_id", "epoch")}
        packet.update(qualification_tier=tier, hypothesis_id=hypothesis,
                      linear_acceleration_world_xy_mps2=xy[:])
        for key in ("source_sample_id", "attitude_sample_id"):
            value = event.get(key)
            if isinstance(value, str) or (isinstance(value, int) and not isinstance(value, bool)):
                packet[key] = value
        clock_frame_epoch = tuple(packet[key] for key in ("source_clock", "frame_id", "epoch"))
        watermark = self.native_watermarks.get(clock_frame_epoch)
        if watermark is not None and timestamp <= watermark:
            self._reset("nonincreasing_native_time", reject=True)
            return
        self.native_watermarks[clock_frame_epoch] = timestamp
        if self.latest is not None:
            if self._context(packet) != self._context(self.latest):
                self._reset("world_frame_clock_or_qualification_changed")
            elif timestamp - self.latest["source_ms"] > CONFIG["max_gap_ms"]:
                self._reset("source_gap")
        self.latest = packet
        self.samples.append(packet)
        cutoff = timestamp - CONFIG["window_ms"]
        self.samples = [item for item in self.samples if item["source_ms"] >= cutoff]

    def estimate(self, source_ms, source_clock, received_ms):
        output = dict(axis_hypotheses_rad=None, walking_heading_rad=None, position_m=None,
                      sample_count=0, rms_mps2=None, anisotropy=None, source_provenance=None,
                      qualification_tier=None, reason=self.reason, rejections=self.rejections,
                      peak_frequency_hz=None, peak_grid_fraction=None, native_span_ms=None,
                      median_interval_ms=None, maximum_interval_ms=None,
                      protocol_id=CONFIG["protocol_id"], rms_kind="peak_frequency_horizontal_rms")
        if not _finite(source_ms) or not _finite(received_ms) or not _identifier(source_clock):
            return dict(output, reason="invalid_query_envelope")
        if not self.samples:
            return copy.deepcopy(output)
        if self.latest["source_clock"] != source_clock:
            return dict(output, reason="incomparable_source_clock")
        eligible = [item for item in self.samples if item["source_ms"] <= source_ms and
                    item["received_ms"] <= received_ms]
        if not eligible:
            return dict(output, reason="no_causal_samples")
        end = eligible[-1]["source_ms"]
        samples = [item for item in eligible if item["source_ms"] >= end - CONFIG["window_ms"]]
        latest = samples[-1]
        output["sample_count"] = len(samples)
        output["source_provenance"] = {key: value for key, value in latest.items()
                                       if key != "linear_acceleration_world_xy_mps2"}
        output["qualification_tier"] = latest["qualification_tier"]
        if source_ms - end > CONFIG["max_age_ms"]:
            return dict(output, reason="stale_world_acceleration")
        if len(samples) < CONFIG["min_samples"]:
            return dict(output, reason="insufficient_causal_samples")
        span = end - samples[0]["source_ms"]
        intervals = [samples[index + 1]["source_ms"] - samples[index]["source_ms"]
                     for index in range(len(samples) - 1)]
        median = statistics.median(intervals)
        maximum = max(intervals)
        output.update(native_span_ms=span, median_interval_ms=median, maximum_interval_ms=maximum)
        if not all(_finite(value) for value in (span, median, maximum)):
            return dict(output, native_span_ms=None, median_interval_ms=None,
                        maximum_interval_ms=None, reason="numeric_overflow")
        if span < CONFIG["min_span_ms"]:
            return dict(output, reason="insufficient_native_coverage")
        if median > CONFIG["max_median_interval_ms"] or maximum > CONFIG["max_gap_ms"]:
            return dict(output, reason="insufficient_native_cadence")
        try:
            result = self._spectrum(samples, end)
        except (OverflowError, ValueError, ZeroDivisionError):
            return dict(output, reason="numeric_overflow")
        theta = result.pop("principal_axis_rad")
        output.update(result)
        if result["rms_mps2"] < CONFIG["min_rms_mps2"]:
            return dict(output, reason="insufficient_band_energy")
        if result["peak_grid_fraction"] < CONFIG["min_peak_fraction"]:
            return dict(output, reason="insufficient_spectral_concentration")
        if result["anisotropy"] < CONFIG["min_anisotropy"]:
            return dict(output, reason="no_dominant_band_axis")
        return dict(output, axis_hypotheses_rad=[theta, theta + math.pi],
                    reason="axis_only_not_walking_direction")

    @staticmethod
    def _spectrum(samples, end):
        times = [(item["source_ms"] - end) / 1000 for item in samples]
        intervals = [times[index + 1] - times[index] for index in range(len(times) - 1)]
        weights = [intervals[0] / 2] + [
            (intervals[index - 1] + intervals[index]) / 2 for index in range(1, len(times) - 1)
        ] + [intervals[-1] / 2]
        total_weight = math.fsum(weights)
        mean_t = math.fsum(weight * t for weight, t in zip(weights, times)) / total_weight
        centered_t = [value - mean_t for value in times]
        variance_t = math.fsum(weight * t * t for weight, t in zip(weights, centered_t))
        residuals = []
        for axis in (0, 1):
            values = [item["linear_acceleration_world_xy_mps2"][axis] for item in samples]
            mean = math.fsum(weight * value for weight, value in zip(weights, values)) / total_weight
            slope = math.fsum(weight * t * (value - mean)
                              for weight, t, value in zip(weights, centered_t, values)) / variance_t
            detrended = [value - mean - slope * t for value, t in zip(values, centered_t)]
            _require_finite(mean, slope, *detrended)
            residuals.append(detrended)
        window_seconds = CONFIG["window_ms"] / 1000
        tapered = [weight * 0.5 * (1 - math.cos(2 * math.pi * (t + window_seconds) / window_seconds))
                   for weight, t in zip(weights, times)]
        normalization = 2 / math.fsum(tapered)
        spectrum = []
        for frequency in CONFIG["frequency_grid_hz"]:
            coefficients = []
            cosine = [math.cos(2 * math.pi * frequency * t) for t in times]
            sine = [math.sin(2 * math.pi * frequency * t) for t in times]
            for values in residuals:
                real = normalization * math.fsum(weight * value * cs
                                                 for weight, value, cs in zip(tapered, values, cosine))
                imaginary = -normalization * math.fsum(weight * value * sn
                                                       for weight, value, sn in zip(tapered, values, sine))
                _require_finite(real, imaginary)
                coefficients.append((real, imaginary))
            (xr, xi), (yr, yi) = coefficients
            xx, yy, xy = xr*xr + xi*xi, yr*yr + yi*yi, xr*yr + xi*yi
            trace = xx + yy
            _require_finite(xx, yy, xy, trace)
            spectrum.append((trace, frequency, xx, yy, xy))
        total_power = math.fsum(item[0] for item in spectrum)
        _require_finite(total_power)
        # Frequencies are ascending, so max preserves lower-frequency exact ties.
        peak, frequency, xx, yy, xy = max(spectrum, key=lambda item: item[0])
        if peak == 0:
            return dict(rms_mps2=0.0, anisotropy=0.0, peak_frequency_hz=frequency,
                        peak_grid_fraction=0.0, principal_axis_rad=0.0)
        rms = math.sqrt(peak / 2)
        anisotropy = math.hypot(xx - yy, 2 * xy) / peak
        fraction = peak / total_power
        theta = (0.5 * math.atan2(2 * xy, xx - yy)) % math.pi
        _require_finite(rms, anisotropy, fraction, theta)
        return dict(rms_mps2=rms, anisotropy=anisotropy, peak_frequency_hz=frequency,
                    peak_grid_fraction=fraction, principal_axis_rad=theta)
