"""MIT. Exact authored controls under the unchanged reviewed v4 ownership helper."""
import time
START = time.monotonic()
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import resource
import subprocess
import sys
import types

HERE = Path(__file__).resolve().parent
M = 1024**2


def digest(path):
    result = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(M), b''):
            result.update(block)
    return result.hexdigest()


def verify(plan):
    if digest(HERE/'plan.json') != plan['_sha256']:
        raise ValueError('plan-drift')
    for row in plan['pins']:
        path = Path(row['path'])
        if str(path.resolve()) != row['realpath'] or path.stat().st_size != row['bytes'] or digest(path) != row['sha256']:
            raise ValueError('source-tool-or-alias-drift')


def load(row, name):
    module = types.ModuleType(name)
    module.__file__ = row['path']
    body = Path(row['path']).read_bytes()
    if hashlib.sha256(body).hexdigest() != row['sha256']:
        raise ValueError('helper-source-drift')
    exec(compile(body, row['path'], 'exec'), module.__dict__)
    return module


def write(path, value):
    body = (json.dumps(value, sort_keys=True, indent=2)+'\n').encode()
    if len(body) > M:
        raise ValueError('receipt-file-bound')
    with path.open('xb') as stream:
        stream.write(body)
        stream.flush()
        os.fsync(stream.fileno())
    return hashlib.sha256(body).hexdigest()


def worker(plan):
    output = Path(plan['output'])
    receipt = {'schema': 'walkthu-three-fix-authored29-worker/v1', 'status': 'failed',
               'child_exit': 1, 'source_unchanged': False, 'tests_expected': 29,
               'camera_or_reference_read': False, 'physical_registration_qualified': False}
    child = None
    started = time.monotonic()
    try:
        verify(plan)
        temporary = output/'tmp'
        temporary.mkdir()
        env = {'PATH': '/usr/bin:/bin', 'LANG': 'C.UTF-8', 'LC_ALL': 'C.UTF-8', 'TZ': 'UTC',
               'TMPDIR': str(temporary), 'TEMP': str(temporary), 'TMP': str(temporary),
               'NODE_DISABLE_COLORS': '1', 'PYTHONDONTWRITEBYTECODE': '1'}
        argv = [plan['node'], '--max-old-space-size=64', '--test', '--test-concurrency=1', plan['test_source']]
        with (output/'controls.tap').open('xb') as log:
            child = subprocess.Popen(argv, cwd=HERE.parent, env=env, stdout=log, stderr=subprocess.STDOUT)
            try:
                code = child.wait(timeout=max(.001, 30-(time.monotonic()-START)))
            finally:
                if child.poll() is None:
                    child.kill()
                    child.wait(timeout=.5)
            log.flush()
            os.fsync(log.fileno())
        tap = (output/'controls.tap').read_text()
        expected = {'tests': 29, 'pass': 29, 'fail': 0, 'cancelled': 0, 'skipped': 0, 'todo': 0}
        counts = {}
        for name in expected:
            rows = re.findall(r'^# '+name+r' (\d+)$', tap, re.M)
            if len(rows) != 1:
                raise ValueError('exact-unambiguous-TAP-counts')
            counts[name] = int(rows[0])
        receipt['observed_TAP_counts'] = counts
        if counts != expected or len(re.findall(r'^ok \d+ - ', tap, re.M)) != 29:
            raise ValueError('all29-unskipped-controls-required')
        for name in plan['required_positive_names']:
            if re.search(r'^ok \d+ - '+re.escape(name)+r'$', tap, re.M) is None:
                raise ValueError('required-positive-control-missing')
        verify(plan)
        if code != 0 or time.monotonic()-START >= 30:
            raise ValueError('actual-test-exit-or-work-cap')
        receipt.update(status='passed', child_exit=0, actual_test_exit=code, source_unchanged=True,
                       observed_TAP_counts=counts, TAP_sha256=digest(output/'controls.tap'),
                       required_positive_names=plan['required_positive_names'],
                       actual_child_pid=child.pid, numerical_authored_controls_completed=True)
    except BaseException as error:
        receipt.update(error_type=type(error).__name__, error=str(error)[:256])
    finally:
        if child is not None and child.poll() is None:
            child.kill()
            child.wait(timeout=.5)
        receipt['actual_test_exit'] = child.returncode if child is not None else None
        if (output/'controls.tap').exists():
            receipt['TAP_sha256'] = digest(output/'controls.tap')
        try:
            verify(plan)
            receipt['source_unchanged'] = True
        except BaseException as error:
            receipt.update(status='failed', child_exit=1, source_unchanged=False,
                           post_error=type(error).__name__)
    receipt['worker_elapsed_lower_bound_s'] = time.monotonic()-started
    sha = write(output/'worker.json', receipt)
    print(json.dumps({'receipt': str(output/'worker.json'), 'sha256': sha}), flush=True)
    return receipt['child_exit']


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--execute', action='store_true')
    parser.add_argument('--plan-sha256', required=True)
    parser.add_argument('--other-growth-bytes', type=int, required=True)
    parser.add_argument('--reserve-basis', required=True)
    parser.add_argument('--worker', action='store_true')
    args = parser.parse_args()
    body = (HERE/'plan.json').read_bytes()
    if not args.execute or args.other_growth_bytes < 0 or not 1 <= len(args.reserve_basis) <= 256:
        raise ValueError('explicit-root-lease-and-joint-reserve-required')
    if hashlib.sha256(body).hexdigest() != args.plan_sha256:
        raise ValueError('exact-source-plan-required')
    plan = json.loads(body)
    plan['_sha256'] = args.plan_sha256
    if plan['released'] is not False or os.sched_getaffinity(0) != {2}:
        raise ValueError('external-root-release-and-exactCPU2-required')
    verify(plan)
    if args.worker:
        return worker(plan)
    output = Path(plan['output'])
    if output.exists() or any(p.is_symlink() for p in output.parents):
        raise ValueError('fresh-one-shot-workspace-output')
    owner = load(plan['owner'], 'three_fix_reviewed_v4_owner')
    observer = load(plan['observer'], 'three_fix_reviewed_proc_observer')
    observer_plan = {'ps': plan['ps'], 'pins': {row['path']: row for row in plan['pins']}}
    owner.PYTHON = plan['python']
    owner.owned_rows = lambda children: observer.process_rows(children, observer_plan)
    hard = resource.getrlimit(resource.RLIMIT_AS)[1]
    if hard != resource.RLIM_INFINITY:
        raise ValueError('Node-VM-needs-unlimited-inherited-AS-not-RSS')
    resource.setrlimit(resource.RLIMIT_AS, (128*M, hard))

    def child_limits():
        os.sched_setaffinity(0, {2})
        resource.setrlimit(resource.RLIMIT_AS, (hard, hard))
        resource.setrlimit(resource.RLIMIT_FSIZE, (M, M))
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))

    def publisher_limits():
        child_limits()
        resource.setrlimit(resource.RLIMIT_AS, (128*M, 128*M))

    owner.child_limits = child_limits
    owner.publisher_limits = publisher_limits
    if owner.BOOTSTRAP.count('root.mkdir(exist_ok=True)') != 1:
        raise ValueError('exact-owner-bootstrap-source-port')
    owner.BOOTSTRAP = owner.BOOTSTRAP.replace('root.mkdir(exist_ok=True)', 'root.mkdir(parents=True,exist_ok=True)')
    for key in list(os.environ):
        if key.startswith(('NODE_', 'PYTHON', 'LD_')) or key in {'TMPDIR', 'TMP', 'TEMP'}:
            os.environ.pop(key, None)

    def probe(_):
        stats = dict(line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
        events = dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
        def free(path):
            value = os.statvfs(path)
            return value.f_bavail*value.f_frsize
        ancestor = output.parent
        while not ancestor.exists():
            ancestor = ancestor.parent
        if not output.exists() and free(ancestor) < 384*M:
            raise ValueError('reviewed-owner-output-reservation384MiB')
        if any(int(events[key]) for key in ('oom', 'oom_kill', 'oom_group_kill')):
            raise ValueError('all3-OOM-must-remain-zero')
        if output.exists():
            files = [p for p in output.rglob('*') if p.is_file() or p.is_symlink()]
            if any(p.is_symlink() or p.stat().st_size > M for p in files) or sum(p.stat().st_size for p in files) > 4*M:
                raise ValueError('owned4MiB-output-and1MiB-file-cap')
        used = sum(int(stats[key]) for key in ('anon', 'shmem', 'kernel'))
        return {'forecast': used+512*M+args.other_growth_bytes, 'anon_shmem_kernel': used,
                'own_growth_forecast_bytes': 512*M, 'other_growth_bytes': args.other_growth_bytes,
                'reserve_basis': args.reserve_basis, 'oom': int(events['oom']), 'oom_kill': int(events['oom_kill']),
                'tmp_free': free('/tmp'), 'source_free': free(HERE),
                'output_free': free(output) if output.exists() else None}

    argv = [plan['python'], '-B', str(HERE/'run.py'), '--execute', '--plan-sha256', args.plan_sha256,
            '--other-growth-bytes', str(args.other_growth_bytes), '--reserve-basis', args.reserve_basis, '--worker']
    terminal = owner.supervise(argv, output/'owner', args.plan_sha256, started=START,
                               budgets=(30, 2, 2, 1), probe=probe)
    os.set_blocking(sys.stdout.fileno(), False)
    data = (json.dumps(terminal, sort_keys=True)+'\n').encode()
    if len(data) > 8192 or os.write(sys.stdout.fileno(), data) != len(data):
        return 1
    if terminal['status'] != 'passed' or time.monotonic()-START >= 35:
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
