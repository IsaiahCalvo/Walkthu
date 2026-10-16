"""MIT additive admission for the original seven native authored parity jobs.

Only source-freeze and authored mocked controls are permitted before compilation.
seal/run require a completed exact-cache stage, independent compiled audit and
separate parent CPU authorization. The original failed build is never rewritten.
"""
import argparse
import importlib.util
import json
import math
from pathlib import Path
import struct
import time
import uuid

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('exact_cache_method', HERE / 'continuation.py')
continuation = importlib.util.module_from_spec(spec)
spec.loader.exec_module(continuation)
original = continuation.original
ROOT = original.ROOT
RESULTS = HERE / 'results'
SOURCE_FREEZE = HERE / 'runtime-method-freeze.json'
BINARY_FREEZE = RESULTS / 'runtime-binaries-freeze.json'
COMPILED_AUDIT = RESULTS / 'continuation-compiled-independent-audit.json'
BUILD_RECEIPT = RESULTS / 'continuation-build.json'
RESULT_NAME = 'admitted-native-runtime.json'
CASES = ['nominal', 'empty', 'frozen']
JOBS = list(original.JOBS)
SOURCE_FILES = ['runtime_admission.py', 'runtime-admission-method.md',
                'test_runtime_admission.py', 'native-freeze.json', 'continuation-freeze.json']
sha = continuation.sha


def source_freeze():
    files = [HERE / name for name in SOURCE_FILES]
    value = {'status': 'source-frozen-before-any-authored-comparison-output',
             'files_sha256': continuation.hash_files(files), 'jobs': JOBS,
             'runtime_child_wall_cap_s': 30, 'native_qualified_positions': 0,
             'actual_binary_hashes_deferred_until_completed_independent_audit': True}
    SOURCE_FREEZE.write_text(json.dumps(value, indent=2) + '\n')


def verify_source():
    value = json.loads(SOURCE_FREEZE.read_text())
    if set(value.get('files_sha256', {})) != {str(HERE / name) for name in SOURCE_FILES}:
        raise ValueError('Complete current runtime method source pins required')
    continuation.check_hashes(value['files_sha256'])
    if value['jobs'] != [list(job) for job in JOBS]:
        raise ValueError('All original seven jobs required')
    return value


def require_complete_audited_build(receipt, audit, receipt_sha, stage_sha):
    targets = set(continuation.TARGETS)
    if receipt.get('passed') is not True or receipt.get('status') != 'passed':
        raise ValueError('Completed exact-cache stage required')
    if receipt.get('source_freeze_sha256') != stage_sha:
        raise ValueError('Completed stage used another source freeze')
    wall = receipt.get('inclusive_wall_s')
    if type(wall) not in [int, float] or not math.isfinite(wall) or not 0 <= wall <= 180 or receipt.get('child', {}).get('exit_code') != 0:
        raise ValueError('Completed exact-cache stage must satisfy its unchanged180s budget')
    if set(receipt.get('binaries_sha256', {})) != targets or not receipt.get('actual_dependency_files_sha256'):
        raise ValueError('Complete four-binary and actual dependency manifest required')
    if receipt.get('runtime_launched') is not False or any(x.get('status') != 'not-executed' for x in receipt.get('jobs', {}).values()) or set(receipt.get('jobs', {})) != {t + '-' + m for t, m in JOBS}:
        raise ValueError('No comparison may precede independent compiled admission')
    expected = {'schema': 'walkthu-basalt-frontend-independent-compiled-admission-v1',
                'passed': True, 'compiled_receipt_sha256': receipt_sha,
                'continuation_source_freeze_sha256': stage_sha,
                'binaries_sha256': receipt['binaries_sha256'],
                'actual_dependency_files_sha256': receipt['actual_dependency_files_sha256'],
                'native_qualified_positions': 0}
    if any(audit.get(k) != v for k, v in expected.items()) or audit.get('passed') is not True:
        raise ValueError('Independent compiled closure audit does not admit exact complete stage')


def complete_current_stage():
    verify_source()
    frozen = continuation.verify()
    receipt = json.loads(BUILD_RECEIPT.read_text())
    audit = json.loads(COMPILED_AUDIT.read_text())
    require_complete_audited_build(receipt, audit, sha(BUILD_RECEIPT), sha(continuation.FREEZE))
    continuation.check_hashes(receipt['actual_dependency_files_sha256'])
    for target, digest in receipt['binaries_sha256'].items():
        if sha(continuation.BUILD / target) != digest:
            raise ValueError('Admitted binary changed')
    actual = continuation.check_compiled_closure(frozen)
    if any(actual[k] != receipt[k] for k in actual):
        raise ValueError('Actual current compiled closure differs from audited stage')
    return receipt


def seal():
    """Future-only actual hash freeze, after genuine completed independent audit."""
    if BINARY_FREEZE.exists():
        raise ValueError('Actual runtime binary freeze already exists; no overwrite')
    receipt = complete_current_stage()
    files = [SOURCE_FREEZE, continuation.FREEZE, BUILD_RECEIPT, COMPILED_AUDIT]
    files += [continuation.BUILD / target for target in continuation.TARGETS]
    files += [Path(path) for path in receipt['actual_dependency_files_sha256']]
    original.save(BINARY_FREEZE.name, {'status': 'actual-complete-independently-audited-runtime-inputs',
                                     'files_sha256': continuation.hash_files(files),
                                     'binaries_sha256': receipt['binaries_sha256'],
                                     'native_qualified_positions': 0})


def verify_admission():
    frozen = json.loads(BINARY_FREEZE.read_text())
    continuation.check_hashes(frozen['files_sha256'])
    receipt = complete_current_stage()
    if frozen.get('binaries_sha256') != receipt['binaries_sha256']:
        raise ValueError('Runtime binary freeze differs from independently audited stage')
    required = {str(p) for p in [SOURCE_FREEZE, continuation.FREEZE, BUILD_RECEIPT, COMPILED_AUDIT]}
    required |= {str(continuation.BUILD / target) for target in continuation.TARGETS}
    required |= set(receipt['actual_dependency_files_sha256'])
    if set(frozen['files_sha256']) != required:
        raise ValueError('Actual runtime freeze must pin complete receipt/audit/source/binary closure')
    return frozen


def inspect_binary(path):
    """Validate all original serialized fields; return aggregates, never rows."""
    if path.stat().st_size > 32 * 1024 * 1024:
        raise ValueError('Binary output exceeds32MiB')
    data = path.read_bytes()
    offset = 0
    zero_seen = False
    maxima = {}
    for kind in CASES:
        maximum = 0
        for frame in range(16):
            if offset + 16 > len(data):
                raise ValueError('Missing authored frame header')
            source_ns, count = struct.unpack_from('<qQ', data, offset)
            offset += 16
            if source_ns != 1000000000 + frame * 50000000 or count > 16 * 48:
                raise ValueError('Authored clock/count contract')
            maximum = max(maximum, count)
            previous = -1
            first_id = None
            for _ in range(count):
                if offset + 32 > len(data):
                    raise ValueError('Truncated ID/affine record')
                identity, *affine = struct.unpack_from('<Q6f', data, offset)
                offset += 32
                if identity > 2147483647 or identity <= previous or not all(math.isfinite(x) for x in affine):
                    raise ValueError('Ordered unchanged ID/full affine contract')
                if first_id is None:
                    first_id = identity
                previous = identity
                zero_seen |= identity == 0
            if frame == 0 and kind != 'empty' and first_id != 0:
                raise ValueError('Original nonempty frontend ID0 must remain unchanged')
        if kind == 'empty' and maximum != 0:
            raise ValueError('Empty authored image unexpectedly yielded features')
        maxima[kind] = maximum
    if offset != len(data) or not zero_seen:
        raise ValueError('Complete48-frame output and original ID0 required')
    return {'frames': 48, 'source_ns_exact': True, 'full_ordered_fields_valid': True,
            'raw_zero_id_preserved': zero_seen, 'maximum_current_ids_by_case': maxima}


def validate_aggregate(target, mode, aggregate):
    if aggregate.get('native_qualified_positions') != 0:
        raise ValueError('No native qualification in authored comparisons')
    if target == 'detector_compare':
        if aggregate.get('passed') is not True or aggregate.get('fast_comparisons') != 160 or aggregate.get('grid_comparisons') != 56 or aggregate.get('failures') != []:
            raise ValueError('Complete original detector matrix failed')
        return
    if aggregate.get('source_ns_exact') is not True or set(aggregate.get('cases', {})) != set(CASES):
        raise ValueError('Complete three-case frontend aggregate required')
    for value in aggregate['cases'].values():
        if value.get('frames') != 16 or value.get('native_qualified_positions') != 0:
            raise ValueError('Complete frontend frame denominator required')
    if mode == 'disabled' and aggregate.get('opencv_use_optimized') is not False:
        raise ValueError('Optimized-disabled job did not disable optimization')


def persist(state, folder):
    if not state.get('passed'):
        original.save(RESULT_NAME, state)
    original.checked_persist(folder / 'receipt.json', state)
    if state.get('passed'):
        original.save(RESULT_NAME, state)


def execute(state, folder):
    verify_admission()
    used = 0.0
    returned_child_wall = 0.0
    for target, mode in JOBS:
        key = target + '-' + mode
        record = state['jobs'][key]
        output = folder / (key + '.bin')
        unknown_outcome = False
        try:
            args = [continuation.BUILD / target]
            if target != 'detector_compare':
                args += [original.CACHE / 'source/data/tumvi_512_ds_calib.json', output]
                if mode == 'disabled':
                    args.append('disable-optimized')
            if 30 - used <= 4:
                raise ValueError('Budget exhausted before helper entry;4s cleanup reservation required')
            record['command_entered'] = True
            call_started = time.monotonic()
            try:
                record['child'] = original.command(args, folder / (key + '.log'), 30 - used)
                reported = record['child']['wall_s']
                if type(reported) not in [int, float] or not math.isfinite(reported) or reported < 0:
                    raise ValueError('Returned child wall time is invalid')
            except Exception:
                unknown_outcome = True
                record.update(status='launch-or-exit-unknown', spawn_proven=False,
                              launch_may_have_occurred=True, exit_code_known=False, cleanup_proven=False)
                state['runtime_child_wall_s_sum_complete'] = False
                state['further_spawns_aborted_on_unknown_outcome'] = True
                raise
            finally:
                elapsed = time.monotonic() - call_started
                record['controller_call_wall_s'] = elapsed
                record['charged_wall_s'] = max(elapsed, record.get('child', {}).get('wall_s', 0)) if not unknown_outcome else elapsed
                used += record['charged_wall_s']
                state['runtime_charged_wall_s_sum'] = used
            returned_child_wall += reported
            state['runtime_child_wall_s_sum'] = returned_child_wall
            record['disk_after_child'] = original.disk_snapshot()
            original.enforce_disk(record['disk_after_child'])
            log = folder / (key + '.log')
            if log.stat().st_size > 1024 * 1024:
                raise ValueError('Aggregate log exceeds1MiB')
            record['aggregate'] = json.loads(log.read_text())
            validate_aggregate(target, mode, record['aggregate'])
            if target != 'detector_compare':
                record['binary_validation'] = inspect_binary(output)
            record['status'] = 'completed' if record['child']['exit_code'] == 0 else 'failed'
        except Exception as error:
            record.update(status=record['status'] if unknown_outcome else ('failed-output' if 'child' in record else 'not-executed'), error=str(error))
        finally:
            if output.exists():
                record.update(binary_output_sha256=sha(output), binary_output_bytes=output.stat().st_size)
        persist(state, folder)
        original.enforce_disk()
        if unknown_outcome:
            state['further_spawns_aborted_on_unknown_outcome'] = True
            # The helper may have raised after spawning or during cleanup. No
            # later job can consume a fresh allowance; independent owned-process
            # inspection/cleanup is required before CPU can be released.
            break
    frontend = [state['jobs'][t + '-' + m] for t, m in JOBS if t != 'detector_compare']
    hashes = [x.get('binary_output_sha256') for x in frontend]
    cases = [x.get('aggregate', {}).get('cases') for x in frontend]
    state['all_six_full_ordered_outputs_identical'] = None not in hashes and len(set(hashes)) == 1
    state['all_six_case_aggregates_identical'] = None not in cases and all(x == cases[0] for x in cases)
    state['passed'] = all(x['status'] == 'completed' for x in state['jobs'].values()) and state['all_six_full_ordered_outputs_identical'] and state['all_six_case_aggregates_identical'] and used <= 30
    state['status'] = 'passed' if state['passed'] else 'failed'
    verify_admission()
    state['disk_before_publication'] = original.enforce_disk()
    persist(state, folder)


def run():
    identity = uuid.uuid4().hex
    folder = ROOT / 'admitted-native-runs' / identity
    state = {'run_id': identity, 'status': 'pending', 'passed': False,
             'runtime_child_wall_s_sum': 0, 'runtime_child_cap_s': 30,
             'runtime_charged_wall_s_sum': 0, 'runtime_child_wall_s_sum_complete': True,
             'native_qualified_positions': 0, 'public_sensor_data_read': False,
             'jobs': {t + '-' + m: {'status': 'not-executed'} for t, m in JOBS}}
    previous = RESULTS / RESULT_NAME
    if previous.exists():
        history = RESULTS / 'history'
        history.mkdir(exist_ok=True)
        (history / (identity + '-' + RESULT_NAME)).write_bytes(previous.read_bytes())
    original.save(RESULT_NAME, state)
    try:
        with (ROOT / 'native-admitted-runtime.claim').open('x') as claim:
            claim.write(identity + '\n')
        folder.mkdir(parents=True, exist_ok=False)
        persist(state, folder)
        state['runtime_binary_freeze_sha256'] = sha(BINARY_FREEZE)
        state['runtime_method_freeze_sha256'] = sha(SOURCE_FREEZE)
        execute(state, folder)
    except Exception as error:
        state.update(status='failed', passed=False, error_type=type(error).__name__, error=str(error),
                     disk_failure_snapshot=original.disk_snapshot())
        original.save(RESULT_NAME, state)
        if folder.exists():
            # Failed artifacts are retained; failure metadata can add small bytes
            # after the sampled aggregate, as in the frozen original policy.
            (folder / 'receipt.json').write_text(json.dumps(state, indent=2) + '\n')
    return 0 if state['passed'] else 1


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['source-freeze', 'source-verify', 'seal', 'verify', 'run'])
    action = parser.parse_args().action
    if action == 'run':
        raise SystemExit(run())
    {'source-freeze': source_freeze, 'source-verify': verify_source,
     'seal': seal, 'verify': verify_admission}[action]()
