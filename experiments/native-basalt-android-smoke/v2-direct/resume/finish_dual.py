#!/usr/bin/env python3
"""MIT. Finish D8/packaging ONLY for exact already-compiled dual smoke classes; does not install or run it.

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


def digest(path):
    with pathlib.Path(path).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def save(path, value):
    path.write_text(json.dumps(value, sort_keys=True, indent=2, allow_nan=False) + "\n")


def record_observed_completion(phase, code, observed_wall_s, cap):
    phase.update(exit_code=code, wall_s=observed_wall_s, status="returned")
    assert observed_wall_s < cap, "observed-child-cap:" + phase["label"]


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
    assert admission["standalone_first_load_only"] is True
    assert plan["production_v2_gate_or_registry_modified"] is False
    assert admission["resume_only"] is True
    assert admission["compiled_classes_sha256"] == plan["compiled_classes"]["sha256"]
    assert admission["predecessor_failure_receipt_sha256"] == plan["predecessor_failure_receipt"]["sha256"]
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
            raw_stat = pathlib.Path("/proc", str(current.pid), "stat").read_text()
            fields = raw_stat[raw_stat.rfind(")") + 2:].split()
            phase.update(pid=current.pid, process_group=int(fields[2]), start_ticks=fields[19],
                         observation_scope="sampled owned-process ledger; not a hardRSS quota", peak_sampled_owned_rss_bytes=0)
            while current.poll() is None:
                guard()
                observation = owned()
                self_rss = int(pathlib.Path("/proc/self/statm").read_text().split()[1]) * os.sysconf("SC_PAGE_SIZE")
                sampled_rss = self_rss + sum(p["rss"] for p in observation.values())
                phase["peak_sampled_owned_rss_bytes"] = max(phase["peak_sampled_owned_rss_bytes"], sampled_rss)
                phase["latest_process_sample"] = {"elapsed_s": time.monotonic() - at, "shared": resource_state(),
                    "owned": [{"pid": pid, **data} for pid, data in observation.items()]}
                if time.monotonic() - phase.get("last_progress_save_s", 0) >= 2:
                    phase["last_progress_save_s"] = time.monotonic()
                    save(out / "progress.json", {"schema": "walkthu-dual-finish-progress/v1", "status": "running-not-terminal-proof",
                        "plan_sha256": args.plan_sha256, "phases": receipt["phases"], "elapsed_s_lower_bound": time.monotonic() - started})
                if time.monotonic() - at >= cap:
                    phase.update(status="failed-cap", declared_cap_s=cap, elapsed_s_at_cap=time.monotonic() - at)
                    raise TimeoutError("child-cap:" + label)
                time.sleep(.5)
            record_observed_completion(phase, current.returncode, time.monotonic() - at, cap)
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
        for name in ["tmp", "assets", "dex"]:
            (out / name).mkdir()
        predecessor_raw = pathlib.Path(plan["predecessor_failure_receipt"]["path"]).read_bytes()
        assert hashlib.sha256(predecessor_raw).hexdigest() == plan["predecessor_failure_receipt"]["sha256"]
        predecessor = json.loads(predecessor_raw)
        assert predecessor["status"] == "failed" and predecessor["error"] == "child-cap:d8"
        assert predecessor["remaining_owned"] == [] and all(predecessor["group_absence"].values())
        assert predecessor.get("final_source_error") is None
        assert [(p["label"], p.get("exit_code")) for p in predecessor["phases"][:2]] == [("javac", 0), ("kotlin", 0)]
        assert predecessor["plan_sha256"] == plan["predecessor_plan_sha256"]
        receipt["resume_predecessor"] = {"failed_receipt_sha256": plan["predecessor_failure_receipt"]["sha256"],
            "compiled_classes_sha256": plan["compiled_classes"]["sha256"],
            "javac_or_Kotlin_repeated": False, "original_D8_70s_cap_failure_preserved": True}
        for item in plan["resume_assets"]:
            relative = pathlib.PurePosixPath(item["asset_relative"])
            assert not relative.is_absolute() and ".." not in relative.parts
            target = out / "assets" / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(item["path"], target)
        classes = out / "classes.jar"
        shutil.copyfile(plan["compiled_classes"]["path"], classes)
        assert digest(classes) == plan["compiled_classes"]["sha256"]
        jdk = pathlib.Path(plan["jdk"]); tools = pathlib.Path(plan["build_tools"])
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
        assert "package: name='org.walkthu.basalt.dualsmoke'" in badging, "actual-compiled-package"
        manifest = (out / "manifest.stdout").read_text()
        assert manifest.count("E: instrumentation") == 2, "actual-two-instrumentations"
        for component in ["expo.modules.walkthunativebasalt.CloudSmoke", "expo.modules.walkthunativebasalt.DirectV2Smoke", "expo.modules.walkthunativebasalt.NativeBasaltService"]:
            assert component in manifest, "actual-compiled-component"
        with zipfile.ZipFile(out / "smoke.apk") as archive:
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
                'package': 'org.walkthu.basalt.dualsmoke', 'separate_instrumentations': ['CloudSmoke', 'DirectV2Smoke'],
                'production_v2_gate_or_registry_modified': False,
                'all_notice_bytes_match': True, 'Android_executed': False,
                'entries': [{'path': info.filename, 'bytes': info.file_size, 'compressed_bytes': info.compress_size,
                             'sha256': hashlib.sha256(archive.read(info.filename)).hexdigest()} for info in archive.infolist()]})
        verify(final=True)
        receipt.update(status="passed-build-only", apk_sha256=digest(out / "smoke.apk"), apk_bytes=(out / "smoke.apk").stat().st_size,
                       library_sha256=plan["library"]["sha256"], runtime_sha256=plan["runtime"]["sha256"], case_sha256=plan["case"]["sha256"], source_pre_post_held=True)
    except BaseException as error:
        receipt["error"] = str(error)[:160]
    finally:
        if current is not None:
            for sig in [signal.SIGTERM, signal.SIGKILL]:
                try: os.killpg(current.pid, sig)
                except ProcessLookupError: pass
                try:
                    current.wait(timeout=2)
                    receipt["phases"][-1]["cleanup_observed_returncode"] = current.returncode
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
        try:
            verify(final=True)
            receipt["post_source_guard_returned"] = True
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
