"""Causal observability fixtures, not a pedestrian-heading estimator.

Coordinates are synthetic plan metres, headings are counterclockwise from +x.
Every step length is an idealized externally supplied distance, not IMU output.
"""
from __future__ import annotations

import copy
import math


def finite(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def angle(value):
    return math.atan2(math.sin(value), math.cos(value))


class ObservablePolicy:
    """Abstain unless an explicitly asserted carry relationship is available.

    `rigid_carry_hypothesis` is a deliberately unverified experimental condition,
    never something inferred from the device orientation packets themselves.
    """

    def __init__(self, rigid_carry_hypothesis=False, max_age_ms=500, max_gap_ms=1000):
        self.rigid = rigid_carry_hypothesis
        self.max_age_ms = max_age_ms
        self.max_gap_ms = max_gap_ms
        self.last_receipt = -math.inf
        self.last_native = {}
        self.orientation = None
        self.heading_binding = None
        self.position = None
        self.last_fix = None
        self.fix_provenance = None
        self.radius = None
        self.paused = False
        self.reason = "no_position_fix"
        self.rejected = []

    def _eligible_orientation(self, event):
        item = self.orientation
        if item is None or item["source_clock"] != event["source_clock"]:
            return None
        age = event["source_ms"] - item["source_ms"]
        return item if 0 <= age <= self.max_age_ms else None

    def _lose_heading(self, reason):
        self.heading_binding = None
        self.reason = reason

    def accept(self, incoming):
        event = copy.deepcopy(incoming)
        received = event.get("received_ms")
        native = event.get("source_ms")
        clock = event.get("source_clock")
        if not finite(received) or not finite(native) or not isinstance(clock, str) or not clock:
            self.rejected.append("invalid_clock_envelope")
            return self.estimate()
        if received < self.last_receipt:
            self.rejected.append("out_of_order_receipt")
            return self.estimate()
        self.last_receipt = received
        kind = event.get("kind")
        if kind == "orientation":
            frame = event.get("frame_id")
            epoch = event.get("epoch")
            if not isinstance(frame, str) or not frame or not isinstance(epoch, str) or not epoch:
                self.orientation = None
                self._lose_heading("missing_orientation_frame")
            elif event.get("tracking") != "tracking" or not finite(event.get("yaw_rad")):
                self.orientation = None
                self._lose_heading("orientation_unavailable")
            else:
                key = (clock, frame, epoch)
                previous_time = self.last_native.get(key)
                if previous_time is not None and native <= previous_time:
                    self.rejected.append("duplicate_or_out_of_order_orientation")
                    return self.estimate()
                self.last_native[key] = native
                previous = self.orientation
                if previous is not None:
                    if key != (previous["source_clock"], previous["frame_id"], previous["epoch"]):
                        self._lose_heading("orientation_frame_or_clock_changed")
                    elif native - previous["source_ms"] > self.max_gap_ms:
                        self._lose_heading("orientation_gap")
                self.orientation = event
        elif kind == "position_fix":
            point = event.get("position_m")
            radius = event.get("radius_m", 0)
            if (not isinstance(point, list) or len(point) != 2 or
                    not all(finite(value) for value in point) or not finite(radius) or radius < 0):
                self.rejected.append("invalid_position_fix")
                return self.estimate()
            self.position = point[:]
            self.last_fix = point[:]
            self.fix_provenance = {key: event[key] for key in
                                   ("source_ms", "source_clock", "received_ms")}
            self.radius = radius
            self._lose_heading("walking_heading_unobservable")
            heading = event.get("walking_heading_rad")
            item = self._eligible_orientation(event)
            if self.rigid and finite(heading) and item is not None:
                self.heading_binding = {
                    "plan_heading_rad": heading, "yaw_rad": item["yaw_rad"],
                    "frame_id": item["frame_id"], "epoch": item["epoch"],
                    "source_clock": item["source_clock"],
                }
                self.reason = "conditional_on_rigid_carry"
        elif kind == "step":
            length = event.get("distance_m")
            if not finite(length) or length <= 0:
                self.rejected.append("invalid_step_distance")
                return self.estimate()
            if self.paused:
                return self.estimate()
            if self.radius is not None:
                self.radius += length
            item = self._eligible_orientation(event)
            binding = self.heading_binding
            if item is None:
                self._lose_heading("orientation_missing_stale_or_incomparable_clock")
            elif binding is not None and any(item[key] != binding[key] for key in
                                            ("source_clock", "frame_id", "epoch")):
                self._lose_heading("orientation_frame_or_clock_changed")
            if not self.rigid or self.heading_binding is None:
                self.position = None
                if item is not None and not self.rigid:
                    self.reason = "walking_heading_unobservable"
            elif self.position is not None:
                heading = self.heading_binding["plan_heading_rad"] + angle(
                    item["yaw_rad"] - self.heading_binding["yaw_rad"])
                self.position[0] += length * math.cos(heading)
                self.position[1] += length * math.sin(heading)
                self.reason = "conditional_on_rigid_carry"
        elif kind in ("capture_gap", "pause_tracking"):
            # No speed bound is supplied, so missing motion has no finite radius.
            self.position = None
            self.radius = None
            self.orientation = None
            self._lose_heading("unobserved_motion_gap")
            self.paused = kind == "pause_tracking"
        elif kind == "resume_tracking":
            self.paused = False
        elif kind == "stationary_confirmed":
            # An explicit synthetic input, not an activity classifier result.
            self._lose_heading("carry_changed_during_confirmed_stationary_period")
        else:
            self.rejected.append("unsupported_event")
        return self.estimate()

    def estimate(self):
        return copy.deepcopy({
            "position_m": self.position,
            "last_explicit_fix_m": self.last_fix,
            "fix_provenance": self.fix_provenance,
            "orientation_provenance": None if self.orientation is None else {
                key: self.orientation[key] for key in
                ("source_ms", "source_clock", "received_ms", "frame_id", "epoch")},
            "reachability_radius_m": self.radius,
            "heading_state": "conditional_rigid_carry" if self.heading_binding else "unknown",
            "reason": self.reason,
            "rejected": self.rejected,
        })


class NaiveYawBaseline:
    """Deliberately unsafe reference: frame-blind yaw and ideal step lengths."""

    def __init__(self):
        self.position = None
        self.yaw = None
        self.paused = False

    def accept(self, event):
        if event["kind"] == "position_fix":
            self.position = event["position_m"][:]
        elif event["kind"] == "orientation" and finite(event.get("yaw_rad")):
            self.yaw = event["yaw_rad"]
        elif event["kind"] == "pause_tracking":
            self.paused = True
        elif event["kind"] == "resume_tracking":
            self.paused = False
        elif event["kind"] == "step" and not self.paused:
            if self.position is not None and self.yaw is not None:
                self.position[0] += event["distance_m"] * math.cos(self.yaw)
                self.position[1] += event["distance_m"] * math.sin(self.yaw)
        return {"position_m": copy.deepcopy(self.position)}


def packet(kind, time_ms, **values):
    return dict(kind=kind, source_ms=time_ms, received_ms=time_ms + 10,
                source_clock="fixture-monotonic-ms", **values)


def orient(time_ms, degrees=0, **overrides):
    values = dict(yaw_rad=math.radians(degrees), frame_id="fixture-device-world",
                  epoch="session-1", tracking="tracking", magnetic="absent")
    values.update(overrides)
    return packet("orientation", time_ms, **values)


def beginning(heading=True):
    values = dict(position_m=[0.0, 0.0], radius_m=0.0)
    if heading:
        values["walking_heading_rad"] = 0.0
    return [orient(0), packet("position_fix", 1, **values)]


def steps(start, count):
    result = []
    for number in range(count):
        t = start + 100 * number
        result.extend([orient(t, 90), packet("step", t + 1, distance_m=1.0)])
    return result


def fixtures():
    pair = beginning() + steps(100, 5)
    stationary = beginning() + [packet("stationary_confirmed", 100), orient(200, 90)]
    return [
        dict(name="phone_swivel_person_straight", events=pair, truth_endpoint_m=[5, 0],
             disclosure="Only phone yaw changes; body direction is evaluator-only."),
        dict(name="body_turn_with_rigid_phone", events=copy.deepcopy(pair), truth_endpoint_m=[0, 5],
             disclosure="Same estimator input as phone_swivel_person_straight; body turns instead."),
        dict(name="one_position_pin_no_heading", events=beginning(False) + steps(100, 5),
             truth_endpoint_m=[5, 0], disclosure="No plan heading or magnetic-to-plan registration supplied."),
        dict(name="stationary_note_taking", events=stationary, truth_endpoint_m=[0, 0],
             disclosure="Stationarity explicitly confirmed in input; not inferred from IMU."),
        dict(name="resume_after_stationary_phone_handling", events=stationary + steps(300, 5),
             truth_endpoint_m=[5, 0], disclosure="Stationary confirmation invalidates prior carry hypothesis."),
        dict(name="orientation_missing", events=beginning() + [orient(100, yaw_rad=None,
             tracking="lost"), packet("step", 101, distance_m=1.0)], truth_endpoint_m=[1, 0],
             disclosure="No orientation after loss; yaw must not persist."),
        dict(name="magnetic_absent_but_relative_orientation_available", events=beginning() +
             [orient(100), packet("step", 101, distance_m=1.0)], truth_endpoint_m=[1, 0],
             disclosure="All orientation packets explicitly have absent magnetic observations."),
        dict(name="orientation_frame_reset", events=beginning() + [orient(100, 90, epoch="session-2"),
             packet("step", 101, distance_m=1.0)], truth_endpoint_m=[1, 0],
             disclosure="Session coordinate reset is not a measured body turn."),
        dict(name="orientation_clock_changes", events=beginning() + [dict(orient(100, 90),
             source_clock="other-clock"), packet("step", 101, distance_m=1.0)],
             truth_endpoint_m=[1, 0], disclosure="No measured mapping between source clocks."),
        dict(name="orientation_gap", events=beginning() + [orient(2000, 90),
             packet("step", 2001, distance_m=1.0)], truth_endpoint_m=[1, 0],
             disclosure="Two-second orientation gap exceeds declared one-second fixture gate."),
        dict(name="capture_gap_restart", events=beginning() + [packet("capture_gap", 100),
             orient(200, 90), packet("step", 201, distance_m=1.0)], truth_endpoint_m=[6, 0],
             disclosure="Five metres of unobserved movement; no speed bound provided."),
        dict(name="pause_resume_unknown_motion", events=beginning() + [packet("pause_tracking", 100),
             packet("resume_tracking", 200), orient(300), packet("step", 301, distance_m=1.0)],
             truth_endpoint_m=[6, 0], disclosure="Pause control does not prove physical stationarity."),
    ]


def run_fixture(fixture, policy):
    # Evaluator truth never enters accept(). Snapshots are copied, not smoothed.
    outputs = [policy.accept(event) for event in fixture["events"]]
    final = outputs[-1]
    position = final["position_m"]
    error = None if position is None else math.dist(position, fixture["truth_endpoint_m"])
    return dict(final=final, endpoint_error_m=error, outputs=outputs)
