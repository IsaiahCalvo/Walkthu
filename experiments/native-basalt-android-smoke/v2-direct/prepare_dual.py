#!/usr/bin/env python3
"""MIT. Prepare exact NEW dual APK inputs; requires a separate hashing lease.

Never build, load, install, generate runtime proof or modify production gates.
Original ABI1 plan/SDK/index and immutable APK are never rewritten.
"""
import argparse
import hashlib
import json
from pathlib import Path
import uuid

HERE = Path(__file__).resolve().parent
BASE_PLAN_SHA = '17878362bb6767980cc5eb8fa5d2b74ae0158a64dac964255718c38a91058d54'
V2_LIBRARY_SHA = 'c5fe8b39d244fe1894f8bc87e8d919f3abbe061bcc7c1a871c89bd54cac2f1c2'
V2_FACADE_SHA = 'e8fc77499514d6f115b62a8bcfad6e3fd8e6499463acdf4a33df54bced74184b'
V2_SOURCE_SHA = 'e40b182d0aeb9088f3c73a0b905739b30456d7fbdbc1f6df56b6f66f503381ea'


def pin(path, expected=None):
    path = Path(path).absolute()
    before = path.stat()
    with path.open('rb') as stream:
        digest = hashlib.file_digest(stream, 'sha256').hexdigest()
    after = path.stat()
    if (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) != (
            after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns):
        raise ValueError('input-changed-during-pin')
    if expected is not None and digest != expected:
        raise ValueError('explicit-input-identity-mismatch:' + path.name)
    return {'path': str(path), 'realpath': str(path.resolve(strict=True)), 'bytes': after.st_size, 'sha256': digest}


def checked_json(path, expected):
    path = Path(path)
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError('exact-metadata-bytes-required')
    return json.loads(raw)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('base-plan', 'v2-publication-directory', 'v2-publication-sha256', 'v2-facade', 'v2-source-plan', 'output'):
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--base-plan-sha256', default=BASE_PLAN_SHA,
        help='Independently reviewed current ABI1 source plan; historical default remains explicit.')
    args = parser.parse_args()
    base_sha = args.base_plan_sha256
    if len(base_sha) != 64 or any(c not in '0123456789abcdef' for c in base_sha):
        raise ValueError('independently-pinned-base-plan-SHA-required')
    plan = checked_json(args.base_plan, base_sha)
    if not any(Path(item['path']).name == 'ModelDirectory.kt' for item in plan['inputs']):
        raise ValueError('current-compiled-shared-model-directory-helper-required')
    publication_path = Path(args.v2_publication_directory) / 'publication.json'
    # Root independently supplies and reviews the complete public receipt index.
    publication = checked_json(publication_path, args.v2_publication_sha256)
    evidence = []
    for name, expected in publication['files'].items():
        if Path(name).name != name:
            raise ValueError('evidence-sibling-only')
        evidence.append(pin(publication_path.parent / name, expected))
    summary = checked_json(publication_path.parent / 'summary.json', publication['files']['summary.json'])
    receipt = checked_json(publication_path.parent / 'outer-receipt.json', publication['files']['outer-receipt.json'])
    terminal = checked_json(publication_path.parent / 'tool-observed-terminal.json', publication['files']['tool-observed-terminal.json'])
    worker = checked_json(publication_path.parent / 'build-evidence.json', publication['files']['build-evidence.json'])
    if (summary.get('status') != 'passed-build-and-static-inspection-only'
            or summary.get('actual_tool_exit_code') != 0
            or receipt.get('status') != 'passed' or receipt.get('exit_code') != 0
            or receipt.get('remaining_owned') != [] or receipt.get('remaining_groups') != []
            or receipt.get('source_unchanged') is not True
            or terminal.get('actual_tool_exit_code') != 0 or terminal.get('remaining_owned') != []
            or worker.get('status') != 'passed-selective-NDK-v2-build-and-static-ELF-only'
            or summary['ELF']['sha256'] != V2_LIBRARY_SHA or summary['ELF']['bytes'] != 1930408
            or summary['required_packaged_runtime']['sha256'] != plan['runtime']['sha256']
            or summary['source_manifest_sha256'] != V2_SOURCE_SHA):
        raise ValueError('actual-V2-static-build-artifact-provenance-required-no-runtime-inference')
    library = pin(summary['ELF']['realpath'], V2_LIBRARY_SHA)
    facade = pin(args.v2_facade, V2_FACADE_SHA)
    source = pin(args.v2_source_plan, V2_SOURCE_SHA)
    # Exact original ABI1 source/model/tool/notices are reused as identities only.
    # Any changed input must fail, never silently refresh production source pins.
    original_pins = plan['inputs'] + plan['case_inputs'] + plan['notices'] + plan['upstream_evidence']
    original_pins += [plan[k] for k in ('library', 'runtime', 'case', 'build_receipt', 'build_terminal')]
    for item in original_pins:
        observed = pin(item['path'], item['sha256'])
        if observed != item:
            raise ValueError('original-input-metadata-mismatch')
    own = [pin(p) for p in sorted(HERE.iterdir()) if p.suffix in ('.kt', '.py', '.xml', '.md', '.json')]
    derivation = json.loads((HERE / 'builder-derivation.json').read_text())
    pin(HERE / 'build_dual.py', derivation['derived_sha256'])
    pin(HERE.parent / 'build.py', derivation['base_sha256'])
    source_evidence = [pin(publication_path, args.v2_publication_sha256), source, facade]
    selected = {'summary.json', 'outer-receipt.json', 'tool-observed-terminal.json', 'build-evidence.json'}
    source_evidence += [item for item in evidence if Path(item['path']).name in selected]
    if len({Path(item['path']).name for item in source_evidence}) != len(source_evidence):
        raise ValueError('packaged-evidence-basename-collision')
    plan.update(schema='walkthu-dual-ABI1-service-and-direct-JNIv2-build/v1', release=False,
        status='bound-new-dual-source-requires-root-review-and-compiler-lease',
        own_root=str(HERE), output_root='/workspace/scratch/native-basalt-android-smoke-external/dual-' + uuid.uuid4().hex,
        v2_library=library, v2_facade=facade,
        v2_receipt=next(x for x in evidence if Path(x['path']).name == 'outer-receipt.json'),
        v2_source_evidence=source_evidence, production_v2_gate_or_registry_modified=False,
        frontend_witness_v2=True, Android_execution=False,
        v2_runtime_proof_publication=None,
        V2_Service_Binder_or_production_availability_qualified=False)
    plan['inputs'] += own + [facade, library] + evidence + source_evidence + [pin(args.base_plan, base_sha)]
    plan['inputs'] = list({item['path']: item for item in plan['inputs']}.values())
    plan['proposed_bounds'].update(output_bytes=67108864) # whole300s/owned1.5GiB retained
    destination = Path(args.output)
    with destination.open('x') as output:
        output.write(json.dumps(plan, sort_keys=True, indent=2) + '\n')
    print(json.dumps({'status': plan['status'], 'plan': pin(destination), 'runtime_executed': False}))


if __name__ == '__main__':
    main()
