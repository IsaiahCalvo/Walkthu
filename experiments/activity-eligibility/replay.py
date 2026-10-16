#!/usr/bin/env python3
"""Causal HARTH activity pilot with labels confined to an independent scorer."""
import argparse
from collections import Counter, defaultdict
import csv
from datetime import datetime
import hashlib
import json
from pathlib import Path
import statistics
import subprocess

from acquire import FILES, REVISION, verify
from activity import ActivityEligibility, CONFIG, finite

SPLITS = {"train": ("S024", "S025"), "test": ("S026", "S027")}
LABELS = {1: "walking", 2: "running", 3: "shuffling", 4: "upstairs", 5: "downstairs",
          6: "standing", 7: "sitting", 8: "lying", 13: "cycling_sitting", 14: "cycling_standing",
          130: "cycling_sitting_inactive", 140: "cycling_standing_inactive"}
POSITIVE = {1, 2, 4, 5}
STATES = ("locomotion_candidate", "stationary_candidate", "unknown")


def parse_rows(source, subject):
    reader = csv.DictReader(source)
    required = {"timestamp", "back_x", "back_y", "back_z", "label"}
    if not required.issubset(reader.fieldnames or []):
        raise ValueError("missing HARTH columns")
    origin = None
    for index, row in enumerate(reader):
        try:
            stamp = datetime.fromisoformat(row["timestamp"])
            if stamp.tzinfo is not None:
                raise ValueError("unexpected timezone contract")
            if origin is None:
                origin = stamp
            timestamp = (stamp - origin).total_seconds() * 1000
        except (ValueError, TypeError, KeyError):
            timestamp = None
        try:
            xyz = tuple(float(row[key]) for key in ("back_x", "back_y", "back_z"))
        except (ValueError, TypeError, KeyError):
            xyz = None
        try:
            label = int(row["label"])
        except (ValueError, TypeError, KeyError):
            label = None
        # Explicit whitelist: label, thigh and subject demographics never enter
        # the candidate. Nominal sampling is not a native phone acquisition clock.
        event = dict(timestamp_ms=timestamp, sample_index=index,
                     source_clock="harth-published-resampled-timestamp-relative",
                     frame_id="harth-lower-back-down-left-forward", epoch=subject,
                     acceleration_g=xyz, acceleration_unit="g", gravity_included=True)
        yield event, label


def quantile(values, fraction):
    if not values:
        return None
    ordered = sorted(values)
    return ordered[min(len(ordered)-1, int(fraction*(len(ordered)-1)))]


def lag_summary(lags, misses):
    return dict(events=len(lags)+misses, observed=len(lags), censored=misses,
                median_s=statistics.median(lags) if lags else None,
                p90_s=quantile(lags, 0.9), maximum_s=max(lags) if lags else None)


def summarize_counts(counts):
    by_class = {}
    for label, values in sorted(counts.items()):
        support = sum(values.values())
        by_class[str(label)] = dict(name=LABELS[label], support=support, **values,
                                   activation_rate=values["locomotion_candidate"]/support,
                                   unknown_rate=values["unknown"]/support,
                                   stationary_rate=values["stationary_candidate"]/support)
    positive = Counter({state: 0 for state in STATES})
    negative = Counter({state: 0 for state in STATES})
    for label, values in counts.items():
        (positive if label in POSITIVE else negative).update(values)
    def rates(values):
        support = sum(values.values())
        return dict(support=support, **values,
                    activation_rate=values["locomotion_candidate"]/support if support else None,
                    unknown_rate=values["unknown"]/support if support else None)
    return dict(by_class=by_class, pedestrian_locomotion=rates(positive),
                non_locomotion=rates(negative))


def score_queries(queries, segments):
    counts = defaultdict(lambda: Counter({state: 0 for state in STATES}))
    excluded = Counter(boundary=0, unlabeled=0)
    by_segment = defaultdict(list)
    for query in queries:
        segment_index = query["segment_index"]
        by_segment[segment_index].append(query)
        segment = segments[segment_index] if segment_index is not None else None
        if segment is None or segment["label"] not in LABELS:
            excluded["unlabeled"] += 1
        elif (query["timestamp_ms"] - segment["start_ms"] < 1000 or
              segment["end_ms"] - query["timestamp_ms"] < 1000):
            excluded["boundary"] += 1
        else:
            counts[segment["label"]][query["state"]] += 1
    lags = {"onset": [], "stop": []}
    misses = Counter(onset=0, stop=0)
    for index in range(1, len(segments)):
        previous, current = segments[index-1], segments[index]
        if (previous["source_segment"] != current["source_segment"] or
                previous["label"] not in LABELS or current["label"] not in LABELS or
                current["start_ms"] - previous["end_ms"] > 40):
            continue
        old_positive = previous["label"] in POSITIVE
        new_positive = current["label"] in POSITIVE
        if old_positive == new_positive:
            continue
        kind = "onset" if new_positive else "stop"
        candidates = [query for query in by_segment[index]
                      if query["timestamp_ms"] <= current["start_ms"] + 10000 and
                      ((query["state"] == "locomotion_candidate") if new_positive else
                       (query["state"] != "locomotion_candidate"))]
        if candidates:
            lags[kind].append((candidates[0]["timestamp_ms"] - current["start_ms"])/1000)
        else:
            misses[kind] += 1
    return dict(counts=dict(counts), excluded=dict(excluded), lags=lags, misses=dict(misses))


def replay(source, subject):
    candidate = ActivityEligibility()
    segments, queries = [], []
    reasons = Counter()
    sample_count = invalid_count = gaps = 0
    first_time = last_time = None
    for event, label in parse_rows(source, subject):
        sample_count += 1
        old_segment = candidate.segment
        output = candidate.accept(event)
        if candidate.segment != old_segment and old_segment:
            gaps += 1
        timestamp = event["timestamp_ms"]
        if timestamp is None:
            invalid_count += 1
            continue
        if event["acceleration_g"] is None or not all(finite(v) for v in event["acceleration_g"]):
            invalid_count += 1
        first_time = timestamp if first_time is None else first_time
        last_time = timestamp
        if (not segments or segments[-1]["label"] != label or
                segments[-1]["source_segment"] != candidate.segment):
            segments.append(dict(start_ms=timestamp, end_ms=timestamp, label=label,
                                 source_segment=candidate.segment))
        else:
            segments[-1]["end_ms"] = timestamp
        if output is not None:
            reasons[output["reason"]] += 1
            queries.append(dict(timestamp_ms=timestamp, state=output["state"],
                                segment_index=len(segments)-1))
    scores = score_queries(queries, segments)
    return dict(subject=subject, samples=sample_count, invalid_rows=invalid_count,
                source_resets=gaps, recording_duration_s=(last_time-first_time)/1000 if last_time is not None else None,
                queries=len(queries), reasons=dict(reasons), label_segments=len(segments),
                metrics=summarize_counts(scores["counts"]), excluded=scores["excluded"],
                onset=lag_summary(scores["lags"]["onset"], scores["misses"]["onset"]),
                stop=lag_summary(scores["lags"]["stop"], scores["misses"]["stop"]),
                _scores=scores)


def run(cache, split):
    if set(SPLITS["train"]) & set(SPLITS["test"]):
        raise ValueError("subject leakage")
    subjects, inputs = [], {}
    pooled_counts = defaultdict(lambda: Counter({state: 0 for state in STATES}))
    pooled_lags = {"onset": [], "stop": []}
    pooled_misses = Counter(onset=0, stop=0)
    pooled_excluded = Counter()
    for subject in SPLITS[split]:
        size, blob = FILES[subject]
        path = Path(cache) / f"{subject}.csv"
        inputs[subject] = verify(path, size, blob)
        with path.open(newline="") as source:
            result = replay(source, subject)
        scores = result.pop("_scores")
        for label, values in scores["counts"].items():
            pooled_counts[label].update(values)
        for key in pooled_lags:
            pooled_lags[key].extend(scores["lags"][key])
            pooled_misses[key] += scores["misses"][key]
        pooled_excluded.update(scores["excluded"])
        subjects.append(result)
    try:
        code_revision = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    except (OSError, subprocess.CalledProcessError):
        code_revision = None
    implementation = {name: hashlib.sha256(Path(__file__).with_name(name).read_bytes()).hexdigest()
                      for name in ("activity.py", "replay.py", "acquire.py", "protocol.md")}
    return dict(schema_version=1, dataset="HARTH v1.2 four-subject pilot", source_revision=REVISION,
                code_revision=code_revision, implementation_sha256=implementation,
                protocol_declaration_revision="0a8620bcc8c6d5a8f77ba9a26b5a471c579a578c",
                split=split, split_subjects=SPLITS, configuration=CONFIG, inputs=inputs,
                evidence_limits=["Four subjects, two held out; fixed rule, no fitting or threshold tuning",
                                 "Lower-back Axivity accelerometer, not a held phone",
                                 "Published resampled timestamps, not native acquisition/receipt clock pairs",
                                 "No signed walking heading, position, floor or carry qualification",
                                 "Periodic hand motion and other activities can alias; candidate is not walking truth"],
                subjects=subjects, pooled=dict(metrics=summarize_counts(pooled_counts),
                    excluded=dict(pooled_excluded),
                    onset=lag_summary(pooled_lags["onset"], pooled_misses["onset"]),
                    stop=lag_summary(pooled_lags["stop"], pooled_misses["stop"])))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--split", choices=SPLITS, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = run(args.cache, args.split)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    print(json.dumps(dict(split=args.split, subjects=len(result["subjects"]),
                          metrics=result["pooled"]["metrics"]), indent=2))
