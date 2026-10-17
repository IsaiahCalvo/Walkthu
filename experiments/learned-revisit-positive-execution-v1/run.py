# SPDX-License-Identifier: MIT
"""Exact-source outer I/O owner. Actual data remains held until a root lease."""
import time
START = time.monotonic()
import argparse
import hashlib
import json
import os
from pathlib import Path
import resource
import stat
import sys
import types

H = Path(__file__).resolve().parent
M = 1024**2


def main():
    q = argparse.ArgumentParser(); q.add_argument('--execute', action='store_true')
    q.add_argument('--stage', choices=['controls', 'actual'], required=True)
    q.add_argument('--plan', required=True); q.add_argument('--sha256', required=True)
    q.add_argument('--other-growth-bytes', type=int, required=True); q.add_argument('--reserve-basis', required=True)
    a = q.parse_args()
    if not a.execute or a.other_growth_bytes < 0 or not 1 <= len(a.reserve_basis) <= 256:
        raise ValueError('explicit-root-lease-and-current-concurrent-growth')
    plan_raw = Path(a.plan).read_bytes()
    if len(plan_raw) > 128*M or hashlib.sha256(plan_raw).hexdigest() != a.sha256:
        raise ValueError('externally-pinned-execution-plan')
    plan = json.loads(plan_raw); stage = plan['stages'][a.stage]
    if hashlib.sha256(Path(__file__).read_bytes()).hexdigest() != plan['entry_sha256']:
        raise ValueError('entry-source-drift')
    # One authenticated byte buffer, not hash(path) followed by another exec read.
    owner_raw = Path(plan['owner']['path']).read_bytes()
    if len(owner_raw) != plan['owner']['bytes'] or hashlib.sha256(owner_raw).hexdigest() != plan['owner']['sha256']:
        raise ValueError('reviewed-v4-owner-source-drift')
    owner = types.ModuleType('positive_execution_owned_io'); owner.__file__ = plan['owner']['path']
    exec(compile(owner_raw, owner.__file__, 'exec'), owner.__dict__)
    resource.setrlimit(resource.RLIMIT_AS, (512*M, 2*1024**3))
    owner.PYTHON = plan['interpreter']['path']
    owner_output = Path(stage['owner_output']); worker_output = Path(plan['worker_output'])
    roots = [owner_output.parent] + ([worker_output] if a.stage == 'actual' else [])
    if any(p.exists() or any(v.is_symlink() for v in p.parents) for p in roots):
        raise ValueError('one-shot-fresh-owned-output-and-no-symlink-ancestors')
    def limits(cap):
        def apply():
            os.sched_setaffinity(0, {1}); resource.setrlimit(resource.RLIMIT_AS, (cap, cap))
            resource.setrlimit(resource.RLIMIT_FSIZE, (M, M)); resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
        return apply
    owner.child_limits = limits(stage['AS_bytes']); owner.publisher_limits = limits(512*M)
    def sizes():
        total = 0
        for root in roots:
            if root.is_symlink(): raise ValueError('owned-output-symlink')
            if root.exists():
                for f in root.rglob('*'):
                    if f.is_symlink(): raise ValueError('owned-output-symlink')
                    mode = f.lstat().st_mode
                    if not (stat.S_ISREG(mode) or stat.S_ISDIR(mode)): raise ValueError('owned-output-special-file')
                    if stat.S_ISREG(mode):
                        n = f.stat().st_size
                        if n > M: raise ValueError('owned-one-MiB-file-cap')
                        total += n
        if total > 8*M: raise ValueError('owned-combined-eight-MiB-output-cap')
        return total
    def probe(_):
        stat = dict(line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
        events = dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
        def free(p): s = os.statvfs(p); return s.f_bavail*s.f_frsize
        ancestor = owner_output.parent
        while not ancestor.exists(): ancestor = ancestor.parent
        used = sum(int(stat[k]) for k in ('anon', 'shmem', 'kernel'))
        return {'forecast': used+stage['forecast_bytes']+a.other_growth_bytes,
            'anon_shmem_kernel': used, 'own_growth_bytes': stage['forecast_bytes'],
            'other_growth_bytes': a.other_growth_bytes, 'reserve_basis': a.reserve_basis,
            'oom': int(events['oom']), 'oom_kill': int(events['oom_kill']),
            'oom_group_kill': int(events.get('oom_group_kill', 0)),
            'tmp_free': free('/tmp'), 'source_free': free(H),
            'output_free': free(ancestor), 'owned_output_bytes': sizes()}
    def guard(sample, baseline, admission=False, prebootstrap=False):
        if (sample['forecast'] >= 15*1024**3 or sample['tmp_free'] < 512*M or
                sample['source_free'] < 128*M or sample['output_free'] < (136 if admission else 128)*M):
            raise ValueError('joint-memory-and-exact-filesystem-reserves')
        if baseline is not None and any(sample[k] != baseline[k] for k in ('oom', 'oom_kill', 'oom_group_kill')):
            raise ValueError('actual-OOM-delta')
    owner.guard = guard
    publisher_raw = (H/'publish.py').read_bytes()
    if hashlib.sha256(publisher_raw).hexdigest() != plan['publisher_sha256']:
        raise ValueError('same-byte-publisher-source-drift')
    # Publisher has independently bounded I/O and verifies sources/results again.
    owner.PUBLISH = 'EXECUTION_PLAN='+repr(str(Path(a.plan).absolute()))+'\nEXECUTION_SHA='+repr(a.sha256)+'\nEXECUTION_STAGE='+repr(a.stage)+'\n'+publisher_raw.decode()
    for key in ('PYTHONPATH', 'PYTHONHOME', 'PYTHONSTARTUP', 'LD_PRELOAD', 'LD_LIBRARY_PATH', 'TMPDIR'):
        os.environ.pop(key, None)
    argv = [plan['interpreter']['path'], '-B', str(H/('inner.py' if a.stage == 'actual' else 'control_inner.py')),
        '--plan', str(Path(a.plan).absolute()), '--sha256', a.sha256]
    result = owner.supervise(argv, owner_output, a.sha256, started=START,
        budgets=tuple(stage['budgets_s']), probe=probe, publisher=owner.PUBLISH)
    os.set_blocking(sys.stdout.fileno(), False)
    body = (json.dumps(result, sort_keys=True)+'\n').encode()
    try:
        if len(body) > 8192 or os.write(sys.stdout.fileno(), body) != len(body): return 1
    except (BlockingIOError, BrokenPipeError): return 1
    return 0 if result['status'] == 'passed' and time.monotonic()-START < sum(stage['budgets_s']) else 1


if __name__ == '__main__': raise SystemExit(main())
