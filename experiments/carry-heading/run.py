#!/usr/bin/env python3
"""Write deterministic, synthetic-only carry observability diagnostics."""
import argparse
import hashlib
import json
from pathlib import Path

from qualification import NaiveYawBaseline, ObservablePolicy, fixtures, run_fixture
from axis_candidate import run_axis_fixtures


def run():
    rows = []
    for item in fixtures():
        variants = {}
        for name, candidate in (("naive_device_yaw", NaiveYawBaseline()),
                                ("conservative_unqualified", ObservablePolicy()),
                                ("rigid_carry_hypothesis", ObservablePolicy(True))):
            result = run_fixture(item, candidate)
            result.pop("outputs")
            variants[name] = result
        digest = hashlib.sha256(json.dumps(item["events"], sort_keys=True,
                                           separators=(",", ":")).encode()).hexdigest()
        rows.append(dict(name=item["name"], input_sha256=digest,
                         disclosure=item["disclosure"], evaluation_truth_m=item["truth_endpoint_m"],
                         variants=variants))
    return dict(schema_version=1, evidence="authored synthetic fixtures only",
                assumptions=["exact externally supplied one-metre step distances",
                             "trusted synthetic timestamps and initial position fix",
                             "explicit initial plan heading except named one-pin fixture",
                             "rigid-carry hypothesis is not detected or qualified by these inputs",
                             "no endpoint truth enters the candidate"],
                field_accuracy_established=False, fixtures=rows,
                axis_fixtures=run_axis_fixtures())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    result = run()
    args.output.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    print(f"Wrote {len(result['fixtures'])} carry and {len(result['axis_fixtures'])} axis fixtures to {args.output}")
