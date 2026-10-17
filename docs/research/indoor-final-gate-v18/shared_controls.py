"""30-second proposed shared-dist authored controls; cannot invoke a real gate/cutover."""
import hashlib
import json
import os
from pathlib import Path
import resource
import signal
import subprocess
import sys
import threading
import time
import uuid
from resource_watch import ResourceWatch, LIMIT

HERE = Path(__file__).resolve().parent


def main():
    start = time.monotonic()
    paths = [HERE/name for name in ['shared_controls.py', 'test_shared_dist_binding.py', 'run.py', 'freeze.py', 'derive.py',
             'resource_watch.py', 'next_binding.py', 'shared_dist_binding.py', 'derivation.json']]
    def pins():
        return {str(path): hashlib.sha256(path.read_bytes()).hexdigest() for path in paths}
    before = pins()
    out = Path('/workspace/scratch')/('walkthu-gate-v18-shared-controls-'+str(uuid.uuid4()))
    out.mkdir(mode=0o700)
    fixtures = out/'authored-fixtures'; fixtures.mkdir(mode=0o700)
    watch = ResourceWatch(out/'resources.jsonl')
    stop, aborted = threading.Event(), threading.Event()
    def sample():
        while not stop.wait(.5):
            try: watch.sample('authored-controls')
            except Exception: aborted.set()
    child = thread = None
    code, failure = None, None
    def limit():
        resource.setrlimit(resource.RLIMIT_AS, (128*1024**2, 128*1024**2))
        resource.setrlimit(resource.RLIMIT_FSIZE, (8*1024**2, 8*1024**2))
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    try:
        first = watch.sample('admission')
        if any(first['oom'].values()) or first['conservative']+(128+384)*1024**2>LIMIT:
            raise RuntimeError('Fresh joint own128+other384 admission failed')
        thread = threading.Thread(target=sample, daemon=True); thread.start()
        env = {**os.environ, 'V18_FIXTURE_ROOT': str(fixtures), 'TMPDIR': str(fixtures), 'TMP': str(fixtures), 'TEMP': str(fixtures),
               'PYTHONDONTWRITEBYTECODE': '1'}
        with (out/'stdout.txt').open('xb') as log:
            child = subprocess.Popen([sys.executable, str(HERE/'test_shared_dist_binding.py')],
                cwd=HERE, env=env, stdout=log, stderr=subprocess.STDOUT,
                start_new_session=True, preexec_fn=limit)
            while child.poll() is None:
                if aborted.is_set() or time.monotonic()-start>20:
                    raise RuntimeError('Authored-control resource/20-second execution failure')
                time.sleep(.05)
            code = child.returncode
    except Exception as error:
        failure = repr(error)
    finally:
        if child is not None and child.poll() is None:
            os.killpg(child.pid, signal.SIGTERM)
            try: child.wait(timeout=2)
            except subprocess.TimeoutExpired:
                os.killpg(child.pid, signal.SIGKILL); child.wait(timeout=2)
        stop.set()
        if thread: thread.join(timeout=1)
        try: watch.sample('after-owned-cleanup')
        except Exception as error: failure=failure or repr(error)
        resources = watch.close()
        after = pins()
        remaining = []
        if child:
            try: os.killpg(child.pid, 0)
            except ProcessLookupError: pass
            else: remaining.append(child.pid)
        log = (out/'stdout.txt').read_text() if (out/'stdout.txt').exists() else ''
        counts = 'Ran 10 tests' in log and log.rstrip().endswith('OK')
        passed = code == 0 and counts and before == after and not failure and not resources['failure'] and not remaining and time.monotonic()-start<=30
        receipt = {'schema': 'v18-authored-control-actual/v1', 'status': 'passed' if passed else 'failed',
            'exit_code': code, 'failure': failure, 'tests': 10, 'actual_unittest_summary_matches': counts,
            'elapsed_s': time.monotonic()-start, 'whole_cap_s': 30, 'execution_cap_s': 20,
            'child_address_space_bytes': 128*1024**2, 'own_forecast_bytes': 128*1024**2,
            'other_source_writers_bytes': 384*1024**2, 'affinity': sorted(os.sched_getaffinity(0)),
            'source_before': before, 'source_after': after, 'source_held': before==after,
            'resources': resources, 'remaining_owned_groups': remaining,
            'actual_root_output_touched': False, 'npm_or_next_started': False,
            'output': str(out)}
        (out/'receipt.json').write_text(json.dumps(receipt, indent=2)+'\n')
        print(json.dumps({'status': receipt['status'], 'exit_code': code, 'tests': 10,
            'elapsed_s':receipt['elapsed_s'], 'remaining_owned_groups': remaining, 'output':str(out)}), flush=True)
        try:
            final = ResourceWatch.read()
            if (sum(final[k] for k in ['anon','shmem','kernel'])>LIMIT or any(final['oom'].values())
                    or final['tmp_free']<512*1024**2 or final['overlay_free']<128*1024**2
                    or time.monotonic()-start>30): return 1
        except Exception: return 1
        return 0 if passed else 1


if __name__ == '__main__':
    raise SystemExit(main())
