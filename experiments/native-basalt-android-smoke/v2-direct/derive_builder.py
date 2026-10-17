#!/usr/bin/env python3
"""MIT. Source-only exact anchored derivation; never compile, load or run Android."""
import hashlib
from pathlib import Path
import json

HERE = Path(__file__).resolve().parent
BASE_SHA = '30324c0c73c11713f7e84741b848fe146bb4f70f8a0def1f76eedbd11a53c9c8'


def derive(raw):
    if hashlib.sha256(raw).hexdigest() != BASE_SHA:
        raise ValueError('exact-reviewed-base-builder-required')
    text = raw.decode('utf-8')
    changes = []
    def replace(old, new):
        nonlocal text
        if text.count(old) != 1:
            raise ValueError('exact-single-source-anchor-required')
        text = text.replace(old, new)
        changes.append({'original': old, 'replacement': new})
    replace('Build a small cached Android ABI1 smoke APK', 'Build a NEW combined ABI1 Service + standalone JNIv2 smoke APK')
    replace('assert admission["notices_actual_link_reconciled"] is True', '''assert admission["notices_actual_link_reconciled"] is True
    assert admission["v2_notices_actual_closure_reviewed"] is True
    assert admission["v2_library_sha256"] == plan["v2_library"]["sha256"]
    assert admission["v2_receipt_sha256"] == plan["v2_receipt"]["sha256"]
    assert admission["v2_facade_sha256"] == plan["v2_facade"]["sha256"]
    assert admission["standalone_first_load_only"] is True
    assert plan["production_v2_gate_or_registry_modified"] is False''')
    replace('"NATIVE_BASALT_SOURCE_RECEIPT_SHA256": plan["build_receipt"]["sha256"]', '''"NATIVE_BASALT_SOURCE_RECEIPT_SHA256": plan["build_receipt"]["sha256"],
                "SMOKE_V2_LIBRARY_SHA256": plan["v2_library"]["sha256"],
                "SMOKE_V2_RECEIPT_SHA256": plan["v2_receipt"]["sha256"],
                "SMOKE_V2_FACADE_SHA256": plan["v2_facade"]["sha256"],
                "SMOKE_RUNTIME_SHA256": plan["runtime"]["sha256"],
                "SMOKE_CASE_SHA256": plan["case"]["sha256"]''')
    replace('str(pathlib.Path(plan["source_root"]) / "org/walkthu/nativebasalt/NativeBatch.java"), str(constants)',
            'str(pathlib.Path(plan["source_root"]) / "org/walkthu/nativebasalt/NativeBatch.java"), plan["v2_facade"]["path"], str(constants)')
    replace('        constants = out / "BuildConfig.java"', '''        for item in plan["v2_source_evidence"]:
            target = out / "assets/v2-source-evidence" / pathlib.Path(item["path"]).name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(item["path"], target)
        shutil.copyfile(pathlib.Path(plan["own_root"]) / "V2-SOURCE-NOTICE.md", out / "assets/V2-SOURCE-NOTICE.md")
        constants = out / "BuildConfig.java"''')
    replace('            archive.write(plan["runtime"]["path"], "lib/x86_64/libc++_shared.so")', '''            archive.write(plan["runtime"]["path"], "lib/x86_64/libc++_shared.so")
            archive.write(plan["v2_library"]["path"], "lib/x86_64/libwalkthu_basalt_batch_v2.so")''')
    replace('[("libwalkthu_basalt_jni.so", plan["library"]), ("libc++_shared.so", plan["runtime"])]',
            '[("libwalkthu_basalt_jni.so", plan["library"]), ("libc++_shared.so", plan["runtime"]), ("libwalkthu_basalt_batch_v2.so", plan["v2_library"])]')
    replace('        with zipfile.ZipFile(out / "smoke.apk") as archive:', '''        command("manifest", [str(tools / "aapt2"), "dump", "xmltree", str(out / "smoke.apk"), "--file", "AndroidManifest.xml"], 10)
        badging = (out / "badging.stdout").read_text()
        assert "package: name='org.walkthu.basalt.dualsmoke'" in badging, "actual-compiled-package"
        manifest = (out / "manifest.stdout").read_text()
        assert manifest.count("E: instrumentation") == 2, "actual-two-instrumentations"
        for component in ["expo.modules.walkthunativebasalt.CloudSmoke", "expo.modules.walkthunativebasalt.DirectV2Smoke", "expo.modules.walkthunativebasalt.NativeBasaltService"]:
            assert component in manifest, "actual-compiled-component"
        with zipfile.ZipFile(out / "smoke.apk") as archive:''')
    replace("            save(out / 'apk-inspection.json',", '''            for item in plan["v2_source_evidence"]:
                member = "assets/v2-source-evidence/" + pathlib.Path(item["path"]).name
                assert hashlib.sha256(archive.read(member)).hexdigest() == item["sha256"], "packaged-v2-source-evidence"
            assert hashlib.sha256(archive.read("assets/V2-SOURCE-NOTICE.md")).hexdigest() == digest(pathlib.Path(plan["own_root"]) / "V2-SOURCE-NOTICE.md")
            save(out / 'apk-inspection.json',''')
    replace("'runtime_sha256': plan['runtime']['sha256'], 'case_sha256': plan['case']['sha256'],", ''''runtime_sha256': plan['runtime']['sha256'], 'case_sha256': plan['case']['sha256'],
                'v2_library_sha256': plan['v2_library']['sha256'], 'v2_facade_sha256': plan['v2_facade']['sha256'],
                'v2_source_receipt_sha256': plan['v2_receipt']['sha256'],
                'package': 'org.walkthu.basalt.dualsmoke', 'separate_instrumentations': ['CloudSmoke', 'DirectV2Smoke'],
                'production_v2_gate_or_registry_modified': False,''')
    return text.encode(), changes


def main():
    raw = (HERE.parent / 'build.py').read_bytes()
    result, changes = derive(raw)
    with (HERE / 'build_dual.py').open('xb') as output:
        output.write(result)
    (HERE / 'builder-derivation.json').write_text(json.dumps({'schema': 'walkthu-dual-builder-source-derivation/v1',
        'base_sha256': BASE_SHA, 'derived_sha256': hashlib.sha256(result).hexdigest(),
        'changes': changes, 'compiler_or_Android_executed': False}, sort_keys=True, indent=2) + '\n')


if __name__ == '__main__':
    main()
