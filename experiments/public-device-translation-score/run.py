"""MIT. Bounded single-process independent assessment; aggregate output only."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import platform
import signal
import sys
import time
import unittest
import uuid

import assess

BASE = Path(__file__).resolve().parent


def identity(path):
    path = Path(path)
    return {"bytes": path.stat().st_size, "sha256": assess.sha(path)}


def source_identity():
    return {name: identity(BASE/name) for name in
            ("assess.py", "test_assess.py", "run.py", "protocol.md", "inputs.json", "LICENSE")}


def validate_inputs(inputs):
    actual = {}
    for pin in inputs["files"]:
        path = Path(pin["path"])
        if path.is_symlink() or not path.is_file():
            raise ValueError("input must be immutable regular file")
        found = identity(path)
        if found != {k: pin[k] for k in ("bytes", "sha256")}:
            raise ValueError("pinned input identity mismatch")
        actual[pin["role"]] = found
    return actual


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("--output", required=True)
    cli.add_argument("--protocol-sha256", required=True)
    args = cli.parse_args()
    started = time.monotonic()
    folder = Path(args.output)
    folder.mkdir(parents=True, exist_ok=False)
    receipt = {"id": str(uuid.uuid4()), "status": "pending", "execution_cap_s": 170,
               "whole_cap_s": 180, "cpu": 2, "steps": {k: {"status": "not-executed"} for k in
               ("authored-controls", "input-verification", "assessment", "post-verification")},
               "raw_rows_published": False, "ground_truth_read": False,
               "upstream_attempt_status": "failed", "native_phone_qualification": False}

    def save():
        (folder/"receipt.json").write_text(json.dumps(receipt, indent=2, allow_nan=False)+"\n")

    def deadline(_signum, _frame):
        raise TimeoutError("declared execution deadline")

    current = None
    save()
    try:
        signal.signal(signal.SIGALRM, deadline)
        signal.alarm(170)
        os.sched_setaffinity(0, {2})
        receipt["actual_affinity"] = sorted(os.sched_getaffinity(0))
        receipt["python"] = {"version": platform.python_version(), "path": str(Path(sys.executable).resolve()),
                             **identity(Path(sys.executable).resolve())}
        receipt["source_before"] = source_identity()
        if receipt["source_before"]["protocol.md"]["sha256"] != args.protocol_sha256:
            raise ValueError("caller protocol mismatch")
        inputs = json.loads((BASE/"inputs.json").read_text())
        current = "authored-controls"
        receipt["steps"][current] = {"status": "pending"}
        save()
        stream = io.StringIO()
        suite = unittest.defaultTestLoader.discover(str(BASE), pattern="test_assess.py")
        result = unittest.TextTestRunner(stream=stream, verbosity=2).run(suite)
        (folder/"authored-controls.log").write_text(stream.getvalue())
        receipt["steps"][current] = {"status": "passed" if result.wasSuccessful() else "failed",
                                      "tests": result.testsRun, "failures": len(result.failures), "errors": len(result.errors)}
        save()
        if not result.wasSuccessful() or result.testsRun != 12:
            raise ValueError("authored controls failed or denominator mismatch")
        current = "input-verification"
        receipt["steps"][current] = {"status": "pending"}
        save()
        receipt["inputs_before"] = validate_inputs(inputs)
        pins = {pin["role"]: Path(pin["path"]) for pin in inputs["files"]}
        publication = json.loads(pins["publication"].read_text())
        observation = json.loads(pins["observation"].read_text())
        browser = json.loads(pins["browser"].read_text())
        if publication["status"] != "failed-actual-attempt-with-conditional-software-candidates" or observation["status"] != "failed" or observation["cleanup"]["active_owned_processes_after_cleanup"] != 0 or observation["adopted_cleanup"]["remaining_owned_children"] != [] or browser["groundTruthRead"] is not False:
            raise ValueError("terminal pre-truth publication required")
        receipt["steps"][current] = {"status": "passed", "files": len(pins)}
        current = "assessment"
        receipt["steps"][current] = {"status": "pending"}
        save()
        estimates = assess.load_candidates(pins["candidate"])
        receipt["ground_truth_read"] = True
        save()
        truth = assess.load_truth(pins["reference"])
        aggregate = assess.assess(estimates, truth)
        aggregate["reference_rows"] = len(truth)
        aggregate["source_camera_indices"] = {"first": 34, "last": 59, "count": 26}
        aggregate["upstream_status"] = "failed; prefix60 complete, UI gate failed; nominal deadline and incomplete comparison; frozen unknown"
        (folder/"aggregate.json").write_text(json.dumps(aggregate, indent=2, allow_nan=False)+"\n")
        receipt["steps"][current] = {"status": "completed" if aggregate["scored_queries"] else "unscorable", "queries": 26}
        current = "post-verification"
        receipt["steps"][current] = {"status": "pending"}
        save()
        receipt["source_after"] = source_identity()
        receipt["inputs_after"] = validate_inputs(inputs)
        if receipt["source_after"] != receipt["source_before"] or receipt["inputs_after"] != receipt["inputs_before"]:
            raise ValueError("input/source drift")
        receipt["steps"][current] = {"status": "passed"}
        receipt["status"] = "completed-independent-assessment"
    except BaseException as error:
        receipt["status"] = "failed"
        receipt["error_type"] = type(error).__name__
        # Avoid copying unexpected exception strings containing input rows.
        if current and receipt["steps"][current]["status"] == "pending":
            receipt["steps"][current] = {"status": "failed", "error_type": type(error).__name__}
    finally:
        signal.alarm(0)
        receipt["elapsed_s"] = time.monotonic()-started
        # This runtime omits task/children. No subprocess is created here;
        # independently scan parent IDs, retaining incomplete coverage unknown.
        try:
            processes = [path for path in Path("/proc").iterdir() if path.name.isdecimal()]
            if len(processes) > 32768:
                raise ValueError("bounded proc inventory exceeded")
            children = []
            for process in processes:
                try:
                    fields = dict(line.split(":", 1) for line in (process/"status").read_text().splitlines() if ":" in line)
                    if int(fields["PPid"].strip()) == os.getpid():
                        children.append(process.name)
                except (FileNotFoundError, ProcessLookupError):
                    continue
            receipt["cleanup"] = {"subprocesses_created": 0, "owned_children_remaining": len(children),
                                  "evidence": "bounded /proc PPid scan; no subprocesses created"}
        except (OSError, ValueError, KeyError) as error:
            children = None
            receipt["cleanup"] = {"subprocesses_created": 0, "owned_children_remaining": None,
                                  "error_type": type(error).__name__}
        if children is None or children or receipt["elapsed_s"] > 180:
            receipt["status"] = "failed"
        save()
    print(json.dumps({"status": receipt["status"], "elapsed_s": receipt["elapsed_s"], "output": str(folder)}))
    return 0 if receipt["status"] == "completed-independent-assessment" else 1


if __name__ == "__main__":
    sys.exit(main())
