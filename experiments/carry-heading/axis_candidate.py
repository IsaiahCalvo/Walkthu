"""Causal horizontal dominant-axis candidate with no walking-direction claim.

Input MUST be gravity-removed acceleration already transformed into one qualified
world frame. Raw device XYZ, Euler yaw alone, and customer plan registration are
not supplied by this module. PCA cannot choose between directions 180° apart.
"""
import math

from qualification import finite as _finite


def finite(value):
    try:
        return _finite(value)
    except OverflowError:
        return False


class HorizontalAxisCandidate:
    def __init__(self, window_ms=2000, min_samples=20, min_rms=0.1,
                 min_anisotropy=0.8, max_age_ms=250, max_gap_ms=500):
        for name, value in (("window_ms", window_ms), ("min_rms", min_rms),
                            ("max_age_ms", max_age_ms), ("max_gap_ms", max_gap_ms)):
            try:
                valid = finite(value) and value > 0
            except OverflowError:
                valid = False
            if not valid:
                raise ValueError(f"{name} must be finite and positive")
        if isinstance(min_samples, bool) or not isinstance(min_samples, int) or min_samples < 2:
            raise ValueError("min_samples must be an integer at least two")
        try:
            valid_anisotropy = finite(min_anisotropy) and 0 <= min_anisotropy <= 1
        except OverflowError:
            valid_anisotropy = False
        if not valid_anisotropy:
            raise ValueError("min_anisotropy must be finite and within zero to one")
        self.window_ms = window_ms
        self.min_samples = min_samples
        self.min_rms = min_rms
        self.min_anisotropy = min_anisotropy
        self.max_age_ms = max_age_ms
        self.max_gap_ms = max_gap_ms
        self.samples = []
        self.last_receipt = -math.inf
        self.latest = None
        self.reason = "no_samples"
        self.rejections = 0

    def accept(self, event):
        def invalid_provenance():
            self.rejections += 1
            self.samples = []
            self.reason = "invalid_packet_provenance"
            # Keep receipt/native watermarks, so a bad packet cannot authorize
            # replaying older data. Duplicate deliveries below are discarded.
        if not isinstance(event, dict):
            invalid_provenance()
            return
        timestamp, receipt = event.get("source_ms"), event.get("received_ms")
        clock, frame, epoch = (event.get(key) for key in ("source_clock", "frame_id", "epoch"))
        if (not finite(timestamp) or not finite(receipt) or
                any(not isinstance(value, str) or not value for value in (clock, frame, epoch))):
            invalid_provenance()
            return
        if receipt < self.last_receipt:
            self.rejections += 1
            return
        self.last_receipt = receipt
        xy = event.get("linear_acceleration_world_xy_mps2")
        if (event.get("frame_qualified") is not True or event.get("gravity_removed") is not True or
                event.get("tracking") != "tracking" or not isinstance(xy, list) or len(xy) != 2 or
                not all(finite(value) for value in xy)):
            self.samples = []
            self.latest = None
            self.reason = "unqualified_or_missing_world_acceleration"
            return
        key = (clock, frame, epoch)
        if self.latest is not None:
            old_key = tuple(self.latest[name] for name in ("source_clock", "frame_id", "epoch"))
            if key != old_key:
                self.samples = []
                self.reason = "world_frame_or_clock_changed"
            elif timestamp <= self.latest["source_ms"]:
                self.rejections += 1
                return
            elif timestamp - self.latest["source_ms"] > self.max_gap_ms:
                self.samples = []
                self.reason = "source_gap"
        self.latest = dict(event)
        self.latest["linear_acceleration_world_xy_mps2"] = xy[:]
        self.samples.append(self.latest)
        cutoff = timestamp - self.window_ms
        self.samples = [sample for sample in self.samples if sample["source_ms"] >= cutoff]

    def estimate(self, source_ms, source_clock, received_ms):
        base = dict(axis_hypotheses_rad=None, walking_heading_rad=None,
                    position_m=None, sample_count=0, rms_mps2=None,
                    anisotropy=None, source_provenance=None,
                    reason=self.reason, rejections=self.rejections)
        if not finite(source_ms) or not finite(received_ms):
            return dict(base, reason="invalid_query_time")
        # A future acquired or future delivered packet is excluded even if a
        # malformed input stream supplied it early to accept().
        samples = [sample for sample in self.samples
                   if sample["source_clock"] == source_clock and
                   source_ms - self.window_ms <= sample["source_ms"] <= source_ms and
                   sample["received_ms"] <= received_ms]
        base["sample_count"] = len(samples)
        if samples:
            base["source_provenance"] = {key: samples[-1][key] for key in
                                         ("source_ms", "source_clock", "received_ms", "frame_id", "epoch")}
        if len(samples) < self.min_samples:
            return dict(base, reason="insufficient_causal_samples")
        if source_ms - samples[-1]["source_ms"] > self.max_age_ms:
            return dict(base, reason="stale_world_acceleration")
        values = [sample["linear_acceleration_world_xy_mps2"] for sample in samples]
        n = len(values)
        try:
            mx = sum(value[0] for value in values) / n
            my = sum(value[1] for value in values) / n
            if not all(finite(value) for value in (mx, my)):
                return dict(base, reason="numeric_overflow")
            xx = sum((value[0] - mx) ** 2 for value in values) / n
            yy = sum((value[1] - my) ** 2 for value in values) / n
            xy = sum((value[0] - mx) * (value[1] - my) for value in values) / n
            trace = xx + yy
            if not all(finite(value) for value in (xx, yy, xy, trace, 2 * xy)):
                return dict(base, reason="numeric_overflow")
        except OverflowError:
            return dict(base, reason="numeric_overflow")
        base["rms_mps2"] = math.sqrt(trace)
        if base["rms_mps2"] < self.min_rms:
            return dict(base, reason="insufficient_dynamic_energy")
        anisotropy = math.hypot(xx - yy, 2 * xy) / trace
        if not finite(anisotropy):
            return dict(base, reason="numeric_overflow")
        base["anisotropy"] = anisotropy
        if anisotropy < self.min_anisotropy:
            return dict(base, reason="no_dominant_horizontal_axis")
        theta = (0.5 * math.atan2(2 * xy, xx - yy)) % math.pi
        return dict(base, axis_hypotheses_rad=[theta, theta + math.pi],
                    reason="axis_only_not_walking_direction")


def horizontal_packet(index, world_xy, **changes):
    event = dict(source_ms=index * 20, received_ms=index * 20 + 5,
                 source_clock="fixture-monotonic-ms", frame_id="qualified-fixture-world",
                 epoch="fixture-1", tracking="tracking", frame_qualified=True,
                 gravity_removed=True, linear_acceleration_world_xy_mps2=list(world_xy))
    event.update(changes)
    return event


def axis_fixtures():
    cases = []
    for name, yaw, axis in (("fixed_phone_forward_axis", 0.0, 0.0),
                            ("phone_swiveled_90_same_world_axis", math.pi / 2, 0.0),
                            ("body_turn_90_world_axis_changes", math.pi / 2, math.pi / 2)):
        samples = []
        for i in range(100):
            signal = math.sin(2 * math.pi * i / 20)
            world_x, world_y = signal * math.cos(axis), signal * math.sin(axis)
            # Construct device readings, then apply the explicitly perfect 2D
            # fixture attitude. A real 3D attitude/gravity adapter remains open.
            device_x = math.cos(yaw) * world_x + math.sin(yaw) * world_y
            device_y = -math.sin(yaw) * world_x + math.cos(yaw) * world_y
            transformed = [math.cos(yaw) * device_x - math.sin(yaw) * device_y,
                           math.sin(yaw) * device_x + math.cos(yaw) * device_y]
            samples.append(horizontal_packet(i, transformed))
        cases.append(dict(name=name, packets=samples))
    cases.append(dict(name="stationary_no_dynamic_energy",
                      packets=[horizontal_packet(i, [0, 0]) for i in range(100)]))
    cases.append(dict(name="isotropic_horizontal_motion",
                      packets=[horizontal_packet(i, [math.sin(2 * math.pi * i / 20),
                                                     math.cos(2 * math.pi * i / 20)])
                               for i in range(100)]))
    cases.append(dict(name="hand_shaking_dominant_axis_no_walking",
                      packets=[horizontal_packet(i, [math.sin(2 * math.pi * i / 20), 0])
                               for i in range(100)]))
    return cases


def run_axis_fixtures():
    output = []
    for fixture in axis_fixtures():
        candidate = HorizontalAxisCandidate()
        for event in fixture["packets"]:
            candidate.accept(event)
        last = fixture["packets"][-1]
        output.append(dict(name=fixture["name"], final=candidate.estimate(
            last["source_ms"], last["source_clock"], last["received_ms"])))
    return output
