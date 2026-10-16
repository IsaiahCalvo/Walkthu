"""Fixed synthetic axis controls; axis availability is never walking evidence."""
from __future__ import annotations

import argparse
from collections import Counter
from dataclasses import dataclass
import hashlib
import json
import math
from pathlib import Path
import platform
import random
import statistics
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "experiments/carry-heading"))
from axis_candidate import HorizontalAxisCandidate  # noqa: E402
from frequency_axis import FrequencyAxisCandidate  # noqa: E402

DURATION_MS = 12000
AXIS_RAD = 0.6
METHODS = {"pca": HorizontalAxisCandidate, "frequency": FrequencyAxisCandidate}
DETERMINISTIC = (
    "zero", "constant_bias", "affine_drift", "nominal_2hz", "stationary_identical_2hz",
    "circular_2hz", "elliptical_handling_2hz", "sway_0_25hz", "pure_6hz_50hz",
    "pure_8hz_50hz", "alias_48hz_50hz", "reference_2hz_10hz", "alias_8hz_10hz",
    "jitter_48hz_50hz", "jitter_2hz_50hz", "dc_step", "handling_pulse",
    "handling_impulse", "damped_ring", "handling_chirp",
)
NOISE = {
    "white_isotropic": (0.0, (0.4, 0.4)),
    "white_anisotropic": (0.0, (0.4, 0.04)),
    "colored_isotropic": (0.95, (0.4, 0.4)),
    "colored_anisotropic": (0.95, (0.4, 0.04)),
}


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()


def digest(value):
    return hashlib.sha256(canonical(value)).hexdigest()


@dataclass(frozen=True)
class Trial:
    name: str
    seed: int | None = None

    @property
    def identity(self):
        return self.name if self.seed is None else f"{self.name}/seed-{self.seed:03d}"

    @property
    def interval_ms(self):
        return 100 if self.name in ("reference_2hz_10hz", "alias_8hz_10hz") else 20

    @property
    def jitter(self):
        return self.name.startswith("jitter_")


def all_trials():
    return [Trial(name) for name in DETERMINISTIC] + [
        Trial(name, seed) for name in NOISE for seed in range(100)]


def along_axis(value):
    return [value * math.cos(AXIS_RAD), value * math.sin(AXIS_RAD)]


def signal(name, timestamp):
    seconds = timestamp / 1000
    sine = lambda frequency: math.sin(2 * math.pi * frequency * seconds)
    if name == "zero":
        return [0.0, 0.0]
    if name == "constant_bias":
        return [1.0, -2.0]
    if name == "affine_drift":
        return [0.0002 * timestamp, -0.00004 * timestamp]
    if name in ("nominal_2hz", "stationary_identical_2hz", "reference_2hz_10hz", "jitter_2hz_50hz"):
        return along_axis(sine(2))
    if name in ("circular_2hz", "elliptical_handling_2hz"):
        return [sine(2), (1 if name == "circular_2hz" else 0.2) * math.cos(4 * math.pi * seconds)]
    frequencies = {"sway_0_25hz": 0.25, "pure_6hz_50hz": 6, "pure_8hz_50hz": 8,
                   "alias_48hz_50hz": 48, "alias_8hz_10hz": 8, "jitter_48hz_50hz": 48}
    if name in frequencies:
        return along_axis(sine(frequencies[name]))
    if name == "dc_step":
        return [0.0 if timestamp < 6000 else 2.0, 0.0]
    if name == "handling_pulse":
        return [2.0 if 6000 <= timestamp < 6200 else 0.0, 0.0]
    if name == "handling_impulse":
        return [8.0 if timestamp == 6000 else 0.0, 0.0]
    if name == "damped_ring":
        elapsed = (timestamp - 6000) / 1000
        return [0.0 if elapsed < 0 else 2 * math.exp(-elapsed) * math.sin(4 * math.pi * elapsed), 0.0]
    if name == "handling_chirp":
        return along_axis(math.sin(2 * math.pi * (0.5 * seconds + (3.5 / 24) * seconds**2)))
    raise ValueError(f"Unknown fixed signal {name}")


def packets(trial):
    if trial.name not in DETERMINISTIC and trial.name not in NOISE:
        raise ValueError("Unknown declared trial")
    if (trial.name in NOISE) != (trial.seed is not None):
        raise ValueError("Only noise trials have a seed")
    rng = random.Random(trial.seed) if trial.seed is not None else None
    state = None
    output = []
    for index, nominal in enumerate(range(0, DURATION_MS + 1, trial.interval_ms)):
        timestamp = nominal + (3 if index % 2 == 0 else -3) if trial.jitter else nominal
        if timestamp > DURATION_MS:
            continue
        if rng is None:
            xy = signal(trial.name, timestamp)
        else:
            rho, sigma = NOISE[trial.name]
            # Sample zero is the initialized stationary state; innovations start at sample one.
            if state is None:
                state = [sigma[axis] * rng.gauss(0, 1) for axis in (0, 1)]
            else:
                state = [rho * state[axis] + sigma[axis] * math.sqrt(1-rho*rho) * rng.gauss(0, 1)
                         for axis in (0, 1)]
            xy = state[:]
        output.append(dict(source_ms=timestamp, received_ms=timestamp + 5,
                           source_clock="synthetic-native-ms", frame_id="synthetic-world",
                           epoch="synthetic-epoch-1", qualification_tier="conditional_synthetic_only",
                           hypothesis_id="perfect_synthetic_world_transform",
                           source_sample_id=f"synthetic-sample-{index}", frame_qualified=True,
                           gravity_removed=True, tracking="tracking",
                           linear_acceleration_world_xy_mps2=xy))
    return output


class QueryCounts:
    def __init__(self):
        self.queries = self.available = self.run = self.longest = 0
        self.reasons = Counter()
        self.frequencies = Counter()

    def add(self, result):
        self.queries += 1
        self.reasons[result["reason"]] += 1
        present = result["axis_hypotheses_rad"] is not None
        self.available += int(present)
        self.run = self.run + 1 if present else 0
        self.longest = max(self.longest, self.run)
        if present and result.get("peak_frequency_hz") is not None:
            self.frequencies[str(result["peak_frequency_hz"])] += 1

    def result(self):
        return dict(queries=self.queries, axis_available=self.available,
                    fraction=self.available / self.queries if self.queries else None,
                    longest_available_query_run=self.longest,
                    reasons=dict(sorted(self.reasons.items())),
                    available_peak_frequency_counts=dict(sorted(self.frequencies.items())))


def replay(events, snapshots=False):
    methods = {name: factory() for name, factory in METHODS.items()}
    counts = {name: {"all": QueryCounts(), "elapsed_at_least_4s": QueryCounts()} for name in methods}
    outputs = {name: [] for name in methods} if snapshots else None
    previous_query = -math.inf
    for event in events:
        for model in methods.values():
            model.accept(event)
        timestamp = event["source_ms"]
        if timestamp - previous_query < 250:
            continue
        previous_query = timestamp
        for name, model in methods.items():
            result = model.estimate(timestamp, event["source_clock"], event["received_ms"])
            if result["walking_heading_rad"] is not None or result["position_m"] is not None:
                raise AssertionError("An axis control must not emit walking heading or position")
            canonical(result)
            counts[name]["all"].add(result)
            if timestamp >= 4000:
                counts[name]["elapsed_at_least_4s"].add(result)
            if outputs is not None:
                outputs[name].append(result)
    return {name: {scope: count.result() for scope, count in scoped.items()}
            for name, scoped in counts.items()}, outputs


def evaluate(trial):
    events = packets(trial)
    counts, _ = replay(events)
    positive = trial.name in ("nominal_2hz", "reference_2hz_10hz", "jitter_2hz_50hz")
    return dict(id=trial.identity, family=trial.name, seed=trial.seed,
                evaluator_label="walking_like_positive_control" if positive else "authored_no_locomotion_control",
                evidence_class="synthetic_not_human_ground_truth", packet_count=len(events),
                packet_sha256=digest(events), interval_ms=trial.interval_ms, jitter_ms=3 if trial.jitter else 0,
                methods=counts)


def paired_alias_checks():
    output = []
    for alias, reference in (("alias_8hz_10hz", "reference_2hz_10hz"), ("alias_48hz_50hz", "nominal_2hz")):
        a, b = packets(Trial(alias)), packets(Trial(reference))
        error = max(abs(x + y) for left, right in zip(a, b)
                    for x, y in zip(left["linear_acceleration_world_xy_mps2"], right["linear_acceleration_world_xy_mps2"]))
        if len(a) != len(b) or error > 1e-10:
            raise AssertionError("Declared ideal-sampling alias identity failed")
        _, a_results = replay(a, snapshots=True)
        _, b_results = replay(b, snapshots=True)
        methods = {}
        for name in METHODS:
            errors = []
            presence = []
            for left, right in zip(a_results[name], b_results[name]):
                x, y = left["axis_hypotheses_rad"], right["axis_hypotheses_rad"]
                presence.append((x is not None) == (y is not None))
                if x is not None and y is not None:
                    delta = x[0] - y[0]
                    errors.append(abs(math.atan2(math.sin(2*delta), math.cos(2*delta))) / 2)
            methods[name] = dict(query_availability_equal=all(presence), compared_axes=len(errors),
                                 maximum_antipodal_difference_rad=max(errors) if errors else None)
        output.append(dict(alias=alias, reference=reference, max_negative_sample_error_mps2=error,
                           assumes_ideal_point_sampling_without_anti_alias_filter=True, methods=methods))
    return output


def family_summary(trials):
    output = {}
    for family in NOISE:
        members = [trial for trial in trials if trial["family"] == family]
        if not members:
            continue
        output[family] = {"trials": len(members), "methods": {}}
        for method in METHODS:
            values = [trial["methods"][method]["elapsed_at_least_4s"] for trial in members]
            fractions = [value["fraction"] for value in values]
            output[family]["methods"][method] = dict(
                seeds_with_any_axis=sum(value["axis_available"] > 0 for value in values),
                seed_fraction_min=min(fractions), seed_fraction_median=statistics.median(fractions),
                seed_fraction_max=max(fractions),
                queries=sum(value["queries"] for value in values),
                axis_available=sum(value["axis_available"] for value in values))
    return output


def run(trials=None):
    descriptors = all_trials() if trials is None else trials
    results = [evaluate(trial) for trial in descriptors]
    source_paths = ["experiments/carry-heading/axis_candidate.py", "experiments/carry-heading/frequency_axis.py",
                    "experiments/carry-heading/qualification.py", "experiments/axis-controls/protocol.md",
                    "experiments/axis-controls/runner.py"]
    return dict(schema=1, python=platform.python_version(), protocol="frozen-axis-controls-v1",
                source_sha256={name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest() for name in source_paths},
                duration_ms=DURATION_MS, seed_range_inclusive=[0, 99],
                frequency_configuration=FrequencyAxisCandidate.configuration(),
                pca_configuration={key: getattr(HorizontalAxisCandidate(), key) for key in
                                   ("window_ms", "min_samples", "min_rms", "min_anisotropy", "max_age_ms", "max_gap_ms")},
                evidence_limit="Synthetic axes on no-locomotion controls are not necessarily wrong axes; no walking, heading or position accuracy claim",
                trials=results, noise_family_summary=family_summary(results), alias_checks=paired_alias_checks(),
                identical_motion_packet_identity=packets(Trial("nominal_2hz")) == packets(Trial("stationary_identical_2hz")))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = run()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2, sort_keys=True, allow_nan=False) + "\n")
    print(f"Saved {len(result['trials'])} declared synthetic trials to {args.output}")
    print("Axis availability is not walking activity or signed-heading evidence.")


if __name__ == "__main__":
    main()
