"""Bounded source, release and durable lifecycle checks for the new method."""
import hashlib
import json
import math
import os
from pathlib import Path
import sys
import time
import uuid

HERE = Path(__file__).resolve().parent
DIAGNOSTIC = HERE.parent
LEGACY = DIAGNOSTIC.parent / 'openvins-calibration'
sys.path[:0] = [str(DIAGNOSTIC), str(LEGACY)]
from posthoc_runtime_contract import check_deadline, digest, identity
from replay import durable_json

EXTERNAL = Path('/workspace/scratch/openvins-innovation-external')
OLD_EXTERNAL = Path('/workspace/scratch/openvins-calibration-external')
DIAGNOSTIC_FREEZE = '91df41de58be997e9204becd091addf3a6b2ff6488e650c913c3bd2b00b14202'
DIAGNOSTIC_ACK = '768420f15d231d82f60d41468321480cdde833ba1a75216b5fc0a0178aa97620'
ORIGINAL_NATIVE_WALL = 1508.8604496509797
PYTHON = '/workspace/scratch/rgbd-odometry-venv/bin/python'
CASES = ((.25, False), (.25, True), (.5, False), (.5, True), (1., False), (1., True))


def read_json(path, deadline, expected=None):
    path = Path(path)
    check_deadline(deadline)
    if path.is_symlink() or not path.is_file() or path.stat().st_size > 16 * 1024**2:
        raise ValueError('Bounded regular metadata file required')
    data = path.read_bytes()
    check_deadline(deadline)
    if len(data) > 16 * 1024**2:
        raise ValueError('Metadata grew beyond fixed byte cap')
    if expected is not None and hashlib.sha256(data).hexdigest() != expected:
        raise ValueError('Pinned metadata identity changed')
    return json.loads(data, parse_constant=lambda _: (_ for _ in ()).throw(ValueError('Nonfinite metadata')))


def pinned(record, deadline):
    path = Path(record['path'])
    if not path.is_absolute() or len(record['sha256']) != 64:
        raise ValueError('Absolute pinned metadata path required')
    return read_json(path, deadline, record['sha256'])


def source_guard(deadline):
    frozen = read_json(HERE / 'freeze.json', deadline)
    for name, expected in frozen['source_files'].items():
        if digest(HERE / name, deadline) != expected:
            raise ValueError('Continuation source changed')
    for name, expected in frozen['legacy_source_files'].items():
        if digest(LEGACY / name, deadline) != expected:
            raise ValueError('Immutable imported helper changed')
    report = frozen['report']
    if digest(HERE.parents[2] / report['path'], deadline) != report['sha256']:
        raise ValueError('Reviewed continuation report changed')
    diagnostic = read_json(DIAGNOSTIC / 'source-freeze.json', deadline, DIAGNOSTIC_FREEZE)
    for name, expected in diagnostic['owned_files'].items():
        if digest(DIAGNOSTIC / name, deadline) != expected:
            raise ValueError('Reviewed diagnostic source changed')
    ack = read_json(DIAGNOSTIC / 'results/independent-source-final.json', deadline, DIAGNOSTIC_ACK)
    if ack['status'] != 'source-ack-only' or ack['source_freeze_sha256'] != DIAGNOSTIC_FREEZE:
        raise ValueError('Diagnostic source ACK differs')
    interpreter = diagnostic['interpreter']
    if (sys.executable != PYTHON or Path(sys.executable).resolve() != Path(interpreter['resolved']) or
            sys.version != interpreter['version'] or
            digest(interpreter['resolved'], deadline) != interpreter['resolved_executable_sha256'] or
            digest(interpreter['venv_config'], deadline) != interpreter['venv_config_sha256']):
        raise ValueError('Pinned interpreter differs')
    return frozen, digest(HERE / 'freeze.json', deadline)


def release(path, expected, phase, deadline):
    frozen, freeze_hash = source_guard(deadline)
    binding = read_json(path, deadline, expected)
    if (binding.get('schema') != 'walkthu-openvins-innovation-release-v1' or
            binding.get('released_phase') != phase or binding.get('execute') is not True or
            binding.get('freeze_sha256') != freeze_hash):
        raise ValueError('Separate explicit phase release absent')
    review = pinned(binding['source_review'], deadline)
    if (review.get('schema') != 'walkthu-openvins-innovation-continuation-source-review-v1' or
            review.get('status') != 'source-ack-only' or review.get('freeze_sha256') != freeze_hash or
            review.get('source_files') != frozen['source_files']):
        raise ValueError('Exact continuation source review absent')
    controls = pinned(binding['controls_review'], deadline)
    if (controls.get('schema') != 'walkthu-openvins-innovation-continuation-controls-review-v1' or
            controls.get('passed') is not True or controls.get('freeze_sha256') != freeze_hash or
            controls.get('python21_passed') is not True or controls.get('cpp_ownership_passed') is not True or
            controls.get('continuation_controls_passed') is not True):
        raise ValueError('Actual authored control admission absent')
    return binding, frozen, freeze_hash


def fresh_attempt(phase, started, bootstrap_root=None):
    parent = EXTERNAL / (phase + '-attempts')
    parent.mkdir(exist_ok=True)
    # Even a crash before the first receipt is an attempt, never a free retry.
    if bootstrap_root is None:
        if any(parent.iterdir()): raise ValueError('Existing phase state prevents any repeated attempt')
        root = parent / str(uuid.uuid4()); root.mkdir()
    else:
        root = Path(bootstrap_root)
        if root.parent != parent or root.is_symlink() or list(parent.iterdir()) != [root]:
            raise ValueError('Exact one-shot bootstrap attempt handoff absent')
        preliminary = read_json(root / 'receipt.json', started + (60 if phase == 'hook-build' else 90))
        if (preliminary.get('phase') != phase or preliminary.get('status') != 'bootstrap-verified-entry-outcome-pending' or
                preliminary.get('started_host_monotonic_s') != started):
            raise ValueError('Bootstrap marker is orphaned or belongs to another invocation')
    result = {'schema': 'walkthu-openvins-innovation-' + phase + '-v1', 'status': 'pending',
              'phase': phase, 'attempt': root.name, 'started_host_monotonic_s': started,
              'no_children_remaining': True, 'original_native_stage_status': 'failed',
              'original_native_cumulative_wall_s': ORIGINAL_NATIVE_WALL,
              'native_qualified_positions': 0, 'metric_provider_qualified': False,
              'seed_selected': None, 'reference_K_GT_pose_labels_opened': False}
    durable_json(root / 'receipt.json', result)
    return root, result


def terminal(root, result, started, cap):
    result.update(wall_s=time.monotonic() - started, cap_s=cap,
                  persisted_wall_is_lower_bound=True, mandatory_postwrite_stdout_required=True)
    result['within_budget'] = result['wall_s'] <= cap
    if not result['within_budget']: result['status'] = 'failed'
    durable_json(root / 'receipt.json', result)
    wall = time.monotonic() - started
    if wall > cap:
        result.update(status='failed', within_budget=False, wall_s=wall)
        durable_json(root / 'receipt.json', result)
        wall = time.monotonic() - started
    observation = {'schema': 'walkthu-openvins-innovation-terminal-v1', 'status': result['status'],
                   'receipt': str(root / 'receipt.json'), 'receipt_sha256': digest(root / 'receipt.json', time.monotonic() + 2),
                   'whole_stage_wall_s': None, 'cap_s': cap, 'within_budget': None,
                   'after_all_terminal_durable_writes': True, 'no_children_remaining': result['no_children_remaining']}
    # Include the receipt hash operation in the final observation too.
    wall = time.monotonic() - started
    observation.update(whole_stage_wall_s=wall, within_budget=wall <= cap)
    if wall > cap: observation['status'] = 'failed'
    print(json.dumps(observation, allow_nan=False), flush=True)
    return observation


def terminal_admission(receipt, observed, expected_status, cap):
    walls = (receipt.get('wall_s'), observed.get('whole_stage_wall_s'))
    if any(type(value) not in (int, float) or not math.isfinite(value) for value in walls):
        raise ValueError('Actual wall observations must be finite nonboolean numbers')
    if (receipt.get('status') != expected_status or observed.get('status') != expected_status or
            receipt.get('no_children_remaining') is not True or observed.get('no_children_remaining') is not True or
            receipt.get('within_budget') is not True or observed.get('within_budget') is not True or
            receipt.get('cap_s') != cap or observed.get('cap_s') != cap or
            observed.get('after_all_terminal_durable_writes') is not True or
            not 0 <= receipt['wall_s'] <= observed['whole_stage_wall_s'] <= cap):
        raise ValueError('Actual durable receipt and terminal timing do not admit this phase')


def environment(library):
    prefix = OLD_EXTERNAL / 'native-prefix/usr/lib/x86_64-linux-gnu'
    env = os.environ.copy()
    # Ambient diagnostic paths/preload/compiler search settings cannot select inputs.
    for name in ('LD_PRELOAD', 'LD_AUDIT', 'CPATH', 'CPLUS_INCLUDE_PATH', 'C_INCLUDE_PATH',
                 'LIBRARY_PATH', 'COMPILER_PATH', 'GCC_EXEC_PREFIX', 'WALKTHU_INNOVATION_DIAGNOSTIC_PATH'):
        env.pop(name, None)
    env['LD_LIBRARY_PATH'] = ':'.join(map(str, [library, prefix / 'blas', prefix / 'lapack', prefix])) + ':/usr/lib/x86_64-linux-gnu'
    env['PATH'] = '/usr/bin:/bin'
    env.update(OMP_NUM_THREADS='1', OPENBLAS_NUM_THREADS='1', BLAS_NUM_THREADS='1', PYTHONDONTWRITEBYTECODE='1')
    return env
