"""MIT. Bind NEW Level2 APK source after actual Android Level1, no compiler/load.

Must run only under a separate small/body-hashing lease. No credentials, downloads,
production edits, default pins or registry mutation. Missing genuine proof refuses.
"""
import argparse
import hashlib
import json
from pathlib import Path
import uuid
from level1 import admit, read

HERE = Path(__file__).resolve().parent
PRODUCTION = ('NativeBasaltClientV2.kt', 'NativeBasaltServiceV2.kt', 'NativeCallsV2.kt', 'NativeWireV2.kt',
              'ExtractedElfV2.kt', 'NativeV2Contract.kt', 'OperationDeadline.kt', 'OwnerGate.kt',
              'ProcessEvidence.kt', 'ProcessStat.kt', 'LifecycleExit.kt', 'NativeWire.kt', 'ModelDirectory.kt')


def pin(path):
    p = Path(path).absolute(); before = p.stat()
    with p.open('rb') as stream: digest = hashlib.file_digest(stream, 'sha256').hexdigest()
    after = p.stat()
    if (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) != (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns):
        raise ValueError('input-changed-during-pin')
    return {'path': str(p), 'realpath': str(p.resolve(strict=True)), 'bytes': after.st_size, 'sha256': digest}


def main():
    q = argparse.ArgumentParser(description=__doc__)
    for n in ('base-plan', 'base-plan-sha256', 'level1-binding', 'level1-binding-sha256', 'output'):
        q.add_argument('--'+n, required=True)
    a = q.parse_args()
    derivation = json.loads((HERE/'builder-derivation.json').read_bytes())
    if pin(HERE/'build.py')['sha256'] != derivation['derived_sha256'] or pin(derivation['base_path'])['sha256'] != derivation['base_sha256']:
        raise ValueError('exact-derived-builder-source-required')
    # No output or compiler is possible before the independently bound proof joins.
    base = read({**pin(a.base_plan), 'sha256': a.base_plan_sha256}, 4*1024**2)
    if base['schema'] != 'walkthu-dual-ABI1-service-and-direct-JNIv2-build/v1': raise ValueError('exact-dual-base-plan')
    binding_pin = {**pin(a.level1_binding), 'sha256': a.level1_binding_sha256}
    binding = read(binding_pin)
    case = read(base['case'], 4*1024**2)
    expected = dict(artifact_sha256=base['v2_library']['sha256'], facade_sha256=base['v2_facade']['sha256'],
        source_receipt_sha256=base['v2_receipt']['sha256'],
        source_manifest_sha256='e40b182d0aeb9088f3c73a0b905739b30456d7fbdbc1f6df56b6f66f503381ea',
        runtime_sha256=base['runtime']['sha256'], case_sha256=base['case']['sha256'],
        model={k+'_sha256':case['model'][k]['sha256'] for k in ('calibration', 'config', 'declaration')})
    if not any(p['sha256'] == expected['source_manifest_sha256'] for p in base['v2_source_evidence']):
        raise ValueError('known-V2-source-manifest-not-bound-in-original-artifact-proof')
    proof_sha = admit(binding, expected)
    root = Path(base['source_root']); package = root/'expo/modules/walkthunativebasalt'
    reference = Path(base['own_root'])
    kotlin = [pin(package/n) for n in PRODUCTION]
    kotlin += [pin(reference/'V2WitnessChecks.kt'), pin(reference.parent/'ContinuityChecks.kt'), pin(HERE/'ServiceV2Smoke.kt')]
    # Strip old APK's Kotlin entrypoints, never compile an accidental parallel Service.
    base['inputs'] = [p for p in base['inputs'] if not p['path'].endswith('.kt')]
    source = [pin(p) for p in sorted(HERE.iterdir()) if p.suffix in ('.py', '.kt', '.xml', '.md', '.json')]
    base['inputs'] += source + kotlin + [binding_pin] + list(binding[k] for k in ('proof', 'tool', 'owner'))
    for item in base['inputs']+base['case_inputs']+base['notices']+base['upstream_evidence']:
        if pin(item['path']) != item: raise ValueError('original-or-current-input-pin-drift')
    base.update(schema='walkthu-production-V2-Service-smoke-build/v1', release=False, own_root=str(HERE),
        output_root='/workspace/scratch/native-basalt-v2-service-smoke-external/build-'+uuid.uuid4().hex,
        level1_binding=binding, level1_expected=expected, level1_proof_sha256=proof_sha,
        production_v2_gate_or_registry_modified=False, V2_Service_Binder_qualified=False,
        instrumentations=['expo.modules.walkthunativebasalt.ServiceV2Smoke'], Android_execution=False)
    base['proposed_bounds'].update(whole_s=480, work_s=440, output_bytes=64*1024**2)
    destination = Path(a.output)
    with destination.open('x') as f: f.write(json.dumps(base, sort_keys=True, indent=2)+'\n')
    print(json.dumps({'plan':pin(destination), 'status':'prepared-not-built-or-run', 'Level1_proof_sha256':proof_sha}))


if __name__ == '__main__': main()
