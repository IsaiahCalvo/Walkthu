"""MIT. Future exclusive freeze only; does not execute a compiler or target.

Hashes source/platform bodies only when separately authorized after guest cleanup.
The old baseline supplies immutable common-source pins. New ARM platform closure
is explicitly enumerated and hashed BEFORE configure/-M/compilation.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import struct
import sys
import time

HERE = Path(__file__).resolve().parent
START = time.monotonic()
LAST_SAMPLE = 0


def resource_guard(initial=False):
    global LAST_SAMPLE
    now = time.monotonic()
    if now-START>180:
        raise TimeoutError('Source/platform freeze180s cap')
    if not initial and now-LAST_SAMPLE<.5:
        return
    LAST_SAMPLE = now
    cg = Path('/sys/fs/cgroup')
    stats = dict((k,int(v)) for k,v in map(str.split,(cg/'memory.stat').read_text().splitlines()))
    events = dict((k,int(v)) for k,v in map(str.split,(cg/'memory.events').read_text().splitlines()))
    conservative = sum(stats.get(k,0) for k in ['anon','shmem','kernel','file_dirty','file_writeback'])
    forecast = (4*1024**3+256*1024**2) if initial else 0
    if conservative+forecast>=15*1024**3 or any(events[k] for k in ['oom','oom_kill','oom_group_kill']):
        raise RuntimeError('Source/platform freeze resource admission/guard failed')
    for directory, floor in [('/tmp',512*1024**2),('/workspace',128*1024**2+(192*1024**2 if initial else 0))]:
        fs = os.statvfs(directory)
        if fs.f_bavail*fs.f_frsize<floor:
            raise RuntimeError('Source/platform freeze filesystem guard failed')


def pin(path):
    path = Path(path)
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024**2), b''):
            resource_guard()
            h.update(block)
    return {'bytes': path.stat().st_size, 'sha256': h.hexdigest(), 'realpath': str(path.resolve())}


def main():
    start = time.monotonic()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--release', action='store_true')
    args = parser.parse_args()
    resource_guard(initial=True)
    root = args.root.resolve(strict=True)
    old_path = root/'experiments/native-basalt-ndk-build/exclusive/plan.json'
    old = json.loads(old_path.read_text())
    v2 = root/'experiments/native-basalt-jni/frontend-witness-v2'
    prepared = v2/'prepared-v2-current'
    proposal = json.loads((HERE/'source-proposal.json').read_text())
    for row in proposal['current_prepared_source_bindings']+proposal['exact_current_static_sources']:
        path = Path(row.get('current_path',row.get('path')))
        actual = pin(path)
        if actual['bytes']!=row['bytes'] or actual['sha256']!=row['sha256']:
            raise RuntimeError('Current source differs from sealed CABI2/source proposal: '+str(path))
    ndk = Path('/workspace/scratch/android-local-apk-delivery/tools/android-ndk-r27b')
    llvm = ndk/'toolchains/llvm/prebuilt/linux-x86_64'
    runtime = llvm/'sysroot/usr/lib/aarch64-linux-android/libc++_shared.so'
    if not (llvm/'bin/aarch64-linux-android24-clang++').is_file():
        raise RuntimeError('Cached API24 AArch64 driver missing; no download fallback')
    with runtime.open('rb') as stream:
        header = stream.read(64)
    if header[:6] != b'\x7fELF\x02\x01' or struct.unpack_from('<HH', header, 16) != (3, 183):
        raise RuntimeError('Cached shared runtime is not AArch64 ELF64 DYN')
    plan = json.loads(json.dumps(old))
    plan.update(protocol='walkthu-native-basalt-NDK-arm64-v2-full-build-plan/v1', released=args.release,
        status='frozen-awaiting-exclusive-root-build-lease', consumer_root=str(HERE), cpu=0,
        shared_runtime=str(runtime), actual_artifact_sha256=None, actual_source_receipt_sha256=None)
    # Keep old immutable source/platform admission. Explicit new paths are added;
    # no source is admitted opportunistically from a compiler's dependency output.
    extra = dict(old['extra_admitted_inputs'])
    source_files = [p for p in prepared.rglob('*') if p.is_file()]
    source_files += [v2/name for name in ['CMakeLists.txt', 'NativeBatchV2.java', 'exports.map',
        'LICENSE', 'THIRD-PARTY-NOTICES.md', 'source-plan.json']]
    source_files += [root/'experiments/native-basalt-jni/src/NativeBatch.java']
    for directory in [root/'experiments/native-basalt-jni/include', root/'experiments/native-basalt-jni/prepared']:
        source_files += [p for p in directory.rglob('*') if p.is_file()]
    # NEON and target-specific bionic headers need not appear in x86 -M. Include
    # all cached common/architecture include headers, Clang builtin headers and
    # the complete selected target API24/root runtime inputs before any compiler.
    platform_dirs = [ndk/'build/cmake', llvm/'sysroot/usr/include', llvm/'lib/clang/18/include',
        llvm/'sysroot/usr/lib/aarch64-linux-android/24']
    platform_files = [p for directory in platform_dirs for p in directory.rglob('*') if p.is_file()]
    platform_files += [p for p in (llvm/'sysroot/usr/lib/aarch64-linux-android').iterdir() if p.is_file()]
    platform_files += [llvm/'lib/clang/18/lib/linux/libclang_rt.builtins-aarch64-android.a',
        ndk/'source.properties', llvm/'bin/aarch64-linux-android24-clang++']
    for path in sorted(set(source_files+platform_files)):
        if time.monotonic()-start>180:
            raise TimeoutError('Fresh closure freeze180s')
        value = pin(path)
        if str(path) in extra and extra[str(path)] != value:
            raise RuntimeError('Conflicting pre-existing source pin: '+str(path))
        extra[str(path)] = value
    plan['extra_admitted_inputs'] = extra
    old_glue = [s for s in old['translation_units'] if s.endswith('/jni.cpp') or '/native-basalt-jni/prepared/' in s]
    if len(old_glue) != 3:
        raise RuntimeError('Original three glue source identities differ')
    plan['translation_units'] = [s for s in old['translation_units'] if s not in old_glue] + [str(prepared/n) for n in ['jni_v2.cpp', 'backend.cpp', 'frontend.cpp']]
    assert len(plan['translation_units']) == 22 and len(plan['math_translation_units']) == 14
    plan['public_exports'] = ['wb2_'+n for n in ['create', 'submit', 'pump', 'close', 'creation', 'reject']] + ['Java_org_walkthu_nativebasalt_NativeBatchV2_'+n for n in ['create', 'submit', 'pump', 'close', 'creation']]
    plan['JNI_exports'] = [n for n in plan['public_exports'] if n.startswith('Java_')]
    configure = list(old['build_commands']['configure'])
    configure[configure.index('-S')+1] = str(v2)
    replacements = {'-DANDROID_ABI=x86_64': '-DANDROID_ABI=arm64-v8a'}
    configure = [replacements.get(v, v) for v in configure if not v.startswith('-DWB_PREPARED=') and not v.startswith('-DWB_JNI_HEADER_DIR=')]
    configure += ['-DWB_V2_PREPARED='+str(prepared), '-DWB_V2_JNI_HEADER_DIR=@BUILD@/jni', '-DWB_LEGACY_JNI_HEADER_DIR=@BUILD@/jni']
    javac = list(old['build_commands']['javac_header']); javac[-1] = str(v2/'NativeBatchV2.java')
    build = [v.replace('walkthu_basalt_jni', 'walkthu_basalt_batch_v2') for v in old['build_commands']['build']]
    plan['build_commands'] = {'javac_header': javac, 'configure': configure, 'build': build}
    plan['commands'] = [{'name': 'fresh-NDK-build', 'argv': [plan['python'], '-B', str(HERE/'build.py'), '{plan}', '{output}/build'], 'cap_s': 1600, 'AS_bytes': 6*1024**3}]
    metadata = [old_path, root/'experiments/android-local-apk/ndk-acquisition.json',
        root/'experiments/android-local-apk/ndk-extraction.json',
        v2/'results/actual-selective-NDK-v2/summary.json']
    own_files = [p for p in HERE.iterdir() if p.is_file() and p.name != 'plan.json']
    plan['pins'] = [{'path':str(p), **{k:v for k,v in pin(p).items() if k!='realpath'}} for p in sorted(set(own_files+metadata+source_files))]
    plan['output_location']['base'] = '/workspace/scratch/native-basalt-arm64-build-external'
    plan['forbidden'] = ['GNU/WASM/x86/old object reuse', 'app/JNI/CABI/prepared or math edits',
        'ELF load/Android/estimator/model/data/GT execution', 'SDK/network/download fallback', 'registry/default switch']
    plan['completion'] = '22 fresh AArch64 NDK TUs/14 math; all -M versus actual .d exact; every actual linked object owned/fresh; 11 exactV2exports; SONAME/NEEDED/16KiB/noTEXTREL/TLS static proof; current source/platform postguards; receipt+matchingterminal+actualexit0+owned0. Build/static only.'
    plan['architecture'] = {'abi': 'arm64-v8a', 'target': 'aarch64-none-linux-android24',
        'machine': 183, 'library': 'libwalkthu_basalt_batch_v2.so', 'compiler_host': 'linux-x86_64',
        'fresh_objects': 22, 'fresh_math_objects': 14, 'reused_objects': 0,
        'native_qualified': False, 'Android_executed': False, 'runtime_accuracy': None,
        'source_equations': 'same exact original licensed sources; architecture vectorization/rounding unqualified'}
    plan['platform_closure'] = {'admitted_before_compiler': True, 'added_paths':len(set(map(str,source_files+platform_files))),
        'arch_headers_and_NEON': True, 'actual_M_and_d_must_equal': True,
        'provenance': 'Existing verified r27b acquisition/extraction receipts; current selected files separately frozen. No new archive scan/download. This is immutability, not independent runtime qualification.'}
    plan['shared_runtime_packaging_boundary'] = {'same_soname_by_ABI': True,
        'arm64_runtime_must_be_packaged': pin(runtime), 'actual_packaging': None,
        'existing_x86_or_APK_runtime_must_not_be_substituted': True}
    plan['historical_x86_caps_preserved'] = True
    target = HERE/'plan.json'
    with target.open('x') as stream:
        stream.write(json.dumps(plan,indent=2)+'\n')
    sha = pin(target)['sha256']
    print(json.dumps({'plan':str(target), 'sha256':sha, 'released':args.release,
        'command':[plan['python'], '-B', str(HERE/'run.py'), sha],
        'compiler_started':False, 'elapsed_s':time.monotonic()-start}))


if __name__ == '__main__':
    main()
