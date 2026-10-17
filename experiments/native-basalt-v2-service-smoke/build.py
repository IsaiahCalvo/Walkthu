#!/usr/bin/env python3
"""MIT. Build a NEW production V2 Service-only smoke APK; does not install or run it.

Requires a separately hashed root admission naming this exact plan and successful
upstream artifact audit. Outer process timeout/CPU lease are also required.
"""
import argparse
import base64
import ctypes
import hashlib
import json
import os
import pathlib
import shutil
import signal
import subprocess
import time
import zipfile
from level1 import admit


def digest(path):
    with pathlib.Path(path).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def save(path, value):
    path.write_text(json.dumps(value, sort_keys=True, indent=2, allow_nan=False) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ["plan", "plan-sha256", "root-admission", "root-admission-sha256"]:
        parser.add_argument("--" + name, required=True)
    args = parser.parse_args()
    started = time.monotonic()
    plan_bytes = pathlib.Path(args.plan).read_bytes()
    admission_bytes = pathlib.Path(args.root_admission).read_bytes()
    assert hashlib.sha256(plan_bytes).hexdigest() == args.plan_sha256, "plan-hash"
    assert hashlib.sha256(admission_bytes).hexdigest() == args.root_admission_sha256, "root-admission-hash"
    plan = json.loads(plan_bytes)
    admission = json.loads(admission_bytes)
    assert admission["schema"] == "walkthu-native-android-smoke-root-admission/v1"
    assert admission["plan_sha256"] == args.plan_sha256 and admission["upstream_artifact_audit_passed"] is True
    assert admission["native_library_sha256"] == plan["library"]["sha256"]
    assert admission["receipt_sha256"] == plan["build_receipt"]["sha256"]
    assert admission["terminal_sha256"] == plan["build_terminal"]["sha256"]
    assert admission["notices_actual_link_reconciled"] is True
    assert admission["v2_notices_actual_closure_reviewed"] is True
    assert admission["v2_library_sha256"] == plan["v2_library"]["sha256"]
    assert admission["v2_receipt_sha256"] == plan["v2_receipt"]["sha256"]
    assert admission["v2_facade_sha256"] == plan["v2_facade"]["sha256"]
    assert admission["standalone_first_load_only"] is False
    assert plan["production_v2_gate_or_registry_modified"] is False
    assert plan["schema"] == "walkthu-production-V2-Service-smoke-build/v1"
    assert admission["Level1_proof_sha256"] == plan["level1_proof_sha256"]
    assert admission["production_Service_Level2_only"] is True
    assert admit(plan["level1_binding"], plan["level1_expected"]) == plan["level1_proof_sha256"]
    out = pathlib.Path(plan["output_root"])
    out.mkdir(mode=0o700, parents=True, exist_ok=False)
    bounds = plan["proposed_bounds"]
    groups = []
    current = None
    tracked = {}
    receipt = {"schema": "walkthu-native-android-smoke-build-receipt/v1", "status": "failed",
               "plan_sha256": args.plan_sha256, "phases": [], "android_executed": False,
               "native_library_loaded": False, "hardware_qualified": False, "native_qualified": False}
    pins = plan["inputs"] + plan["case_inputs"] + plan["notices"] + plan["upstream_evidence"] + [plan[k] for k in ["library", "runtime", "case", "build_receipt", "build_terminal"]]
    def verify(final=False):
        assert pathlib.Path(args.plan).read_bytes() == plan_bytes, "exact-used-plan-bytes-changed"
        assert pathlib.Path(args.root_admission).read_bytes() == admission_bytes, "exact-used-admission-bytes-changed"
        for item in pins:
            path = pathlib.Path(item["path"])
            assert str(path.resolve(strict=True)) == item["realpath"] and path.stat().st_size == item["bytes"] and digest(path) == item["sha256"], "source-pin"
            guard(final)
    def owned():
        all_processes = {}
        for entry in pathlib.Path("/proc").iterdir():
            if not entry.name.isdecimal(): continue
            try:
                raw = (entry / "stat").read_text()
                fields = raw[raw.rfind(")") + 2:].split()
                all_processes[int(entry.name)] = {"state": fields[0], "parent": int(fields[1]), "group": int(fields[2]),
                                                    "start": fields[19], "rss": int(fields[21]) * os.sysconf("SC_PAGE_SIZE")}
            except FileNotFoundError: continue
        selected = {pid: data for pid, data in all_processes.items() if (pid in tracked and tracked[pid] == data["start"])
                    or data["parent"] == os.getpid() or data["group"] in groups}
        changed = True
        while changed:
            changed = False
            for pid, data in all_processes.items():
                if pid not in selected and data["parent"] in selected:
                    selected[pid] = data; changed = True
        for pid, data in selected.items(): tracked[pid] = data["start"]
        return selected
    def resource_state():
        root = pathlib.Path("/sys/fs/cgroup")
        stat = dict(line.split() for line in (root / "memory.stat").read_text().splitlines())
        events = dict(line.split() for line in (root / "memory.events").read_text().splitlines())
        return {"memory_bytes": sum(int(stat[k]) for k in ["anon", "shmem", "kernel"]),
                "oom": int(events["oom"]), "oom_kill": int(events["oom_kill"])}
    initial = resource_state()
    def guard(final=False):
        state = resource_state()
        assert state["memory_bytes"] < 15 * 1024 ** 3 and state["oom"] == initial["oom"] and state["oom_kill"] == initial["oom_kill"], "memory-oom-guard"
        assert shutil.disk_usage("/workspace").free >= bounds["overlay_reserve_bytes"], "overlay-reserve"
        assert shutil.disk_usage("/tmp").free >= bounds["tmp_reserve_bytes"], "tmp-reserve"
        assert sum(p.stat().st_size for p in out.rglob("*") if p.is_file()) <= bounds["output_bytes"], "output-cap"
        self_rss = int(pathlib.Path('/proc/self/statm').read_text().split()[1]) * os.sysconf('SC_PAGE_SIZE')
        assert self_rss + sum(p["rss"] for p in owned().values()) <= bounds["owned_rss_bytes"], "owned-rss-guard"
        assert time.monotonic() - started < bounds["whole_s" if final else "work_s"], "whole-or-work-time"
    def command(label, argv, cap):
        nonlocal current
        guard()
        phase = {"label": label, "status": "started", "argv": argv}
        receipt["phases"].append(phase)
        at = time.monotonic()
        with (out / (label + ".stdout")).open("wb") as stdout, (out / (label + ".stderr")).open("wb") as stderr:
            current = subprocess.Popen(argv, stdout=stdout, stderr=stderr, start_new_session=True,
                                       env={**os.environ, "JAVA_HOME": plan["jdk"], "TMPDIR": str(out / "tmp")})
            groups.append(current.pid)
            while current.poll() is None:
                guard()
                assert time.monotonic() - at < cap, "child-cap:" + label
                time.sleep(.5)
            phase.update(exit_code=current.returncode, wall_s=time.monotonic() - at)
            assert phase["wall_s"] < cap, "child-completion-observed-late:" + label
            code = current.returncode
            current = None
            assert code == 0, "child-failed:" + label
            phase["status"] = "passed"
    def interrupted(signum, _):
        raise RuntimeError("outer-signal:" + str(signum))
    signal.signal(signal.SIGTERM, interrupted)
    signal.signal(signal.SIGINT, interrupted)
    try:
        assert ctypes.CDLL(None, use_errno=True).prctl(36, 1, 0, 0, 0) == 0, "subreaper-unavailable"
        assert initial["oom"] == 0 and initial["oom_kill"] == 0
        # Forecast is an admission estimate, not an aggregate hard reservation.
        assert initial["memory_bytes"] + bounds["owned_rss_bytes"] + admission["other_reserved_bytes"] < 15 * 1024 ** 3
        os.sched_setaffinity(0, {admission["cpu"]})
        verify()
        for name in ["tmp", "assets", "java", "kotlin", "dex"]:
            (out / name).mkdir()
        case = json.loads(pathlib.Path(plan["case"]["path"]).read_text())
        declaration = json.loads(pathlib.Path(case["model"]["declaration"]["path"]).read_text())
        provenance = {"schema": "walkthu-android-public8-source-provenance/v1", "sourceKind": case["derivation"]["source_kind"],
                      "caseSha256": plan["case"]["sha256"], "clockBasis": case["derivation"]["clock_basis"],
                      "rawToGrid": case["derivation"]["raw_to_grid_identity"], "derivationSha256": case["derivation"]["evidence"]["sha256"],
                      "phoneAcquisition": False, "clockMappingQualified": False, "hardwareQualified": False}
        def b64(path):
            return base64.b64encode(pathlib.Path(path).read_bytes()).decode("ascii")
        create = {"calibrationBase64": b64(case["model"]["calibration"]["path"]), "configBase64": b64(case["model"]["config"]["path"]),
                  "declaration": declaration, "sourceProvenance": provenance}
        scope = dict(zip(["sourceClock", "clockEpoch", "frameEpoch"], [declaration[k] for k in ["source_clock", "clock_epoch", "frame_epoch"]]))
        def grid(records):
            return {"pairedGridSourceNs": [r[0] for r in records], "accelGyro": [v for r in records for v in r[1:]]}
        frames = []
        for index, frame in enumerate(case["frames"]):
            assert frame["ordinal"] == index and frame["source_valid"] is True
            assert len(frame["pump_batches"]) == 1 and len(frame["pump_batches"][0]) == 1
            submit = {**scope, **grid(frame["paired_grid"]), "sourceNs": frame["source_ns"], "ordinal": str(frame["ordinal"]),
                      "width": frame["width"], "height": frame["height"], "rowStride": frame["row_stride"],
                      "grayBase64": b64(frame["gray"]["path"]), "captureId": frame["capture_id"], "sourceValid": True, "sourceProvenance": provenance}
            pump = {**scope, **grid(frame["pump_batches"][0]), "sourceProvenance": provenance}
            frames.append({"submit": submit, "pump": pump, "expected": {"target_ns": frame["source_ns"], "capture_id": frame["capture_id"],
                           "consumed_imu_ns": frame["pump_batches"][0][0][0]}})
        assert len(frames) == 8
        save(out / "assets/smoke-case.json", {"schema": "walkthu-android-public8-smoke/v1", "case_sha256": plan["case"]["sha256"], "create": create, "frames": frames})
        for item in plan["notices"]:
            relative = pathlib.Path(item["path"]).relative_to(plan["notice_root"])
            target = out / "assets/notices" / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(item["path"], target)
        shutil.copyfile(pathlib.Path(plan["own_root"]) / "PUBLIC-CASE-NOTICE.md", out / "assets/PUBLIC-CASE-NOTICE.md")
        for item in plan['kotlin_notices']:
            target = out / 'assets/kotlin-notices' / pathlib.Path(item['path']).name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(item['path'], target)
        for item in plan["v2_source_evidence"]:
            target = out / "assets/v2-source-evidence" / pathlib.Path(item["path"]).name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(item["path"], target)
        shutil.copyfile(pathlib.Path(plan["own_root"]) / "V2-SOURCE-NOTICE.md", out / "assets/V2-SOURCE-NOTICE.md")
        shutil.copyfile(plan["level1_binding"]["proof"]["path"], out / "assets/level1-proof.json")
        constants = out / "BuildConfig.java"
        constants.write_text('package expo.modules.walkthunativebasalt; public final class BuildConfig {' + ''.join(
            'public static final String ' + key + '="' + value + '";' for key, value in {
                "NATIVE_BASALT_ARM64_SHA256": "", "NATIVE_BASALT_X86_64_SHA256": plan["library"]["sha256"],
                "NATIVE_BASALT_SOURCE_RECEIPT_SHA256": plan["build_receipt"]["sha256"],
                "NATIVE_BASALT_V2_ARM64_SHA256": "",
                "NATIVE_BASALT_V2_X86_64_SHA256": plan["v2_library"]["sha256"],
                "NATIVE_BASALT_V2_SOURCE_RECEIPT_SHA256": plan["v2_receipt"]["sha256"],
                "NATIVE_BASALT_V2_RUNTIME_PROOF_SHA256": plan["level1_proof_sha256"],
                "SMOKE_V2_LIBRARY_SHA256": plan["v2_library"]["sha256"],
                "SMOKE_V2_RECEIPT_SHA256": plan["v2_receipt"]["sha256"],
                "SMOKE_V2_FACADE_SHA256": plan["v2_facade"]["sha256"],
                "SMOKE_RUNTIME_SHA256": plan["runtime"]["sha256"],
                "SMOKE_CASE_SHA256": plan["case"]["sha256"]}.items()) + '}')
        jdk = pathlib.Path(plan["jdk"]); tools = pathlib.Path(plan["build_tools"])
        command("javac", [str(jdk / "bin/javac"), "-J-Xmx256m", "-source", "17", "-target", "17", "-d", str(out / "java"),
                          str(pathlib.Path(plan["source_root"]) / "org/walkthu/nativebasalt/NativeBatch.java"), plan["v2_facade"]["path"], str(constants)], 25)
        kotlin_sources = [p["path"] for p in plan["inputs"] if p["path"].endswith(".kt")]
        command("kotlin", [str(jdk / "bin/java"), "-Xmx768m", "-cp", plan["compiler_cp"], "org.jetbrains.kotlin.cli.jvm.K2JVMCompiler",
                           "-jvm-target", "17", "-no-stdlib", "-no-reflect", "-classpath", plan["stdlib"] + ":" + plan["android_jar"] + ":" + str(out / "java"),
                           "-d", str(out / "kotlin")] + kotlin_sources, 90)
        classes = out / "classes.jar"
        with zipfile.ZipFile(classes, "x", compression=zipfile.ZIP_DEFLATED) as archive:
            for directory in [out / "java", out / "kotlin"]:
                for file in sorted(directory.rglob("*")):
                    if file.is_file(): archive.write(file, str(file.relative_to(directory)))
        command("d8", [str(jdk / "bin/java"), "-Xmx768m", "-cp", str(tools / "lib/d8.jar"), "com.android.tools.r8.D8", "--min-api", "28",
                       "--lib", plan["android_jar"], "--output", str(out / "dex"), str(classes), plan["stdlib"]], 150)
        base = out / "base.apk"
        command("aapt", [str(tools / "aapt2"), "link", "-I", plan["android_jar"], "--manifest", str(pathlib.Path(plan["own_root"]) / "AndroidManifest.xml"),
                         "-A", str(out / "assets"), "-o", str(base)], 15)
        with zipfile.ZipFile(base, "a", compression=zipfile.ZIP_DEFLATED) as archive:
            for dex in sorted((out / "dex").glob("classes*.dex")): archive.write(dex, dex.name)
            archive.write(plan["library"]["path"], "lib/x86_64/libwalkthu_basalt_jni.so")
            archive.write(plan["runtime"]["path"], "lib/x86_64/libc++_shared.so")
            archive.write(plan["v2_library"]["path"], "lib/x86_64/libwalkthu_basalt_batch_v2.so")
        command("align", [str(tools / "zipalign"), "-f", "4", str(base), str(out / "aligned.apk")], 10)
        command("debug-key", [str(jdk / "bin/keytool"), "-genkeypair", "-keystore", str(out / "debug.keystore"), "-storetype", "JKS", "-storepass", "android",
                              "-keypass", "android", "-alias", "cloud-smoke", "-keyalg", "RSA", "-keysize", "2048", "-validity", "30", "-dname", "CN=Walkthu cloud smoke"], 20)
        signer = [str(jdk / "bin/java"), "-Xmx256m", "-jar", str(tools / "lib/apksigner.jar")]
        command("sign", signer + ["sign", "--ks", str(out / "debug.keystore"), "--ks-pass", "pass:android", "--key-pass", "pass:android", "--ks-key-alias", "cloud-smoke",
                                   "--out", str(out / "smoke.apk"), str(out / "aligned.apk")], 20)
        command("signature", signer + ["verify", "--verbose", "--print-certs", str(out / "smoke.apk")], 10)
        command("badging", [str(tools / "aapt2"), "dump", "badging", str(out / "smoke.apk")], 10)
        command("manifest", [str(tools / "aapt2"), "dump", "xmltree", str(out / "smoke.apk"), "--file", "AndroidManifest.xml"], 10)
        badging = (out / "badging.stdout").read_text()
        assert "package: name='org.walkthu.basalt.v2servicesmoke'" in badging, "actual-compiled-package"
        manifest = (out / "manifest.stdout").read_text()
        assert manifest.count("E: instrumentation") == 1, "actual-two-instrumentations"
        for component in ["expo.modules.walkthunativebasalt.ServiceV2Smoke", "expo.modules.walkthunativebasalt.NativeBasaltServiceV2"]:
            assert component in manifest, "actual-compiled-component"
        assert ":walkthu_vio_witness_v2" in manifest, "actual-private-V2-process"
        with zipfile.ZipFile(out / "smoke.apk") as archive:
            assert hashlib.sha256(archive.read("assets/level1-proof.json")).hexdigest() == plan["level1_proof_sha256"], "packaged-genuine-Level1-proof"
            for name, item in [("libwalkthu_basalt_jni.so", plan["library"]), ("libc++_shared.so", plan["runtime"]), ("libwalkthu_basalt_batch_v2.so", plan["v2_library"])]:
                assert hashlib.sha256(archive.read("lib/x86_64/" + name)).hexdigest() == item["sha256"], "packaged-library-identity"
            assert archive.testzip() is None and "classes.dex" in archive.namelist()
            assert len(archive.namelist()) == len(set(archive.namelist())), 'duplicate-APK-entry'
            for item in plan['notices']:
                member = 'assets/notices/' + pathlib.Path(item['path']).relative_to(plan['notice_root']).as_posix()
                assert hashlib.sha256(archive.read(member)).hexdigest() == item['sha256'], 'packaged-native-notice-identity'
            for item in plan['kotlin_notices']:
                member = 'assets/kotlin-notices/' + pathlib.Path(item['path']).name
                assert hashlib.sha256(archive.read(member)).hexdigest() == item['sha256'], 'packaged-Kotlin-notice-identity'
            assert hashlib.sha256(archive.read('assets/PUBLIC-CASE-NOTICE.md')).hexdigest() == digest(pathlib.Path(plan['own_root']) / 'PUBLIC-CASE-NOTICE.md')
            for item in plan["v2_source_evidence"]:
                member = "assets/v2-source-evidence/" + pathlib.Path(item["path"]).name
                assert hashlib.sha256(archive.read(member)).hexdigest() == item["sha256"], "packaged-v2-source-evidence"
            assert hashlib.sha256(archive.read("assets/V2-SOURCE-NOTICE.md")).hexdigest() == digest(pathlib.Path(plan["own_root"]) / "V2-SOURCE-NOTICE.md")
            save(out / 'apk-inspection.json', {'schema': 'walkthu-native-smoke-APK-inspection/v1',
                'apk_sha256': digest(out / 'smoke.apk'), 'native_library_sha256': plan['library']['sha256'],
                'runtime_sha256': plan['runtime']['sha256'], 'case_sha256': plan['case']['sha256'],
                'v2_library_sha256': plan['v2_library']['sha256'], 'v2_facade_sha256': plan['v2_facade']['sha256'],
                'v2_source_receipt_sha256': plan['v2_receipt']['sha256'],
                'package': 'org.walkthu.basalt.v2servicesmoke', 'separate_instrumentations': ['ServiceV2Smoke'],
                'Level1_proof_sha256': plan['level1_proof_sha256'],
                'production_Service_Level2_executed': False,
                'production_v2_gate_or_registry_modified': False,
                'all_notice_bytes_match': True, 'Android_executed': False,
                'entries': [{'path': info.filename, 'bytes': info.file_size, 'compressed_bytes': info.compress_size,
                             'sha256': hashlib.sha256(archive.read(info.filename)).hexdigest()} for info in archive.infolist()]})
        verify(final=True)
        assert admit(plan["level1_binding"], plan["level1_expected"]) == plan["level1_proof_sha256"]
        receipt.update(status="passed-build-only", apk_sha256=digest(out / "smoke.apk"), apk_bytes=(out / "smoke.apk").stat().st_size,
                       library_sha256=plan["library"]["sha256"], runtime_sha256=plan["runtime"]["sha256"], case_sha256=plan["case"]["sha256"], source_pre_post_held=True)
    except BaseException as error:
        receipt["error"] = str(error)[:160]
    finally:
        if current is not None:
            for sig in [signal.SIGTERM, signal.SIGKILL]:
                try: os.killpg(current.pid, sig)
                except ProcessLookupError: pass
                try: current.wait(timeout=2)
                except subprocess.TimeoutExpired: pass
        for sig in [signal.SIGTERM, signal.SIGKILL]:
            for pid, data in owned().items():
                if data["state"] != "Z":
                    try: os.kill(pid, sig)
                    except ProcessLookupError: pass
            until = time.monotonic() + 2
            while time.monotonic() < until:
                try:
                    while True:
                        pid, _ = os.waitpid(-1, os.WNOHANG)
                        if pid == 0: break
                except ChildProcessError: pass
                if not owned(): break
                time.sleep(.05)
        absence = {}
        for group in groups:
            try: os.killpg(group, 0); absence[str(group)] = False
            except ProcessLookupError: absence[str(group)] = True
        receipt["group_absence"] = absence
        receipt["remaining_owned"] = [{"pid": pid, "start": data["start"], "state": data["state"]} for pid, data in owned().items()]
        if receipt["remaining_owned"] or not all(absence.values()): receipt["status"] = "failed"
        receipt["wall_s_lower_bound"] = time.monotonic() - started
        try: verify(final=True)
        except BaseException as error: receipt.update(status="failed", final_source_error=str(error)[:160])
        try: guard(final=True)
        except BaseException as error: receipt.update(status="failed", final_error=str(error)[:160])
        save(out / "receipt.json", receipt)
        print(json.dumps({"status": receipt["status"], "receipt": str(out / "receipt.json"), "actual_exit0_required": True}), flush=True)
    try: guard(final=True)
    except BaseException: return 1
    return 0 if receipt["status"] == "passed-build-only" else 1


if __name__ == "__main__":
    raise SystemExit(main())
