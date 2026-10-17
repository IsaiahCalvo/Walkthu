"""Bounded offline reference join; no matcher, training or policy execution."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import resource
import sys
import time
import types
import uuid

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
PYTHON = '/workspace/scratch/rgbd-odometry-venv/bin/python'
MIB = 1024**2
OWNER = REPO/'experiments/learned-revisit-ambiguity-support/execution-watchdog-v4/run_actual.py'
OWNER_SHA256 = '32f031f6c13aa05fae0b1ae6c2b9f53e9c1b1a8dc34a7f9a91bbbf5cf81107d8'


def main():
    started = time.monotonic()
    resource.setrlimit(resource.RLIMIT_AS, (2*1024*MIB, 2*1024*MIB))
    resource.setrlimit(resource.RLIMIT_FSIZE, (8*MIB, 8*MIB))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--execute', action='store_true')
    parser.add_argument('--expected-plan-sha256', required=True)
    parser.add_argument('--full-gate-growth-reserve-bytes', required=True, type=int)
    parser.add_argument('--full-gate-reserve-basis', required=True)
    parser.add_argument('--full-gate-inactive', action='store_true')
    args = parser.parse_args()
    valid = (args.full_gate_growth_reserve_bytes > 0 and not args.full_gate_inactive or
             args.full_gate_growth_reserve_bytes == 0 and args.full_gate_inactive)
    if not args.execute or not valid or not 1 <= len(args.full_gate_reserve_basis) <= 256:
        parser.error('root runtime release and explicit joint reserve/inactive basis required')
    body = OWNER.read_bytes()
    if hashlib.sha256(body).hexdigest() != OWNER_SHA256:
        raise RuntimeError('reviewed source ownership helper differs')
    owner = types.ModuleType('checked_clique_research_owner'); owner.__file__ = str(OWNER)
    exec(compile(body, str(OWNER), 'exec'), owner.__dict__)
    output = Path('/workspace/scratch/learned-revisit-clique-offline-join-output-v1')/('supervision-'+str(uuid.uuid4()))
    def probe(path):
        stat = dict(line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
        events = dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
        def free(p):
            v = os.statvfs(p); return v.f_bavail*v.f_frsize
        used = sum(int(stat[k]) for k in ('anon', 'shmem', 'kernel'))
        if path.parent.exists():
            files = [p for p in path.parent.rglob('*') if p.is_file() or p.is_symlink()]
            if any(p.is_symlink() or p.stat().st_size >= 8*MIB for p in files) or sum(p.stat().st_size for p in files) >= 32*MIB:
                raise RuntimeError('bounded research output cap')
        return {'forecast': used+3200*MIB+args.full_gate_growth_reserve_bytes,
            'full_gate_remaining_growth_reserve_bytes': args.full_gate_growth_reserve_bytes,
            'full_gate_reserve_basis': args.full_gate_reserve_basis,
            'full_gate_inactive_declared_by_root': args.full_gate_inactive,
            'oom': int(events['oom']), 'oom_kill': int(events['oom_kill']),
            'tmp_free': free('/tmp'), 'source_free': free(REPO),
            'output_free': free(path) if path.exists() else None}
    argv = [PYTHON, '-B', str(HERE/'worker.py'), '--execute', '--expected-plan-sha256', args.expected_plan_sha256]
    result = owner.supervise(argv, output, args.expected_plan_sha256, started=started,
                             budgets=(160, 12, 6, 2), probe=probe)
    os.set_blocking(sys.stdout.fileno(), False)
    try:
        body = (json.dumps(result, sort_keys=True)+'\n').encode()
        if len(body) > 4096 or os.write(sys.stdout.fileno(), body) != len(body):
            return 1
    except (BlockingIOError, BrokenPipeError):
        return 1
    return 0 if result['status'] == 'passed' and time.monotonic()-started < 180 else 1


if __name__ == '__main__':
    raise SystemExit(main())
