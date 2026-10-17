"""One ordinary authored-control attempt. Never opens cached sensor/reference data."""
import ctypes
import hashlib
import json
import os
from pathlib import Path
import resource
import signal
import subprocess
import sys
import time
import uuid

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
MIB = 1024*1024
CAP = 60
GUARD = 15*1024**3


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def resources():
    stat = dict(line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
    events = dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
    # Includes our512, another authorized pure512, root128 and256 safety.
    used = sum(int(stat[k]) for k in ('anon', 'shmem', 'kernel'))
    return {'anon_shmem_kernel': used, 'forecast': used+1408*MIB,
            'oom': int(events['oom']), 'oom_kill': int(events['oom_kill']),
            'tmp_free': os.statvfs('/tmp').f_bavail*os.statvfs('/tmp').f_frsize,
            'overlay_free': os.statvfs(REPO).f_bavail*os.statvfs(REPO).f_frsize}


def rows(group):
    result = []
    for path in Path('/proc').iterdir():
        if not path.name.isdigit():
            continue
        try:
            body = (path/'stat').read_text(); fields = body[body.rfind(')')+2:].split()
            if int(fields[2]) == group or int(fields[1]) == os.getpid():
                result.append({'pid': int(path.name), 'state': fields[0], 'start': fields[19]})
        except FileNotFoundError:
            pass
    return result


def limits():
    os.sched_setaffinity(0, {1})
    resource.setrlimit(resource.RLIMIT_AS, (512*MIB, 512*MIB))
    resource.setrlimit(resource.RLIMIT_FSIZE, (8*MIB, 8*MIB))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def main():
    started = time.monotonic()
    output = Path('/tmp/walkthu-learned-revisit-support-controls')/str(uuid.uuid4())
    output.mkdir(parents=True)
    source = sorted(HERE.glob('*.py')) + [REPO/'experiments'/relative for relative in (
        'nclt-magnetic-reference/engine.py', 'magnetic-revisit/detector.py',
        'magnetic-speed-reversal/candidate.py', 'learned-revisit-reference-labels/cached_worker.py',
        'learned-revisit-reference-labels/reference_labels.py')]
    before = {str(p.relative_to(REPO)): sha(p) for p in source}
    receipt = {'status': 'pending', 'source_before': before, 'authored_only': True,
               'cached_sensor_or_reference_access': False, 'cap_s': CAP, 'output': str(output)}
    receipt_path = output/'receipt.json'
    receipt_path.write_text(json.dumps(receipt, indent=2)+'\n')
    child = None
    samples = []
    try:
        libc = ctypes.CDLL(None, use_errno=True)
        enabled = ctypes.c_int()
        if libc.prctl(36, 1, 0, 0, 0) != 0 or libc.prctl(37, ctypes.byref(enabled), 0, 0, 0) != 0 or enabled.value != 1:
            raise RuntimeError('subreaper unavailable')
        baseline = resources(); samples.append(baseline)
        if baseline['forecast'] >= GUARD or baseline['tmp_free'] < 512*MIB or baseline['overlay_free'] < 128*MIB:
            raise RuntimeError('fresh resource admission failed')
        env = dict(os.environ, OPENBLAS_NUM_THREADS='1', OMP_NUM_THREADS='1', MKL_NUM_THREADS='1',
                   NUMEXPR_NUM_THREADS='1', PYTHONDONTWRITEBYTECODE='1', TMPDIR=str(output))
        receipt['argv'] = ['/workspace/scratch/rgbd-odometry-venv/bin/python', '-B', str(HERE/'test_observer.py')]
        with (output/'controls.log').open('wb') as log:
            child = subprocess.Popen(receipt['argv'], cwd=HERE, env=env, stdout=log, stderr=subprocess.STDOUT,
                                     start_new_session=True, preexec_fn=limits)
            while child.poll() is None:
                sample = resources(); samples.append(sample)
                if (time.monotonic()-started > CAP-10 or sample['forecast'] >= GUARD or
                        sample['tmp_free'] < 512*MIB or sample['overlay_free'] < 128*MIB or
                        sample['oom'] != baseline['oom'] or sample['oom_kill'] != baseline['oom_kill']):
                    raise RuntimeError('time/resource watcher failed')
                time.sleep(.5)
        receipt['child_exit'] = child.returncode
        if child.returncode:
            raise RuntimeError('authored controls failed')
        receipt['status'] = 'passed'
    except Exception as error:
        receipt.update(status='failed', error=str(error))
    finally:
        if child is not None:
            receipt['original_remaining'] = rows(child.pid)
            for sig in (signal.SIGTERM, signal.SIGKILL):
                for row in rows(child.pid):
                    try:
                        body = Path(f"/proc/{row['pid']}/stat").read_text()
                        if body[body.rfind(')')+2:].split()[19] == row['start']:
                            os.kill(row['pid'], sig)
                    except (FileNotFoundError, ProcessLookupError):
                        pass
                until = time.monotonic()+2
                while time.monotonic() < until:
                    child.poll()
                    try:
                        while os.waitpid(-1, os.WNOHANG)[0]:
                            pass
                    except ChildProcessError:
                        pass
                    if not rows(child.pid):
                        break
                    time.sleep(.05)
            receipt['remaining_owned'] = rows(child.pid)
            receipt['child_exit'] = child.poll()
            if receipt['original_remaining'] or receipt['remaining_owned']:
                receipt['status'] = 'failed'
                receipt['cleanup_error'] = 'original or final owned residue'
        receipt['source_after'] = {str(p.relative_to(REPO)): sha(p) for p in source}
        receipt['source_unchanged'] = before == receipt['source_after']
        receipt['resources'] = samples
        receipt['elapsed_before_publication_s'] = time.monotonic()-started
        if not receipt['source_unchanged'] or receipt['elapsed_before_publication_s'] >= CAP:
            receipt['status'] = 'failed'
        receipt_path.write_text(json.dumps(receipt, indent=2)+'\n')
        terminal = {'receipt': str(receipt_path), 'sha256': sha(receipt_path),
                    'status': receipt['status'], 'post_publication_wall_s_lower_bound': time.monotonic()-started}
        print(json.dumps(terminal), flush=True)
        return 0 if receipt['status'] == 'passed' and time.monotonic()-started < CAP else 1


if __name__ == '__main__':
    sys.exit(main())
