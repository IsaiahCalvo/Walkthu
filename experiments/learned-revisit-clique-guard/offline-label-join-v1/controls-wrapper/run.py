"""Bounded15 authored offline-join controls only; no cached reference access."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import resource
import subprocess
import sys
import time
import types
import uuid

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
PYTHON = '/workspace/scratch/rgbd-odometry-venv/bin/python'
MIB = 1024**2
# The parent reviews this exact small ownership helper before the command. All
# larger transitive source checks happen inside its watched worker command.
OWNER = REPO/'experiments/learned-revisit-ambiguity-support/execution-watchdog-v4/run_actual.py'
OWNER_SHA256 = '32f031f6c13aa05fae0b1ae6c2b9f53e9c1b1a8dc34a7f9a91bbbf5cf81107d8'


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write(path, value):
    with path.open('w') as stream:
        json.dump(value, stream, sort_keys=True, indent=2)
        stream.write('\n'); stream.flush(); os.fsync(stream.fileno())


def verified_plan(expected):
    body = (HERE/'plan.json').read_bytes()
    if hashlib.sha256(body).hexdigest() != expected:
        raise RuntimeError('externally expected controls plan differs')
    plan = json.loads(body)
    for relative, pin in plan['source_sha256'].items():
        if sha(REPO/relative) != pin:
            raise RuntimeError('reviewed control source differs')
    if sha(Path(PYTHON).resolve()) != plan['python_resolved_sha256']:
        raise RuntimeError('controls interpreter differs')
    return plan


def worker(output, expected, joint_bytes, joint_basis, full_gate_inactive):
    # Every checked file is source/aggregate metadata, never raw/NumPy libraries.
    plan = verified_plan(expected)
    receipt = {'schema': 'walkthu-magnetic-support15-controls-worker-v1', 'status': 'pending',
        'source_unchanged': False, 'child_exit': None, 'expected_tests': 15,
        'full_gate_remaining_growth_reserve_bytes': joint_bytes, 'full_gate_reserve_basis': joint_basis,
        'full_gate_inactive_declared_by_root': full_gate_inactive,
        'steps': [{'status': 'not-executed', 'expected_tests': row['expected_tests']} for row in plan['commands']],
        'raw_or_reference_execution': False, 'authored_fixtures_only': True}
    destination = output/'controls-worker.json'; write(destination, receipt)
    try:
        for i, command in enumerate(plan['commands']):
            step = receipt['steps'][i]; step.update(status='started', argv=command['argv']); write(destination, receipt)
            log = output/f'controls-{i}.log'
            with log.open('wb') as stream:
                child = subprocess.Popen(command['argv'], cwd=REPO, stdout=stream, stderr=subprocess.STDOUT)
                step['pid'] = child.pid; write(destination, receipt)
                code = child.wait()
            step['actual_exit'] = code
            text = log.read_text()
            if code != 0 or len(re.findall(r'^Ran '+str(command['expected_tests'])+r' tests in ', text, re.M)) != 1 or not re.search(r'^OK$', text, re.M):
                step['status'] = 'failed'; write(destination, receipt)
                raise RuntimeError('all authored controls must pass with exact count')
            step['status'] = 'completed'; step['log_sha256'] = sha(log); write(destination, receipt)
        verified_plan(expected)
        receipt.update(status='passed', source_unchanged=True, child_exit=0)
    except BaseException as error:
        receipt.update(status='failed', error_type=type(error).__name__, error=str(error), child_exit=1)
    write(destination, receipt)
    print(json.dumps({'receipt': str(destination), 'sha256': sha(destination)}), flush=True)
    return receipt['child_exit']


def main():
    started = time.monotonic()
    resource.setrlimit(resource.RLIMIT_AS, (512*MIB, 512*MIB))
    resource.setrlimit(resource.RLIMIT_FSIZE, (8*MIB, 8*MIB))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--execute-controls', action='store_true')
    parser.add_argument('--expected-plan-sha256', required=True)
    parser.add_argument('--full-gate-growth-reserve-bytes', required=True, type=int)
    parser.add_argument('--full-gate-reserve-basis', required=True)
    parser.add_argument('--full-gate-inactive', action='store_true')
    parser.add_argument('--worker-output', type=Path)
    args = parser.parse_args()
    valid_reserve = (args.full_gate_growth_reserve_bytes > 0 and not args.full_gate_inactive or
                     args.full_gate_growth_reserve_bytes == 0 and args.full_gate_inactive)
    if not args.execute_controls or not valid_reserve or not 1 <= len(args.full_gate_reserve_basis) <= 256:
        parser.error('positive active-gate reserve OR root-declared inactive gate with explicit zero/basis required')
    if args.worker_output is not None:
        return worker(args.worker_output, args.expected_plan_sha256, args.full_gate_growth_reserve_bytes,
                      args.full_gate_reserve_basis, args.full_gate_inactive)
    body = OWNER.read_bytes()
    if hashlib.sha256(body).hexdigest() != OWNER_SHA256:
        raise RuntimeError('reviewed ownership wrapper source differs')
    owner = types.ModuleType('reviewed_controls_owner'); owner.__file__ = str(OWNER)
    exec(compile(body, str(OWNER), 'exec'), owner.__dict__)
    output = Path('/tmp')/('walkthu-learned-support-v4-controls-'+str(uuid.uuid4()))/'supervision'
    os.environ['TMPDIR'] = str(output)  # Bootstrap creates it before any test starts.
    def probe(path):
        stat = dict(line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
        events = dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
        def free(p):
            s = os.statvfs(p); return s.f_bavail*s.f_frsize
        tmp = free('/tmp')
        # Keep512MiB untouched plus32MiB outputs+16MiB publication margin even
        # while running. This is deliberately stronger than the minimum reserve.
        if tmp < 560*MIB:
            raise RuntimeError('controls tmp reserve plus prospective outputs unavailable')
        total = sum(int(stat[k]) for k in ('anon', 'shmem', 'kernel'))
        if path.exists():
            files = [p for p in path.rglob('*') if p.is_file() or p.is_symlink()]
            if any(p.is_symlink() or p.stat().st_size >= 8*MIB for p in files) or sum(p.stat().st_size for p in files) >= 32*MIB:
                raise RuntimeError('controls external output cap')
        # Declared512MiB incremental estimate for the serialized authored tree,
        # root128MiB, safety256MiB AND active full-gate remaining growth. This is
        # not a sum-of-address-space bound or an OS memory reservation.
        return {'forecast': total+896*MIB+args.full_gate_growth_reserve_bytes,
            'anon_shmem_kernel': total, 'anon': int(stat['anon']), 'shmem': int(stat['shmem']), 'kernel': int(stat['kernel']),
            'own_root_safety_growth_bytes': 896*MIB,
            'full_gate_remaining_growth_reserve_bytes': args.full_gate_growth_reserve_bytes,
            'full_gate_reserve_basis': args.full_gate_reserve_basis,
            'full_gate_inactive_declared_by_root': args.full_gate_inactive,
            'oom': int(events['oom']), 'oom_kill': int(events['oom_kill']),
            'tmp_free': tmp, 'source_free': free(REPO),
            'output_free': free(path) if path.exists() else None}
    argv = [PYTHON, '-B', str(Path(__file__).resolve()), '--execute-controls', '--expected-plan-sha256', args.expected_plan_sha256,
        '--full-gate-growth-reserve-bytes', str(args.full_gate_growth_reserve_bytes),
        '--full-gate-reserve-basis', args.full_gate_reserve_basis, '--worker-output', str(output)]
    if args.full_gate_inactive:
        argv.append('--full-gate-inactive')
    # Source pin checks, both test commands and worker publication all run inside
    # the reviewed owner. No matcher/reference command exists in this dispatcher.
    result = owner.supervise(argv, output, args.expected_plan_sha256, started=started,
                             budgets=(50, 6, 3, 1), probe=probe)
    result['full_gate_remaining_growth_reserve_bytes'] = args.full_gate_growth_reserve_bytes
    result['full_gate_reserve_basis'] = args.full_gate_reserve_basis
    result['full_gate_inactive_declared_by_root'] = args.full_gate_inactive
    os.set_blocking(sys.stdout.fileno(), False)
    try:
        body = (json.dumps(result, sort_keys=True)+'\n').encode()
        if len(body) > 4096 or os.write(sys.stdout.fileno(), body) != len(body):
            return 1
    except (BlockingIOError, BrokenPipeError):
        return 1
    return 0 if result['status'] == 'passed' and time.monotonic()-started < 60 else 1


if __name__ == '__main__':
    raise SystemExit(main())
