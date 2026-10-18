# SPDX-License-Identifier: MIT
"""Freeze only new source and authorized metadata. Never opens the raw recording."""
import ast
import hashlib
import json
import os
from pathlib import Path
import resource
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent


def digest(body):
    return hashlib.sha256(body).hexdigest()


def write(path, value):
    with path.open('x') as stream:
        json.dump(value, stream, indent=2)
        stream.write('\n')
    return digest(path.read_bytes())


def main():
    os.sched_setaffinity(0, {0})
    resource.setrlimit(resource.RLIMIT_AS, (96 * 1024**2,) * 2)
    base_path = HERE / 'source-freeze-v1.json'
    need = 'dfe1120b52f942b2b7d5edc9051abee77f2069ed3c5eff34324b0055b9ce77ef'
    if digest(base_path.read_bytes()) != need:
        raise ValueError('qualified base source freeze changed')
    base = json.loads(base_path.read_text())
    prior_path = 'experiments/motion-private-cadence/private-audit.ts'
    prior = subprocess.run(['git', 'show', '82a8ddf7:' + prior_path], cwd=ROOT,
                           check=True, stdout=subprocess.PIPE).stdout
    blob = subprocess.run(['git', 'rev-parse', '82a8ddf7:' + prior_path], cwd=ROOT,
                          check=True, stdout=subprocess.PIPE).stdout.decode().strip()
    prior_meta = HERE / 'prior-manual-bridge-source-v1.json'
    write(prior_meta, {'canonical_commit': '82a8ddf78ce39f9e24dacb43cd9d4426d7d53abc',
        'path': prior_path, 'git_blob_sha1': blob, 'body_sha256': digest(prior), 'bytes': len(prior),
        'bridge_lines': '104-145; CLI main is unconditional and is not imported',
        'prior_actual_trace_observed_sha256': 'f2347fd70993b812338eb6d045ea123c38aed54ee62d7dc25e5cefd047015fc1',
        'scope': 'manual reconstruction logic plus known prior regression aggregate; no independent physical ground truth'})
    handoff = Path('/workspace/scratch/motion-private-cadence-external/authorized-input.json')
    stat = handoff.lstat()
    if handoff.is_symlink() or not handoff.is_file() or stat.st_size > 4096:
        raise ValueError('authorized metadata handoff absent or invalid')
    handoff_body = handoff.read_bytes()
    # Metadata-only existence/shape check. No open/hash of the input path occurs.
    source = Path(json.loads(handoff_body)['inputPath'])
    shape = source.lstat()
    if source.is_symlink() or not source.is_file() or str(source.resolve()) != str(source) or shape.st_size != 1759280:
        raise ValueError('retained raw source metadata does not match authorized recording')
    pins = {row['path']: row for row in base['pins']}
    for path in (HERE / 'private-equivalence.ts', HERE / 'private-run.py', Path(__file__), prior_meta, handoff):
        body = path.read_bytes()
        pins[str(path)] = {'path': str(path), 'realpath': str(path.resolve()),
                           'bytes': len(body), 'sha256': digest(body)}
    interpreter = '/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12'
    pins[interpreter] = {'path': interpreter, 'realpath': interpreter, 'bytes': 30894944,
                        'sha256': 'fa67443527ed9647f760d807e2a38f26340757123e643c4639cf273ed15d5ea7'}
    node = '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node'
    esbuild = '/workspace/scratch/indoor-runtime/node_modules/@esbuild/linux-x64/bin/esbuild'
    if esbuild not in pins or node not in pins:
        raise ValueError('actual native builder and Node must already be qualified')
    freeze_path = HERE / 'private-source-freeze-v1.json'
    freeze_sha = write(freeze_path, {'protocol': 'existing-private-exact-source-comparison-freeze-v1',
        'base_freeze_sha256': need, 'base_pins_reused_without_new_tool_hash_sweep': True,
        'pins': list(pins.values()), 'node_modules_alias': base['node_modules_alias'],
        'dependency_scope': base['dependency_limit'], 'raw_private_input_in_pins': False,
        'private_input_body_read': False, 'handoff_sha256': digest(handoff_body),
        'source_only_peak_rss_bytes': resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024})
    plan_path = HERE / 'private-equivalence-disabled-plan-v1.json'
    plan_sha = write(plan_path, {'protocol': 'existing-private-phone-exact-input-equivalence-v1', 'enabled': False,
        'status': 'DISABLED_UNRUN; source-only preparation; actual raw access requires exact root runtime GO',
        'root': str(ROOT), 'freeze_path': str(freeze_path), 'freeze_sha256': freeze_sha,
        'forecast_other_growth_bytes': None, 'output_path': '/dev/shm/walkthu-accessible-private-equivalence-20261018-a',
        'node_path': node, 'esbuild_path': esbuild, 'entry_path': str(HERE / 'private-equivalence.ts'),
        'external_handoff_path': str(handoff), 'external_handoff_sha256': digest(handoff_body),
        'private_input_sha256': 'f2347fd70993b812338eb6d045ea123c38aed54ee62d7dc25e5cefd047015fc1',
        'private_input_bytes': 1759280, 'expected_complete_events': 6567, 'expected_accepted_acceleration': 1613,
        'prior_known_regression': {'complete_windows': 763, 'periodic_dynamic_candidates': 366,
                                   'low_variation_candidates': 122, 'ambiguous_unknown': 275, 'reset_outputs': 1},
        'authored_controls_before_private': 12, 'complete_file_required': True, 'numeric_tolerance': 0,
        'lineage_difference': {'prior_manual_adapter_epoch': 'identity', 'new_api_adapter_epoch': 'one-existing-recording',
            'comparison_only': 'validate both lineage values; compare every other input/provenance field and all numerical/status/reset output exactly',
            'raw_clock_identity_epoch_or_values_changed': False},
        'resource': {'cpu_affinity': [0], 'combined_owned_RSS_bytes': 128 * 1024**2,
            'owner_soft_AS_bytes': 96 * 1024**2, 'node_heap_MiB': 64, 'node_virtual_memory': 'V8 address cage unbounded; combined RSS is measured',
            'whole_seconds': 30, 'work_seconds': 20, 'output_cap_bytes': 4 * 1024**2,
            'inside_reserve_bytes': 1024**3, 'strict_ceiling_bytes': 15 * 1024**3},
        'output_scope': 'safe aggregate proof only; no raw source/body/path/time/vector/coordinate values or test failure values',
        'no_new_trace_download_or_upload': True, 'physical_FPR': None, 'hardware_or_position_or_heading_or_floor_qualification': False})
    ast.parse((HERE / 'private-run.py').read_text())
    if resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024 > 48 * 1024**2:
        raise RuntimeError('source-only RSS exceeded authorized 48 MiB')
    print(json.dumps({'private_source_freeze_sha256': freeze_sha, 'disabled_plan_sha256': plan_sha,
        'pins': len(pins), 'private_body_read': False,
        'source_only_peak_rss_bytes': resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024}))


if __name__ == '__main__':
    main()
