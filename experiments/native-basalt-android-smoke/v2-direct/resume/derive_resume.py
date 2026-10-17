#!/usr/bin/env python3
"""MIT. Derive a NEW finish-only builder from the exact reviewed dual builder.

Never launches tools. Original source, failed output and sealed plans stay intact.
"""
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
BASE_SHA = 'b3783a1db329db78f95455c3c529d270115ac785e22a01cc2cc587b1c726e591'


def derive(raw):
    if hashlib.sha256(raw).hexdigest() != BASE_SHA:
        raise ValueError('exact-original-dual-builder-required')
    text = raw.decode()
    changes = []
    def replace(old, new):
        nonlocal text
        if text.count(old) != 1:
            raise ValueError('one-exact-resume-source-anchor')
        text = text.replace(old, new); changes.append({'old': old, 'new': new})
    replace('Build a NEW combined ABI1 Service + standalone JNIv2 smoke APK', 'Finish D8/packaging ONLY for exact already-compiled dual smoke classes')
    replace('def main():\n', '''def record_observed_completion(phase, code, observed_wall_s, cap):
    phase.update(exit_code=code, wall_s=observed_wall_s, status="returned")
    assert observed_wall_s < cap, "observed-child-cap:" + phase["label"]


def main():
''')
    replace('assert plan["production_v2_gate_or_registry_modified"] is False', '''assert plan["production_v2_gate_or_registry_modified"] is False
    assert admission["resume_only"] is True
    assert admission["compiled_classes_sha256"] == plan["compiled_classes"]["sha256"]
    assert admission["predecessor_failure_receipt_sha256"] == plan["predecessor_failure_receipt"]["sha256"]''')
    replace('for name in ["tmp", "assets", "java", "kotlin", "dex"]:', 'for name in ["tmp", "assets", "dex"]:')
    start = '        case = json.loads(pathlib.Path(plan["case"]["path"]).read_text())\n'
    end = '        base = out / "base.apk"\n'
    if text.count(start) != 1 or text.count(end) != 1:
        raise ValueError('exact-compile-preparation-block-required')
    before, rest = text.split(start)
    removed, after = rest.split(end)
    replacement = '''        predecessor_raw = pathlib.Path(plan["predecessor_failure_receipt"]["path"]).read_bytes()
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
'''
    text = before + replacement + end + after
    changes.append({'removed_compile_block_sha256': hashlib.sha256(removed.encode()).hexdigest(), 'replacement': replacement})
    replace('            groups.append(current.pid)', '''            groups.append(current.pid)
            raw_stat = pathlib.Path("/proc", str(current.pid), "stat").read_text()
            fields = raw_stat[raw_stat.rfind(")") + 2:].split()
            phase.update(pid=current.pid, process_group=int(fields[2]), start_ticks=fields[19],
                         observation_scope="sampled owned-process ledger; not a hardRSS quota", peak_sampled_owned_rss_bytes=0)''')
    replace('                assert time.monotonic() - at < cap, "child-cap:" + label', '''                observation = owned()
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
                    raise TimeoutError("child-cap:" + label)''')
    replace('            phase.update(exit_code=current.returncode, wall_s=time.monotonic() - at)',
            '            record_observed_completion(phase, current.returncode, time.monotonic() - at, cap)')
    replace('                try: current.wait(timeout=2)', '''                try:
                    current.wait(timeout=2)
                    receipt["phases"][-1]["cleanup_observed_returncode"] = current.returncode''')
    replace('        try: verify(final=True)', '''        try:
            verify(final=True)
            receipt["post_source_guard_returned"] = True''')
    return text.encode(), changes


def main():
    raw, changes = derive((HERE.parent / 'build_dual.py').read_bytes())
    with (HERE / 'finish_dual.py').open('xb') as output:
        output.write(raw)
    (HERE / 'derivation.json').write_text(json.dumps({'schema': 'walkthu-dual-finish-source-derivation/v1',
        'base_sha256': BASE_SHA, 'derived_sha256': hashlib.sha256(raw).hexdigest(),
        'changes': changes, 'compiler_or_Android_executed': False}, sort_keys=True, indent=2) + '\n')


if __name__ == '__main__':
    main()
