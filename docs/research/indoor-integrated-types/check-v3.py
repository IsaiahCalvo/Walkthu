"""Bounded integrated types on the actual app source. A scoped pass never establishes full verification."""
import ctypes
import hashlib
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[3]
HERE = Path(__file__).resolve().parent
NODE = Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
sys.path.insert(0, str(ROOT / 'experiments/basalt-solver-health/continuity'))
sys.path.insert(0, str(ROOT / 'experiments/basalt-solver-health'))
from resource_watch import ResourceWatch
from run_trace import cleanup, children


def main():
    start = time.monotonic()
    plan_path = HERE / 'plan-v3.json'
    plan_bytes = plan_path.read_bytes()
    if len(sys.argv) != 2 or hashlib.sha256(plan_bytes).hexdigest() != sys.argv[1]:
        raise ValueError('Caller must pin the immutable plan')
    plan = json.loads(plan_bytes)
    output = Path(plan['output'])
    if output.parent != Path('/tmp') or not output.name.startswith('walkthu-integrated-types-'):
        raise ValueError('Fresh external output namespace required')
    output.mkdir()
    receipt = output / 'receipt.json'
    report = {'state': 'pending', 'full_verification': False, 'commands': [], 'remaining_owned': None}
    watch = ResourceWatch(output)
    child = None

    def save():
        temporary = receipt.with_suffix('.tmp')
        temporary.write_text(json.dumps(report, indent=2) + '\n')
        temporary.replace(receipt)

    def git(*args):
        return subprocess.check_output(['git', *args], cwd=ROOT, text=True, timeout=10).strip()

    def verify():
        if hashlib.sha256(plan_path.read_bytes()).hexdigest() != sys.argv[1]:
            raise ValueError('Plan changed')
        for name, digest in plan['files'].items():
            if hashlib.sha256(Path(name).read_bytes()).hexdigest() != digest:
                raise ValueError('Frozen check/helper/tool changed')
        if git('status', '--porcelain', '--untracked-files=all', '--', *plan['trees']):
            raise ValueError('Protected source is dirty')
        for name, tree in plan['trees'].items():
            if git('rev-parse', 'HEAD:' + name) != tree:
                raise ValueError('Protected source tree changed')

    def interrupt(*_):
        raise InterruptedError('Scoped check interrupted')

    save()
    try:
        signal.signal(signal.SIGTERM, interrupt)
        signal.signal(signal.SIGINT, interrupt)
        signal.signal(signal.SIGALRM, interrupt)
        signal.alarm(460)
        os.sched_setaffinity(0, {1})
        if ctypes.CDLL(None).prctl(36, 1, 0, 0, 0) != 0 or children():
            raise ValueError('Fresh owned subprocess boundary required')
        verify()
        report.update(state='running', source_before_verified=True, plan_sha256=sys.argv[1],
                      source_commit=plan['source_commit'], cpu_affinity=sorted(os.sched_getaffinity(0)))
        env = {key: value for key, value in os.environ.items()
               if key not in {'NODE_OPTIONS', 'NODE_PATH', 'LD_PRELOAD'}}
        env['NODE_OPTIONS'] = '--max-old-space-size=2048'
        env['VITEST_MAX_WORKERS'] = '1'
        env['PYTHONDONTWRITEBYTECODE'] = '1'
        for stage in plan['commands']:
            if time.monotonic() - start + stage['cap_s'] > 450:
                raise TimeoutError('Insufficient remaining work/cleanup allowance')
            watch.sample(stage['name'] + '-before')
            at = time.monotonic()
            row = {'name': stage['name'], 'argv': stage['argv'], 'state': 'running'}
            report['commands'].append(row)
            with (output / (stage['name'] + '.log')).open('xb') as log:
                child = subprocess.Popen(stage['argv'], cwd=ROOT, env=env,
                                         stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
                row['process_group'] = child.pid
                save()
                while True:
                    watch.sample(stage['name'])
                    if time.monotonic() - at > stage['cap_s']:
                        raise TimeoutError('Stage allowance exceeded')
                    try:
                        row['exit_code'] = child.wait(timeout=.5)
                        break
                    except subprocess.TimeoutExpired:
                        pass
            row['remaining_owned'] = cleanup(child)
            row['elapsed_s'] = time.monotonic() - at
            row['state'] = 'passed' if row['exit_code'] == 0 and not row['remaining_owned'] else 'failed'
            child = None
            save()
            if row['state'] != 'passed':
                raise RuntimeError('Scoped stage failed; retain actual log')
        verify()
        report.update(state='passed', source_after_verified=True)
    except BaseException as error:
        report.update(state='failed', error_type=type(error).__name__, error=str(error))
    finally:
        signal.alarm(0)
        report['remaining_owned'] = cleanup(child)
        try:
            verify()
            report['source_after_verified'] = True
        except BaseException as error:
            report['source_after_verified'] = False
            report['post_source_error'] = repr(error)
            report['state'] = 'failed'
        report['resource_guard'] = watch.summary
        report['elapsed_s'] = time.monotonic() - start
        if report['remaining_owned'] or report['elapsed_s'] >= 480:
            report['state'] = 'failed'
        save()
    print(json.dumps({'state': report['state'], 'elapsed_s': time.monotonic() - start,
                      'remaining_owned': report['remaining_owned']}))
    return 0 if report['state'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
