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
KOTLIN = ["NativeBasaltService.kt", "NativeBasaltClient.kt", "NativeCalls.kt", "ModelDirectory.kt", "NativeWire.kt", "ExtractedElf.kt",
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
    evidence_root = module.parents[3] / 'experiments/native-basalt-ndk-build/results/actual-x86_64'
    audit_names = ['tool-observed-terminal.json', 'summary.json', 'notice-closure-binding.json',
                   'notice-review-scope.json', 'resource-coverage-incomplete.json']
    audit_pins = [pin(evidence_root / name) for name in audit_names]
    control_path = module.parents[3] / 'experiments/native-basalt-android-smoke/results/source-controls-v1/receipt.json'
    control_pin = pin(control_path)
    controls = json.loads(control_path.read_text())
    if controls.get('status') != 'passed' or controls.get('exitCode') != 0:
        raise ValueError('actual-root-source-control-receipt-required')
    for name in ['native_smoke.py', 'test_controls.py']:
        expected = controls['sourceAfter']['experiments/native-basalt-android-smoke/' + name]
        checked(HERE / name, expected)
    audit_pins.append(control_pin)
    original = json.loads(pathlib.Path(args.build_receipt).read_text())
    final = json.loads(pathlib.Path(args.build_terminal).read_text())
    observed = json.loads((evidence_root / 'tool-observed-terminal.json').read_text())
    summary = json.loads((evidence_root / 'summary.json').read_text())
    notice_binding = json.loads((evidence_root / 'notice-closure-binding.json').read_text())
    if (original.get('schema') != 'walkthu-native-basalt-NDK-outer-execution/v1'
            or original.get('status') != 'completed' or original.get('source_unchanged') is not True
            or original.get('final_owned') != [] or original.get('all22TUs_and14math_compiled_by_NDK') is not True
            or any(stage.get('exit_code') != 0 for stage in original.get('stages', []))
            or not original.get('stages')):
        raise ValueError('actual-completed-NDK-source-artifact-evidence-required')
    if (final.get('status') != 'passed' or final.get('receipt_sha256') != receipt['sha256']
            or final.get('after_receipt_publication', {}).get('owned') != []
            or observed.get('actual_tool_exit_code') != 0
            or observed.get('receipt_sha256') != receipt['sha256']
            or observed.get('terminal_sha256') != terminal['sha256']
            or observed.get('after_terminal_publication', {}).get('owned') != []):
        raise ValueError('actual-terminal-and-tool-exit-evidence-required')
    if (original['actual_ELF']['sha256'] != library['sha256']
            or summary['ELF']['sha256'] != library['sha256']
            or notice_binding['artifact']['sha256'] != library['sha256']
            or summary['runtime']['sha256'] != runtime['sha256']
            or notice_binding.get('unknown_components') != []
            or notice_binding.get('all22_notice_copies_held') is not True):
        raise ValueError('actual-artifact-runtime-notice-binding-required')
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
    own = [pin(HERE / name) for name in ["prepare.py", "build.py", "CloudSmoke.kt", "ContinuityChecks.kt", "AndroidManifest.xml", "PUBLIC-CASE-NOTICE.md"]]
    kotlin_notices = [pin(p) for p in sorted((HERE / 'kotlin-notices').iterdir()) if p.is_file()]
    if {pathlib.Path(p['path']).name for p in kotlin_notices} != {'LICENSE.txt', 'NOTICE.txt', 'COPYRIGHT.txt', 'SOURCES.md'}:
        raise ValueError('complete-Kotlin-notices-required')
    own += kotlin_notices
    pom = next(pathlib.Path(stdlib).parent.parent.glob('*/kotlin-stdlib-2.1.20.pom'))
    own.append(pin(pom))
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
            "kotlin_notices": kotlin_notices,
            "upstream_evidence": audit_pins,
            "upstream_evidence_validation": {
                "actual_NDK_source_artifact_checks_passed": True,
                "actual_terminal_and_tool_exit0_observed": True,
                "all22_notice_components_mapped": True,
                "unchanged_marker_parser_root_controls": "9 authored methods actually passed; no Android/runtime proof",
                "new_prepare_and_build_AST_or_compiler_checks": "UNRUN after source binding/notice additions",
                "per_file_legal_obligation_certification": "INCOMPLETE; complete payload/source availability retained",
                "all_compiler_descendant_RSS_enforcement": "UNKNOWN; original passed receipt retained with explicit scope finding",
                "Android_native_loading_or_Service_execution": False},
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
