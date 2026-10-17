#!/usr/bin/env python3
"""MIT. Bind a completed artifact/public case and cached tools; never launch Android.

This preparation hashes the supplied inputs. Run only under a root resource lease.
An external root supervisor must admit and bound build.py separately.
"""
import argparse
import hashlib
import json
import pathlib
import uuid

HERE = pathlib.Path(__file__).resolve().parent
KOTLIN = ["NativeBasaltService.kt", "NativeBasaltClient.kt", "NativeCalls.kt", "NativeWire.kt", "ExtractedElf.kt",
          "OwnerGate.kt", "OperationDeadline.kt", "LifecycleExit.kt", "ProcessEvidence.kt", "ProcessStat.kt", "NativeLeaseGate.kt"]


def pin(path):
    path = pathlib.Path(path).absolute()
    with path.open("rb") as stream:
        sha256 = hashlib.file_digest(stream, "sha256").hexdigest()
    return {"path": str(path), "realpath": str(path.resolve(strict=True)), "bytes": path.stat().st_size,
            "sha256": sha256}


def checked(path, expected):
    value = pin(path)
    if value["sha256"] != expected:
        raise ValueError("explicit-input-sha256-mismatch:" + pathlib.Path(path).name)
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ["module-root", "api-plan", "library", "library-sha256", "runtime", "runtime-sha256", "case", "case-sha256",
                 "build-receipt", "build-receipt-sha256", "build-terminal", "build-terminal-sha256", "notice-root", "output"]:
        parser.add_argument("--" + name, required=True)
    args = parser.parse_args()
    module = pathlib.Path(args.module_root).resolve(strict=True)
    api = json.loads(pathlib.Path(args.api_plan).read_text())
    # Reuse only cached compiler locations, not any claimed API-check success.
    compiler_command = next(x["argv"] for x in api["commands"] if x["label"] == "compile-authored-core")
    compiler_cp = compiler_command[compiler_command.index("-cp") + 1]
    stdlib = next(x for x in compiler_cp.split(":") if "/kotlin-stdlib/" in x)
    jdk = pathlib.Path(compiler_command[0]).parent.parent
    sdk = pathlib.Path("/workspace/scratch/android-local-apk-delivery/sdk")
    tools = sdk / "build-tools/36.0.0"
    library = checked(args.library, args.library_sha256)
    runtime = checked(args.runtime, args.runtime_sha256)
    case_pin = checked(args.case, args.case_sha256)
    receipt = checked(args.build_receipt, args.build_receipt_sha256)
    terminal = checked(args.build_terminal, args.build_terminal_sha256)
    # The upstream receipt/terminal schema must be reviewed by root. Never guess its success fields.
    case = json.loads(pathlib.Path(args.case).read_text())
    if case.get("schema") != "walkthu-native-core-case/v1" or len(case.get("frames", [])) != 8:
        raise ValueError("exact-existing-eight-frame-case-required")
    case_inputs = []
    for name in ["calibration", "config", "declaration"]:
        body = case["model"][name]
        case_inputs.append(checked(body["path"], body["sha256"]))
    body = case["derivation"]["evidence"]
    case_inputs.append(checked(body["path"], body["sha256"]))
    for frame in case["frames"]:
        if (frame["width"], frame["height"], frame["row_stride"]) != (320, 240, 320) or len(frame["pump_batches"]) != 1:
            raise ValueError("fixed-public320-profile-required")
        case_inputs.append(checked(frame["gray"]["path"], frame["gray"]["sha256"]))
    notice_root = pathlib.Path(args.notice_root).resolve(strict=True)
    notices = [pin(p) for p in sorted(notice_root.rglob("*")) if p.is_file()]
    if not notices or sum(p["bytes"] for p in notices) > 4 * 1024 ** 2:
        raise ValueError("reviewed-bounded-notice-bundle-required")
    source_root = module / "android/src/main/java"
    sources = [pin(source_root / "expo/modules/walkthunativebasalt" / name) for name in KOTLIN]
    sources.append(pin(source_root / "org/walkthu/nativebasalt/NativeBatch.java"))
    own = [pin(HERE / name) for name in ["prepare.py", "build.py", "CloudSmoke.kt", "AndroidManifest.xml", "PUBLIC-CASE-NOTICE.md"]]
    tool_paths = compiler_cp.split(":") + [str(jdk / "bin" / x) for x in ["java", "javac", "keytool"]]
    tool_paths += [str(jdk / x) for x in ["release", "lib/modules", "lib/server/libjvm.so", "lib/libjava.so"]]
    tool_paths += [str(tools / x) for x in ["aapt2", "zipalign", "lib/d8.jar", "lib/apksigner.jar"]]
    tool_paths.append(str(sdk / "platforms/android-36/android.jar"))
    plan = {"schema": "walkthu-native-android-smoke-build/v1", "release": False,
            "status": "bound-source-plan-requires-upstream-evidence-review-and-root-lease",
            "upstream_evidence_success_independently_reviewed": False,
            "output_root": "/workspace/scratch/native-basalt-android-smoke-external/" + str(uuid.uuid4()),
            "module_root": str(module), "source_root": str(source_root), "own_root": str(HERE),
            "library": library, "runtime": runtime, "case": case_pin, "build_receipt": receipt, "build_terminal": terminal,
            "case_inputs": case_inputs, "notices": notices, "notice_root": str(notice_root),
            "inputs": sources + own + [pin(p) for p in sorted(set(tool_paths))] + [pin(args.api_plan)],
            "compiler_cp": compiler_cp, "stdlib": stdlib, "jdk": str(jdk), "build_tools": str(tools),
            "android_jar": str(sdk / "platforms/android-36/android.jar"),
            "proposed_bounds": {"whole_s": 300, "work_s": 260, "cleanup_s": 10, "post_s": 30,
                                "owned_rss_bytes": 1610612736, "output_bytes": 50331648,
                                "overlay_reserve_bytes": 134217728, "tmp_reserve_bytes": 536870912},
            "runtime_executed": False, "RN_module_executed": False, "frontend_witness_v2": False,
            "hardware_qualified": False, "native_qualified": False}
    output = pathlib.Path(args.output)
    with output.open("x") as stream:
        stream.write(json.dumps(plan, sort_keys=True, indent=2) + "\n")
    print(json.dumps({"status": plan["status"], "plan": pin(output), "input_count": len(plan["inputs"])}))


if __name__ == "__main__":
    main()
