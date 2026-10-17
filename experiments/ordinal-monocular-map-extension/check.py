"""MIT. Bounded authored geometry checks; no datasets or application outputs."""
import hashlib
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import time

HERE = Path(__file__).resolve().parent
NODE = Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
M = 1024**2


def sha(path):
    result = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(M), b''):
            result.update(block)
    return result.hexdigest()


def resources():
    stats = dict(line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
    events = dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
    def free(path):
        value = os.statvfs(path)
        return value.f_bavail * value.f_frsize
    return {'conservative': sum(int(stats[k]) for k in ('anon', 'shmem', 'kernel')),
            'oom': {k: int(events[k]) for k in ('oom', 'oom_kill', 'oom_group_kill')},
            'tmp_free': free('/tmp'), 'workspace_free': free(HERE)}


def guard(sample):
    if sample['conservative'] + 384*M >= 15*1024**3:
        raise RuntimeError('128MiB-own-plus-256MiB-other-source-forecast')
    if sample['tmp_free'] < 512*M or sample['workspace_free'] < 128*M or any(sample['oom'].values()):
        raise RuntimeError('resource-floor-or-OOM')


def members(group):
    result = []
    for path in Path('/proc').glob('[0-9]*'):
        try:
            values = (path/'stat').read_text().rsplit(') ', 1)[1].split()
            if int(values[2]) == group:
                result.append({'pid': int(path.name), 'start_ticks': int(values[19]), 'state': values[0]})
        except (OSError, ValueError, IndexError):
            pass
    return result


def main():
    output = Path(sys.argv[1])
    if not str(output).startswith('/workspace/scratch/'):
        raise ValueError('fresh-workspace-output-required')
    output.mkdir(mode=0o700)
    files = [Path(__file__).resolve(), HERE/'candidates.mjs', HERE/'candidates.test.mjs',
             HERE.parent/'ordinal-monocular-vo/contract.mjs', NODE, Path(sys.executable).resolve()]
    pins = {str(path): sha(path) for path in files}
    before = resources()
    guard(before)
    env = dict(os.environ, TMPDIR=str(output), TMP=str(output), TEMP=str(output), NODE_OPTIONS='--max-old-space-size=64')
    env.pop('NODE_COMPILE_CACHE', None)
    argv = ['taskset', '-c', '3', str(NODE), '--test', str(HERE/'candidates.test.mjs')]
    child = None
    failure = None
    samples = []
    identities = {}
    started = time.monotonic()
    try:
        with (output/'tap.txt').open('xb') as log:
            child = subprocess.Popen(argv, cwd=HERE, env=env, stdout=log,
                                     stderr=subprocess.STDOUT, start_new_session=True)
            while child.poll() is None:
                sample = resources()
                samples.append(sample)
                guard(sample)
                for item in members(child.pid):
                    identities[(item['pid'], item['start_ticks'])] = item
                if time.monotonic()-started >= 20:
                    raise TimeoutError('test20s')
                time.sleep(.05)
            if time.monotonic()-started >= 20:
                raise TimeoutError('late-test-completion')
    except Exception as error:
        failure = type(error).__name__
    finally:
        if child and child.poll() is None:
            os.killpg(child.pid, signal.SIGTERM)
            try:
                child.wait(timeout=2)
            except subprocess.TimeoutExpired:
                os.killpg(child.pid, signal.SIGKILL)
                child.wait(timeout=2)
    interval = time.monotonic()-started
    final = resources()
    try:
        guard(final)
    except Exception as error:
        failure = failure or type(error).__name__
    held = all(sha(path) == pins[str(path)] for path in files)
    remaining = members(child.pid) if child else []
    counts = {}
    for line in (output/'tap.txt').read_text().splitlines():
        for key in ('tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo'):
            if line.startswith('# '+key+' '):
                counts[key] = int(line.split()[-1])
    passed = child is not None and child.returncode == 0 and failure is None and held and not remaining and counts == {
        'tests': 14, 'pass': 14, 'fail': 0, 'cancelled': 0, 'skipped': 0, 'todo': 0}
    result = {'status': 'passed' if passed else 'failed', 'source_pins': pins,
              'argv': argv, 'test_returncode': child.returncode if child else None,
              'failure_class': failure, 'prelaunch_through_wait_cleanup_s': interval,
              'counts': counts, 'before': before, 'after': final,
              'sample_count': len(samples), 'source_held': held,
              'observed_child_identities': list(identities.values()),
              'remaining_process_group': remaining,
              'scope': 'authored pure geometry; not map insertion, images or physical tracking'}
    (output/'receipt.json').write_text(json.dumps(result, indent=2)+'\n')
    print(json.dumps(result))
    return 0 if passed else 1


if __name__ == '__main__':
    raise SystemExit(main())
