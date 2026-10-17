"""MIT. Emit the shipped build object only after independently bound Android proofs.

No runtime is executed. No app file/default is edited. A caller-created plan is
not proof authentication; root must independently freeze its actual publications.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import math
import shutil
import struct
import sys
import time
import resource
import signal
import level1
import level2

FACADE = 'e8fc77499514d6f115b62a8bcfad6e3fd8e6499463acdf4a33df54bced74184b'
LIBRARY = 'libwalkthu_basalt_batch_v2.so'
BUILD = 'walkthu-packaged-native-basalt-witness/v2'
EXPORTS = {'wb2_'+n for n in ('create', 'submit', 'pump', 'close', 'creation', 'reject')} | {
    'Java_org_walkthu_nativebasalt_NativeBatchV2_'+n for n in ('create', 'submit', 'pump', 'close', 'creation')}
CONSUMERS = {'witness-v2/build.ts', 'witness-v2/protocol.ts', 'witness-v2/context.ts',
             'witness-v2/useNativeWitnessV2Source.tsx', 'android/build.gradle',
             'android/src/main/AndroidManifest.xml', 'expo-module.config.json'}
need = level1.need


def canonical(value):
    return (json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False, allow_nan=False)+'\n').encode()


def blob(pin, cap, retain=True):
    need(type(pin) is dict and set(pin) == {'path', 'realpath', 'bytes', 'sha256'}, 'exact-input-pin')
    path = Path(pin['path'])
    need(path.is_absolute() and str(path) == str(path.resolve(strict=True)) == pin['realpath'], 'no-input-alias')
    need(type(pin['bytes']) is int and 0 < pin['bytes'] <= cap and not path.is_symlink(), 'bounded-regular-input')
    h = hashlib.sha256(); pieces = []; count = 0
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, 'rb') as f:
        before = os.fstat(f.fileno())
        import stat
        need(stat.S_ISREG(before.st_mode) and before.st_size == pin['bytes'], 'regular-exact-input-size')
        for block in iter(lambda: f.read(65536), b''):
            count += len(block); need(count <= pin['bytes'], 'growing-input')
            h.update(block)
            if retain: pieces.append(block)
        after = os.fstat(f.fileno())
    need((before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) ==
         (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns), 'changing-input')
    need(count == pin['bytes'] and h.hexdigest() == level2.sha(pin['sha256']), 'actual-input-body-hash')
    return b''.join(pieces) if retain else None


def publication(index_pin, observed_pin, binding, label, publisher_sources):
    """The publisher cannot authenticate its own process exit in its outputs."""
    index, observed = level1.read(index_pin), level1.read(observed_pin)
    need(index.get('schema') == 'walkthu-native-v2-android-proof-publication/v1' and
         index.get('level') == label and index.get('raw_contents_in_publication') is False and
         set(index.get('files', {})) == {'proof.json', 'tool.json', 'owner.json', 'binding.json'},
         'actual-runtime-proof-publication-index')
    for key in ('proof', 'tool', 'owner'):
        need(index['files'][key+'.json'] == binding[key], 'published-proof-triplet-exact-bytes')
    need(level1.read(index['files']['binding.json']) == binding, 'published-binding-exact-content')
    need(observed.get('schema') == 'walkthu-native-v2-android-proof-publisher-tool/v1' and
         observed.get('status') == 'passed-observed-publisher-terminal' and
         type(observed.get('actual_tool_exit')) is int and observed['actual_tool_exit'] == 0 and
         observed.get('publication_sha256') == index_pin['sha256'] and
         observed.get('publication_path') == index_pin['path'] and observed.get('source_pre_post_held') is True and
         observed.get('final_owned') == [] and observed.get('remaining_groups') == [],
         'independently-observed-actual-publisher-exit-and-index')
    wall = observed.get('actual_whole_s')
    need(type(wall) in (int, float) and math.isfinite(wall) and 0 < wall <= 120, 'actual-publisher-metadata-whole-bound')
    need(type(publisher_sources) is dict and 1 <= len(publisher_sources) <= 32 and
         observed.get('sources_sha256') == {key: pin['sha256'] for key, pin in publisher_sources.items()},
         'actual-publisher-source-closure')
    for pin in publisher_sources.values(): blob(pin, 2*1024**2, retain=False)


def processing_source(pin):
    """Declared source identity, never runtime code or sensor calibration attestation."""
    doc = level1.read(pin)
    need(doc.get('schema') == 'walkthu-native-v2-capture-processing-source/v1' and
         doc.get('scope') == 'caller-declared-capture-gray-model-source-not-runtime-attestation' and
         doc.get('image_processing_identity') == 'current-native-floor-gray8/original-basalt-jni-batch/v2',
         'actual-production-processing-source-declaration')
    required = {'apps/mobile/modules/walkthu-native-basalt/witness-v2/gray.ts',
                'apps/mobile/modules/walkthu-native-basalt/witness-v2/binding.ts',
                'apps/mobile/modules/walkthu-native-basalt/native-context.ts',
                'experiments/native-worker-vio/developer-profile.ts',
                'experiments/native-worker-vio/profile.mjs', 'experiments/native-worker-vio/frame.mjs',
                'apps/mobile/modules/walkthu-indoor-capture/android/src/main/java/expo/modules/walkthuindoorcapture/IndoorCaptureView.kt'}
    components = doc.get('components')
    need(type(components) is dict and required <= set(components) and len(components) <= 128,
         'independently-reviewed-capture-gray-model-closure-required')
    for name, source in components.items():
        need(not Path(name).is_absolute() and '..' not in Path(name).parts, 'relative-processing-component-role')
        blob(source, 2*1024**2, retain=False)
    blob(doc['source_receipt'], 2*1024**2, retain=False)
    return doc


def static_proof(summary, worker, owner, tool, publication, pins):
    need(summary.get('schema') == 'walkthu-native-v2-selective-NDK-publication/v1' and
         summary.get('status') == 'passed-build-and-static-inspection-only' and
         type(summary.get('actual_tool_exit_code')) is int and summary['actual_tool_exit_code'] == 0,
         'genuine-NDK-build-publication')
    need(worker.get('status') == 'passed-selective-NDK-v2-build-and-static-ELF-only' and
         worker.get('all_source_output_post_guard') is True and worker.get('old19_post_guard') is True and
         worker.get('ELF', {}).get('sha256') == pins['artifact']['sha256'] == summary.get('ELF', {}).get('sha256'),
         'actual-linked-V2-artifact-source-proof')
    need(owner.get('status') == 'passed' and type(owner.get('exit_code')) is int and owner['exit_code'] == 0 and
         owner.get('source_unchanged') is True and owner.get('remaining_owned') == [] and owner.get('remaining_groups') == [] and
         owner.get('plan_sha256') == summary.get('wrapper_plan_sha256') and
         type(tool.get('actual_tool_exit_code')) is int and tool['actual_tool_exit_code'] == 0 and
         tool.get('remaining_owned') == [] and tool.get('remaining_groups') == [], 'actual-NDK-owner-and-tool')
    for role, filename in [('ndk_summary', 'summary.json'), ('ndk_worker', 'build-evidence.json'),
                           ('ndk_owner', 'outer-receipt.json'), ('ndk_tool', 'tool-observed-terminal.json')]:
        need(publication.get('files', {}).get(filename) == pins[role]['sha256'], 'same-NDK-publication-index')
    inspection = worker.get('inspection', {})
    need(inspection.get('platform') == 'android' and inspection.get('machine') == 62 and inspection.get('elf_type') == 3 and
         inspection.get('SONAME') == [LIBRARY] and set(inspection.get('defined_dynamic_symbols', [])) == EXPORTS and
         len(inspection['defined_dynamic_symbols']) == 11 and inspection.get('loaded') is False and
         inspection.get('TEXTREL') is False and inspection.get('reply_TLS_lowering') in
         ('native-ELF-TLS', 'emulated-TLS-controls-and-resolver'), 'real-Android-x86-ELF-and-eleven-exports')
    need(summary.get('source_manifest_sha256') == pins['frontend_source']['sha256'] and
         summary.get('required_packaged_runtime', {}).get('sha256') == pins['runtime']['sha256'],
         'native-source-and-shared-runtime-binding')


def prepare(plan):
    need(plan.get('schema') == 'walkthu-native-v2-package-admission-plan/v1' and plan.get('abi') == 'x86_64',
         'separately-qualified-x86-only-plan')
    need(type(plan.get('level1')) is dict and type(plan.get('level2')) is dict,
         'genuine-Level1-and-Level2-unavailable')
    pins = plan['inputs']
    roles = {'ndk_summary', 'ndk_worker', 'ndk_owner', 'ndk_tool', 'ndk_publication',
             'artifact', 'runtime', 'facade', 'frontend_source', 'config', 'calibration', 'declaration', 'processing_source'}
    need(type(pins) is dict and set(pins) == roles and all(type(v) is dict for v in pins.values()), 'all-real-proof-inputs-required')
    need(set(plan['production_sources']) == level2.PRODUCTION and set(plan['consumer_sources']) == CONSUMERS,
         'exact-current-tested-and-shipped-source-closure')
    preserved = plan.get('preserved_libraries')
    need(type(preserved) is dict and set(preserved) <= {'x86_64/libwalkthu_basalt_jni.so'},
         'explicit-existing-ABI1-packaging-inventory')
    for pin in preserved.values(): blob(pin, 128*1024**2, retain=False)
    # Native artifacts are streamed, never executed or assumed equal to GNU/WASM.
    for role in ('artifact', 'runtime'): blob(pins[role], 128*1024**2, retain=False)
    documents = {role: level1.read(pins[role]) for role in ('ndk_summary', 'ndk_worker', 'ndk_owner', 'ndk_tool', 'ndk_publication')}
    static_proof(documents['ndk_summary'], documents['ndk_worker'], documents['ndk_owner'],
                 documents['ndk_tool'], documents['ndk_publication'], pins)
    for role in ('artifact', 'runtime'):
        with Path(pins[role]['path']).open('rb') as f: head = f.read(20)
        need(head[:6] == b'\x7fELF\x02\x01' and struct.unpack_from('<HH', head, 16) == (3, 62), 'actual-x86-ELF-header')
    need(pins['facade']['sha256'] == FACADE, 'exact-actual-five-JNI-facade')
    for role in ('facade', 'frontend_source'): blob(pins[role], 2*1024**2, retain=False)
    processing = processing_source(pins['processing_source'])
    config = blob(pins['config'], 65536).decode('utf-8')
    need(type(level1.read(pins['config'], 65536)) is dict, 'bounded-actual-config-text')
    blob(pins['calibration'], 65536, retain=False)
    declaration = level1.read(pins['declaration'], 8192)
    need(declaration.get('config_sha256') == pins['config']['sha256'] and
         declaration.get('calibration_sha256') == pins['calibration']['sha256'], 'actual-tested-model-triplet')
    expected = {key: pins[role]['sha256'] for key, role in [
        ('artifact_sha256', 'artifact'), ('facade_sha256', 'facade'), ('source_receipt_sha256', 'ndk_owner'),
        ('source_manifest_sha256', 'frontend_source'), ('runtime_sha256', 'runtime')]}
    expected['case_sha256'] = level2.sha(plan['tested_case_sha256'])
    api = plan.get('tested_android_api')
    need(type(api) is int and 24 <= api <= 1000, 'actual-independently-bound-tested-Android-API')
    expected['android_api'] = api
    expected['model'] = {key: pins[role]['sha256'] for key, role in [
        ('calibration_sha256', 'calibration'), ('config_sha256', 'config'), ('declaration_sha256', 'declaration')]}
    production = {}
    for key, pin in plan['production_sources'].items(): blob(pin, 2*1024**2, retain=False); production[key] = pin['sha256']
    for pin in plan['consumer_sources'].values(): blob(pin, 2*1024**2, retain=False)
    l1 = level1.admit(plan['level1'], expected)
    l2 = level2.admit(plan['level2'], expected, l1, production)
    need(all(level1.read(plan[role]['proof']).get('android_api') == api for role in ('level1', 'level2')),
         'same-actually-observed-Android-API')
    for role, label in [('level1', 'direct-jni-Level1'), ('level2', 'production-Service-Level2')]:
        publication(plan[role+'_publication'], plan[role+'_publisher_tool'], plan[role], label,
                    plan[role+'_publisher_sources'])
    artifact = {'kind': 'android-ndk-native-batch/v2', 'abi': 'x86_64',
        'artifactSha256': pins['artifact']['sha256'], 'sourceReceiptSha256': pins['ndk_owner']['sha256'],
        'fullNdkLinkProofSha256': pins['ndk_worker']['sha256'], 'nativeRuntimeProofSha256': l1,
        'frontendWitnessSourceProofSha256': pins['frontend_source']['sha256'],
        'jniFacadeSha256': FACADE, 'libraryBasename': LIBRARY}
    basis = {'schema': 'walkthu-native-v2-package-admission-basis/v1', 'artifact': artifact,
        'level2_proof_sha256': l2, 'input_pins': pins, 'level1': plan['level1'], 'level2': plan['level2'],
        'production_sources': plan['production_sources'], 'consumer_sources': plan['consumer_sources'],
        'tested_model': expected['model'], 'tested_case_sha256': expected['case_sha256'], 'tested_android_api': api,
        'tool_sources': plan['tool_sources'],
        'preserved_libraries_not_newly_qualified': preserved,
        'processing_source_sha256': pins['processing_source']['sha256'],
        'tested_processing_scope': {key: declaration.get(key) for key in ('image_processing_identity', 'processing_implementation_sha256')},
        'production_processing_scope': processing['scope'],
        'runtime_publications': {role: {k: plan[role+k] for k in ('_publication', '_publisher_tool', '_publisher_sources')}
                                 for role in ('level1', 'level2')},
        'RN_module_exercised': False, 'arm64_or_iOS_qualified': False, 'phone_calibration_qualified': False,
        'walking_heading_qualified': False, 'physical_accuracy': None}
    build = {'protocol': BUILD, 'artifact': artifact, 'algorithmConfigText': config,
        'processingImplementationSha256': pins['processing_source']['sha256'],
        'manifestSha256': hashlib.sha256(canonical(basis)).hexdigest()}
    return build, basis


def publish(plan, output, final_guard=None):
    build, basis = prepare(plan)
    need(not output.exists() and output.is_absolute() and str(output) == str(output.resolve()) and
         output.parent == Path('/workspace/scratch/native-basalt-v2-package-admission-external') and
         not any(c in str(output) for c in '\n\r=\\'), 'fresh-owned-output')
    need(sum(pin['bytes'] for pin in [plan['inputs']['artifact'], plan['inputs']['runtime'],
                                    *plan['preserved_libraries'].values()]) <= 32*1024**2, 'bounded-staged-native-libraries')
    output.parent.mkdir(mode=0o700, exist_ok=True)
    free = os.statvfs(output.parent)
    need(free.f_bavail*free.f_frsize >= 40*1024**2+128*1024**2, 'package-staging-plus-workspace-reserve')
    output.mkdir(mode=0o700)
    try:
        # Stage the two exact required binaries under the existing Gradle layout.
        libs = output/'jniLibs'/'x86_64'; libs.mkdir(parents=True)
        for role, name in [('artifact', LIBRARY), ('runtime', 'libc++_shared.so')]:
            shutil.copyfile(plan['inputs'][role]['path'], libs/name); os.chmod(libs/name, 0o444)
            pin = dict(plan['inputs'][role], path=str(libs/name), realpath=str(libs/name))
            blob(pin, 128*1024**2, retain=False)
        for name, pin in plan['preserved_libraries'].items():
            destination = output/'jniLibs'/name
            shutil.copyfile(pin['path'], destination); os.chmod(destination, 0o444)
            blob(dict(pin, path=str(destination), realpath=str(destination)), 128*1024**2, retain=False)
        (output/'admission-basis.json').write_bytes(canonical(basis))
        (output/'packaged-native-witness-v2.json').write_bytes(canonical(build))
        literal = json.dumps(build, sort_keys=True, ensure_ascii=True)
        leaf = ('// Generated only after genuine Android Level1 + Level2; no phone qualification.\n'
                'import type {PackagedNativeWitnessV2Build} from "./build";\n'
                'const VALUE:PackagedNativeWitnessV2Build='+literal+';\n'
                'Object.freeze(VALUE.artifact);\n'
                'export const PACKAGED_NATIVE_WITNESS_V2:PackagedNativeWitnessV2Build=Object.freeze(VALUE);\n')
        (output/'packaged.generated.ts').write_text(leaf, encoding='utf-8')
        props = {'walkthuNativeBasaltLibsDir': str(output/'jniLibs'), 'walkthuNativeBasaltV2Arm64Sha256': '',
                 'walkthuNativeBasaltV2X8664Sha256': build['artifact']['artifactSha256'],
                 'walkthuNativeBasaltV2SourceReceiptSha256': build['artifact']['sourceReceiptSha256'],
                 'walkthuNativeBasaltV2RuntimeProofSha256': build['artifact']['nativeRuntimeProofSha256']}
        (output/'gradle.properties').write_text(''.join(k+'='+v+'\n' for k, v in props.items()))
        need(prepare(plan) == (build, basis), 'full-proof-source-and-artifact-postguard')
        (output/'receipt.json').write_bytes(canonical({'status': 'passed', 'manifestSha256': build['manifestSha256'],
            'registry_modified': False, 'level1_proof_sha256': build['artifact']['nativeRuntimeProofSha256'],
            'level2_proof_sha256': basis['level2_proof_sha256'], 'physical_accuracy': None}))
        if final_guard is not None: final_guard()
    except BaseException:
        # Partial generated output has no successful receipt and must not be consumed.
        (output/'BLOCKED').write_text('No package admission: partial output is unqualified.\n')
        raise
    return build['manifestSha256']


def main():
    started = time.monotonic()
    resource.setrlimit(resource.RLIMIT_AS, (256*1024**2, 256*1024**2))
    resource.setrlimit(resource.RLIMIT_FSIZE, (32*1024**2, 32*1024**2))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    def alarm(*_):
        raise TimeoutError('90-second-package-metadata-staging-bound')
    signal.signal(signal.SIGALRM, alarm); signal.setitimer(signal.ITIMER_REAL, 90)
    q = argparse.ArgumentParser(description=__doc__); q.add_argument('--plan', type=Path, required=True)
    q.add_argument('--execute', action='store_true')
    q.add_argument('--plan-sha256', required=True); q.add_argument('--output', type=Path, required=True)
    args = q.parse_args(); body = args.plan.read_bytes()
    need(args.execute and hashlib.sha256(body).hexdigest() == args.plan_sha256, 'explicit-release-and-independently-frozen-plan')
    plan = json.loads(body)
    def source_guard():
        need(set(plan['tool_sources']) == {'admission.py', 'level1.py', 'level2.py', 'test_admission.py', 'CONTRACT.md'},
             'exact-generator-source-closure')
        for name, sha in plan['tool_sources'].items():
            need(hashlib.sha256((Path(__file__).parent/name).read_bytes()).hexdigest() == sha, 'generator-source-guard')
    source_guard()
    def final_guard():
        source_guard()
        need(time.monotonic()-started < 90, 'publication-inclusive-package-bound')
    manifest = publish(plan, args.output, final_guard)
    print(json.dumps({'status': 'passed', 'manifestSha256': manifest, 'registry_modified': False}))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print(json.dumps({'status': 'blocked', 'reason': str(error)[:240], 'registry_modified': False}))
        raise SystemExit(2)
