"""Focused shared-input checks; source-only until explicitly executed by the goal owner."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import signal
import subprocess
import time

parser = argparse.ArgumentParser()
parser.add_argument("--out", required=True)
args = parser.parse_args()
repo = Path(__file__).resolve().parents[3]
out = Path(args.out).resolve()
if out.is_relative_to(repo):
    raise SystemExit("external output required")
out.mkdir(parents=True, exist_ok=False)
started = time.monotonic()
deadline = started + 60
paths = ["packages/shared/src/index.ts", "packages/shared/src/indoor/clock-bracket.ts",
         "packages/shared/src/indoor/clock-bracket.test.ts", "packages/shared/src/indoor/android-camera-imu-binding.ts",
         "packages/shared/src/indoor/android-camera-imu-binding.test.ts", "packages/shared/tsconfig.json",
         "packages/shared/vitest.config.ts", "package.json", "package-lock.json"]
paths += [str(Path(__file__).resolve().relative_to(repo)), "node_modules/vitest/vitest.mjs", "node_modules/typescript/bin/tsc"]

def hashes():
    return {p: hashlib.sha256((repo / p).read_bytes()).hexdigest() for p in paths}

def owned_group(pid):
    rows = subprocess.run(["ps", "-eo", "pid=,pgid="], capture_output=True, text=True, check=True).stdout
    return [int(row.split()[0]) for row in rows.splitlines() if int(row.split()[1]) == pid]

head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=repo, text=True).strip()
receipt = {"source_commit": head, "whole_cap_s": 60, "commands": [], "source_before": hashes(),
           "passed": False, "physical_clock_or_hardware_qualification": False}
groups = []
env = {**os.environ, "CI": "1", "FORCE_COLOR": "0"}
commands = [
    ("shared-input-contracts", repo / "packages/shared", ["node", "../../node_modules/vitest/vitest.mjs", "run",
        "--config", "vitest.config.ts", "src/indoor/clock-bracket.test.ts", "src/indoor/android-camera-imu-binding.test.ts",
        "--maxWorkers", "1", "--reporter=default", "--reporter=json", "--outputFile=" + str(out / "tests.json")]),
    ("full-shared-types", repo, ["node", "node_modules/typescript/bin/tsc", "--noEmit", "-p", "packages/shared/tsconfig.json"]),
    ("public-barrel-es2017", repo, ["node", "node_modules/typescript/bin/tsc", "--noEmit", "--strict", "--skipLibCheck",
        "--target", "ES2017", "--lib", "esnext,dom", "--module", "ESNext", "--moduleResolution", "Bundler", "packages/shared/src/index.ts"]),
]
try:
    for name, cwd, argv in commands:
        row = {"name": name, "argv": argv, "cwd": str(cwd), "state": "started"}
        receipt["commands"].append(row)
        (out / "receipt.json").write_text(json.dumps(receipt, indent=2))
        before = time.monotonic()
        with (out / (name + ".log")).open("wb") as log:
            child = subprocess.Popen(argv, cwd=cwd, env=env, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
            row["pid"] = child.pid
            groups.append((child.pid, child))
            try:
                row["exit_code"] = child.wait(timeout=max(.01, deadline - time.monotonic() - 5))
                row["state"] = "completed"
            except subprocess.TimeoutExpired:
                row["state"] = "timeout"
                raise RuntimeError("whole check deadline")
        row["elapsed_s"] = time.monotonic() - before
        row["log_sha256"] = hashlib.sha256((out / (name + ".log")).read_bytes()).hexdigest()
        if row["exit_code"] != 0:
            raise RuntimeError("failed " + name)
        if owned_group(child.pid):
            raise RuntimeError("owned descendants survived " + name)
    receipt["passed"] = True
except Exception as exc:
    receipt["failure"] = str(exc)
finally:
    for pid, child in groups:
        if owned_group(pid):
            try:
                os.killpg(pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
            try:
                child.wait(timeout=1)
            except subprocess.TimeoutExpired:
                pass
            if owned_group(pid):
                try:
                    os.killpg(pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
        try:
            child.wait(timeout=1)
        except subprocess.TimeoutExpired:
            pass
    receipt["remaining_groups"] = {str(pid): owned_group(pid) for pid, _ in groups}
    receipt["source_after"] = hashes()
    receipt["source_unchanged"] = receipt["source_before"] == receipt["source_after"]
    receipt["head_unchanged"] = head == subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=repo, text=True).strip()
    receipt["elapsed_s_before_receipt_write"] = time.monotonic() - started
    receipt["passed"] &= receipt["source_unchanged"] and receipt["head_unchanged"] and not any(receipt["remaining_groups"].values()) and receipt["elapsed_s_before_receipt_write"] <= 60
    (out / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n")
    print(json.dumps({"out": str(out), "passed": receipt["passed"], "elapsed_s_lower_bound": receipt["elapsed_s_before_receipt_write"], "remaining_groups": receipt["remaining_groups"]}))
raise SystemExit(0 if receipt["passed"] else 1)
