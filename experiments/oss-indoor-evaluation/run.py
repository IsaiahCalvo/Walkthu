"""Run pinned, genuinely imported OSS algorithms on controlled synthetic inputs.

Upstream files and MIT licenses download to an external cache; every digest must
match sources.json before execution. No customer data, reference pose, network
positioning service or learned model is used. This is not an accuracy benchmark.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import urllib.request

HERE = Path(__file__).resolve().parent


def acquire(cache: Path) -> list[dict]:
    sources = json.loads((HERE / "sources.json").read_text())
    for source in sources:
        target = cache / source["repo"].split("/")[-1] / source["path"]
        if not target.exists():
            url = f"https://raw.githubusercontent.com/{source['repo']}/{source['revision']}/{source['path']}"
            data = urllib.request.urlopen(url, timeout=30).read()
            if hashlib.sha256(data).hexdigest() != source["sha256"]:
                raise RuntimeError(f"Digest mismatch before caching {source['path']}")
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        if hashlib.sha256(target.read_bytes()).hexdigest() != source["sha256"]:
            raise RuntimeError(f"Cached upstream source changed: {target}")
    return sources


def load(cache: Path, name: str):
    path = cache / "IndoorFusionNav" / "location" / f"{name}.py"
    spec = importlib.util.spec_from_file_location(f"upstream_{name}", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.Model


def evaluate(cache: Path) -> dict:
    import numpy as np

    compiler = os.environ.get("CC", "cc")
    binary = cache / "orientation-check"
    fusion = cache / "Fusion" / "Fusion"
    command = [compiler, "-std=c99", "-O2", "-I", str(fusion), str(HERE / "orientation-check.c")]
    command.extend(str(p) for p in sorted(fusion.glob("*.c")))
    command.extend(["-lm", "-o", str(binary)])
    subprocess.run(command, check=True, capture_output=True, text=True)
    orientation = json.loads(subprocess.check_output([str(binary)], text=True))

    # Same acceleration pulses, but two device yaw histories. Physical movement
    # is stipulated unchanged: this intentionally probes phone-yaw dependence.
    PDR = load(cache, "pdr")
    n = 650
    linear = np.zeros((n, 3))
    linear[np.arange(20, 621, 100), 2] = 3.0
    gravity = np.tile([0.0, 0.1, 9.81], (n, 1))
    fixed = np.tile([0.0, 0.0, 0.0, 1.0], (n, 1))
    rotated = np.tile([0.0, 0.0, np.sin(np.pi / 4), np.cos(np.pi / 4)], (n, 1))
    trajectories = [PDR(linear, gravity, q).pdr_position() for q in [fixed, rotated]]
    ends = [[float(t[0][-1]), float(t[1][-1])] for t in trajectories]
    pdr = {"step_counts": [len(t[2]) - 1 for t in trajectories], "fixed_device_end_m": ends[0],
           "rotated_device_end_m": ends[1], "end_separation_m": float(np.linalg.norm(np.subtract(*ends)))}
    assert pdr["step_counts"] == [7, 7]
    assert pdr["end_separation_m"] > 5

    # Run the original EKF update on a deliberately transparent 3-state motion
    # problem. The real observation stream is synthetic; no hidden reference
    # is supplied beyond that explicitly declared stream.
    EKF = load(cache, "fusion")
    truth = [np.matrix([[float(i)], [0.0], [0.0]]) for i in range(11)]
    drifted = [np.matrix([[1.2 * i], [0.0], [0.0]]) for i in range(11)]
    def run_ekf(observations):
        return EKF().ekf2d(drifted, observations,
                          lambda x: [x[0] + 1.2, x[1], x[2]], lambda _: np.eye(3),
                          np.eye(3), np.eye(3), 0.1 * np.eye(3), 0.04 * np.eye(3))
    good = run_ekf(truth)
    bad_observations = [v.copy() for v in truth]
    bad_observations[-1][0, 0] = 999.0
    bad = run_ekf(bad_observations)
    ekf = {"unfused_final_error_m": 2.0,
           "good_observations_final_error_m": abs(float(good[-1][0, 0]) - 10),
           "bad_final_observation_error_m": abs(float(bad[-1][0, 0]) - 10)}
    assert ekf["good_observations_final_error_m"] < 0.1
    assert ekf["bad_final_observation_error_m"] > 100

    WIFI = load(cache, "wifi")
    fingerprints = np.array([[-40., -80.], [-50., -70.], [-80., -40.], [-70., -50.]])
    coordinates = np.array([[0., 0.], [2., 0.], [20., 0.], [18., 0.]])
    query = np.array([[-40., -80.]])
    match, _ = WIFI(query).wknn_reg(fingerprints, coordinates, query, coordinates[:1])
    aliased = fingerprints.copy()
    aliased[2] = aliased[0]
    alias_match, _ = WIFI(query).wknn_reg(aliased, coordinates, query, coordinates[:1])
    missing = []
    for label, training, values in [("empty_history", np.empty((0, 2)), query),
                                     ("missing_radio_channel", fingerprints, np.array([[np.nan, -80.]]))]:
        try:
            WIFI(values).wknn_reg(training, coordinates[:len(training)], values, coordinates[:1])
        except ValueError as error:
            missing.append({"case": label, "status": "ValueError", "detail": str(error).splitlines()[0]})
        else:
            raise AssertionError(f"Expected unsupported-input failure: {label}")
    radio = {"exact_fingerprint_match_m": match.tolist(), "aliased_match_m": alias_match.tolist(),
             "missing_inputs": missing}
    assert np.allclose(match, [[0., 0.]])
    assert np.allclose(alias_match, [[10., 0.]])
    return {"orientation": orientation, "pdr": pdr, "ekf": ekf, "radio": radio}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, default=Path("/tmp/walkthu-oss-indoor-evaluation"))
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    sources = acquire(args.cache)
    result = {"python": sys.version.split()[0], "dependencies": {p: importlib.metadata.version(p)
              for p in ["numpy", "scipy", "pandas", "scikit-learn", "matplotlib"]},
              "source_count": len(sources), "synthetic_only": True, "results": evaluate(args.cache)}
    content = json.dumps(result, indent=2) + "\n"
    if args.output:
        args.output.write_text(content)
    print(content, end="")


if __name__ == "__main__":
    main()
