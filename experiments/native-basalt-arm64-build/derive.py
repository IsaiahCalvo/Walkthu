"""MIT. Reversible full22-TU Android ARM64 port; no compiler/target execution."""
import argparse
import hashlib
import json
from pathlib import Path


BUILD_EDITS = [
    ('org_walkthu_nativebasalt_NativeBatch.h', 'org_walkthu_nativebasalt_NativeBatchV2.h'),
    ('Java_org_walkthu_nativebasalt_NativeBatch_', 'Java_org_walkthu_nativebasalt_NativeBatchV2_'),
    ('--target=x86_64-none-linux-android24', '--target=aarch64-none-linux-android24'),
    ('libwalkthu_basalt_jni.so', 'libwalkthu_basalt_batch_v2.so'),
    ("!=(3,62)", "!=(3,183)"),
    ('shared-runtime-must-be-x86_64-ELF64', 'shared-runtime-must-be-AArch64-ELF64'),
    ('ELF64_x86_64_shared_header_checked', 'ELF64_AArch64_shared_header_checked'),
    ('passed-NDK-x86_64-build-and-static-ELF-inspection-only', 'passed-NDK-arm64-v2-build-and-static-ELF-inspection-only'),
    ("    closure_guard(union);r['status']='passed-NDK-arm64-v2-build-and-static-ELF-inspection-only'",
     "    closure_guard(union)\n    manifest={'schema':'walkthu-native-basalt-arm64-source-build-artifact/v1','abi':'arm64-v8a','target':'aarch64-none-linux-android24','library_name':'libwalkthu_basalt_batch_v2.so','ELF':r['ELF'],'shared_runtime':r['separately_required_packaged_shared_runtime'],'objects':r['actual_compiler_depfiles'],'source_header_union_sha256':hashlib.sha256(json.dumps(union,sort_keys=True,separators=(',',':')).encode()).hexdigest(),'fresh_objects':22,'fresh_math_objects':14,'reused_objects':0,'Android_executed':False,'loaded':False,'native_qualified':False,'physical_accuracy':None}\n    manifest_path=OUT/'artifact-manifest.json';manifest_path.write_text(json.dumps(manifest,indent=2)+'\\n');r['artifact_manifest']=pin(manifest_path)\n    r['status']='passed-NDK-arm64-v2-build-and-static-ELF-inspection-only'"),
]

RUN_EDITS = [
    ("assert str(Path(sys.executable).resolve())==plan['python']", "assert plan.get('released') is True;assert str(Path(sys.executable).resolve())==plan['python']"),
    ("Path('/workspace/scratch/native-basalt-ndk-build-external')", "Path('/workspace/scratch/native-basalt-arm64-build-external')"),
    ('passed-NDK-x86_64-build-and-static-ELF-inspection-only', 'passed-NDK-arm64-v2-build-and-static-ELF-inspection-only'),
    (" r['actual_ELF']=evidence['ELF'];", " r['actual_manifest']=evidence['artifact_manifest'];r['actual_ELF']=evidence['ELF'];"),
    ("if sha(r['build_evidence']['path'])!=r['build_evidence']['sha256']or sha(r['actual_ELF']['realpath'])!=r['actual_ELF']['sha256']:",
     "if sha(r['build_evidence']['path'])!=r['build_evidence']['sha256']or sha(r['actual_ELF']['realpath'])!=r['actual_ELF']['sha256']or sha(r['actual_manifest']['realpath'])!=r['actual_manifest']['sha256']:"),
]

INSPECT_EDITS = [
    ('if machine!=62 or kind', 'if machine!=183 or kind'),
    ("choices=['android','gnu-host']", "choices=['android']"),
]


def port(source, destination, edits):
    original = source.read_bytes()
    body = original.decode()
    records = []
    for before, after in edits:
        count = body.count(before)
        if count < 1:
            raise ValueError('Port anchor missing: '+before)
        if after in body:
            raise ValueError('Port replacement already present: '+after)
        body = body.replace(before, after)
        records.append({'original': before, 'replacement': after, 'occurrences': count})
    reverse = body
    for row in reversed(records):
        assert reverse.count(row['replacement']) == row['occurrences']
        reverse = reverse.replace(row['replacement'], row['original'])
    assert reverse.encode() == original
    destination.write_text(body)
    return {'original': str(source), 'original_sha256': hashlib.sha256(original).hexdigest(),
            'derived': destination.name, 'derived_sha256': hashlib.sha256(body.encode()).hexdigest(),
            'edits': records, 'inverse_byte_equal': True}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--destination', type=Path, required=True)
    args = parser.parse_args()
    old = args.root/'experiments/native-basalt-ndk-build/exclusive'
    v2 = args.root/'experiments/native-basalt-jni/frontend-witness-v2/ndk-reuse-v1'
    args.destination.mkdir(parents=True, exist_ok=True)
    records = [port(old/'build.py', args.destination/'build.py', BUILD_EDITS),
               port(old/'run.py', args.destination/'run.py', RUN_EDITS),
               port(v2/'inspect.py', args.destination/'inspect.py', INSPECT_EDITS)]
    (args.destination/'source-port.json').write_text(json.dumps({
        'schema': 'fresh-arm64-v2-reversible-orchestration-port/v1', 'ports': records,
        'math_or_JNI_source_changed': False, 'fresh_NDK_objects': 22, 'fresh_math_objects': 14,
        'GNU_x86_WASM_object_reuse': False, 'compiler_launched': False,
        'runtime_qualification': None}, indent=2)+'\n')


if __name__ == '__main__':
    main()
