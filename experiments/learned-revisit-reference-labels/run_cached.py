"""Hard-supervised ONE cached public run, never an automatic retry.

No project imports, data downloads or matcher/reference reads occur in this
supervisor. --execute requires a separately released root runtime slot.
"""
import argparse
import ctypes
import hashlib
import json
import math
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
EXTERNAL = Path('/workspace/scratch/learned-revisit-reference-run-external')
CAP_S = 300
WORK_S = 280
FILE_CAP = 32 * 1024 * 1024
TREE_CAP = 64 * 1024 * 1024


def sha(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def write_json(path, value):
    temporary = path.with_suffix('.pending')
    with temporary.open('w') as stream:
        json.dump(value, stream, indent=2, allow_nan=False)
        stream.write('\n'); stream.flush(); os.fsync(stream.fileno())
    temporary.replace(path)


def check_tree(root):
    total = 0
    files = []
    for path in root.rglob('*'):
        if path.is_symlink():
            raise RuntimeError('output symlink rejected')
        if path.is_file():
            size = path.stat().st_size
            if size >= FILE_CAP:
                raise RuntimeError('external output reached per-file cap')
            total += size; files.append(path)
    if total >= TREE_CAP:
        raise RuntimeError('external output reached combined cap')
    if len(files) > 32:
        raise RuntimeError('external output count cap exceeded')
    return files, total


def process_rows(group):
    """Only the new worker group and actual subreaper-adopted children."""
    found = []
    for entry in Path('/proc').iterdir():
        if not entry.name.isdigit():
            continue
        try:
            body = (entry / 'stat').read_text()
            fields = body[body.rfind(')')+2:].split()
            pid = int(entry.name); ppid = int(fields[1]); pgrp = int(fields[2])
            if pgrp == group or ppid == os.getpid():
                found.append({'pid': pid, 'state': fields[0], 'ppid': ppid,
                              'group': pgrp, 'start_ticks': fields[19]})
        except FileNotFoundError:
            continue
    return found


def signal_owned(rows, sig):
    for row in rows:
        try:
            body = Path(f"/proc/{row['pid']}/stat").read_text()
            fields = body[body.rfind(')')+2:].split()
            if fields[19] == row['start_ticks']:
                os.kill(row['pid'], sig)
        except ProcessLookupError:
            pass
        except FileNotFoundError:
            pass


def reap_adopted():
    while True:
        try:
            if os.waitpid(-1, os.WNOHANG)[0] == 0:
                return
        except ChildProcessError:
            return


def cleanup(child, deadline):
    """Retain initial residue, then signal/reap only our new descendants."""
    initial = process_rows(child.pid)
    for sig, allowance in ((signal.SIGTERM, 1), (signal.SIGKILL, 4)):
        try:
            os.killpg(child.pid, sig)
        except ProcessLookupError:
            pass
        signal_owned(process_rows(child.pid), sig)
        until = min(deadline, time.monotonic() + allowance)
        while time.monotonic() < until:
            child.poll()
            # Poll the leader before waitpid(-1), preserving its actual exit.
            if child.returncode is not None:
                reap_adopted()
            remaining = process_rows(child.pid)
            if not remaining:
                return {'initial_residue': initial, 'remaining': [], 'absent': True}
            time.sleep(.025)
    child.poll()
    if child.returncode is not None:
        reap_adopted()
    remaining = process_rows(child.pid)
    return {'initial_residue': initial, 'remaining': remaining, 'absent': not remaining}


def verify(policy):
    for relative, digest in policy['source_sha256'].items():
        path = REPO / relative
        if not path.is_file() or sha(path) != digest:
            raise RuntimeError('source changed from committed replay policy')


def main(argv=None):
    started = time.monotonic()  # Charge argument parsing, setup and publication.
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--execute', action='store_true')
    parser.add_argument('--expected-policy-sha256', required=True)
    args = parser.parse_args(argv)
    if not args.execute:
        parser.error('source preparation is not execution authorization; explicit --execute required')
    for ancestor in (EXTERNAL, *EXTERNAL.parents):
        if ancestor.is_symlink():
            raise RuntimeError('external output root/ancestor cannot be a symlink')
    EXTERNAL.mkdir(parents=True, exist_ok=True)
    attempt = EXTERNAL / str(uuid.uuid4()); attempt.mkdir()
    receipt = {'schema': 'walkthu-reference-label-cached-execution-v1', 'status': 'pending',
        'run_id': attempt.name, 'phase': 'admission', 'whole_cap_s': CAP_S,
        'work_cap_s': WORK_S, 'cleanup_publication_reserve_s': CAP_S-WORK_S,
        'child_started': False, 'actual_exit_code': None, 'timed_out': False,
        'cleanup': None, 'source_unchanged': None, 'policy_sha256': args.expected_policy_sha256,
        'reference_or_signal_access_by_supervisor': False, 'phases_from_worker': None,
        'population_false_positive_rate': None, 'automatic_fix_authorized': False}
    destination = attempt / 'receipt.json'
    write_json(destination, receipt)

    def interrupted(signum, frame):
        raise InterruptedError('owned supervisor interrupted')

    signal.signal(signal.SIGTERM, interrupted)
    child = None; policy = None; original_policy = None; error_type = None; spawn_entered = False
    try:
        # Any attempt, including failed admission, consumes this fixed one-shot.
        with (EXTERNAL / 'one-shot.claim').open('x') as claim:
            claim.write(attempt.name + '\n'); claim.flush(); os.fsync(claim.fileno())
        original_policy = (HERE / 'cached-policy.json').read_bytes()
        if hashlib.sha256(original_policy).hexdigest() != args.expected_policy_sha256:
            raise RuntimeError('selected policy identity differs')
        policy = json.loads(original_policy)
        verify(policy)
        if policy['whole_cap_s'] != CAP_S or policy['work_cap_s'] != WORK_S:
            raise RuntimeError('fixed whole-attempt caps differ')
        libc = ctypes.CDLL(None, use_errno=True)
        if libc.prctl(36, 1, 0, 0, 0) != 0:  # Linux PR_SET_CHILD_SUBREAPER.
            raise RuntimeError('could not establish owned descendant reaping')
        enabled = ctypes.c_int()
        if libc.prctl(37, ctypes.byref(enabled), 0, 0, 0) != 0 or enabled.value != 1:
            raise RuntimeError('subreaper ownership unavailable')
        receipt['phase'] = 'worker-launch-intent'; write_json(destination, receipt)
        if time.monotonic()-started >= WORK_S:
            raise TimeoutError('no remaining work budget; no spawn')
        environment = dict(os.environ, PYTHONDONTWRITEBYTECODE='1',
            OPENBLAS_NUM_THREADS='1', OMP_NUM_THREADS='1', MKL_NUM_THREADS='1', NUMEXPR_NUM_THREADS='1')

        def limits():
            resource.setrlimit(resource.RLIMIT_FSIZE, (FILE_CAP,) * 2)
            resource.setrlimit(resource.RLIMIT_CORE, (0, 0))

        with (attempt / 'worker.log').open('wb') as log:
            spawn_entered = True
            child = subprocess.Popen([sys.executable, str(HERE / 'cached_worker.py'),
                '--policy', str(HERE / 'cached-policy.json'), '--expected-policy-sha256', args.expected_policy_sha256,
                '--attempt', str(attempt), '--started', repr(started)], cwd=REPO,
                env=environment, stdout=log, stderr=subprocess.STDOUT,
                start_new_session=True, preexec_fn=limits)
            receipt.update(child_started=True, child_pid=child.pid, phase='worker-running')
            write_json(destination, receipt)
            while child.poll() is None:
                if time.monotonic()-started >= WORK_S:
                    receipt['timed_out'] = True
                    raise TimeoutError('work deadline exceeded')
                check_tree(attempt)
                time.sleep(.05)
        receipt['actual_exit_code'] = child.returncode
        receipt['phase'] = 'terminal-guards'
    except BaseException as error:
        error_type = type(error).__name__
    finally:
        if child is not None:
            try:
                receipt['cleanup'] = cleanup(child, started + CAP_S - 5)
                receipt['actual_exit_code'] = child.poll()
            except BaseException as error:
                receipt['cleanup'] = {'absent': None, 'error_type': type(error).__name__}
                error_type = error_type or 'CleanupUnproven'
        else:
            receipt['cleanup'] = {'absent': None if spawn_entered else True,
                'child_never_started': False if spawn_entered else True,
                'launch_outcome_unknown': spawn_entered}
            if spawn_entered:
                # A helper exception cannot be converted into a "never spawned"
                # claim. Reap visible adopted children; unresolved ownership fails.
                signal_owned(process_rows(-1), signal.SIGKILL)
                reap_adopted()
    try:
        if policy is not None:
            verify(policy)
            if (HERE / 'cached-policy.json').read_bytes() != original_policy:
                raise RuntimeError('policy changed during execution')
            receipt['source_unchanged'] = True
        worker_path = attempt / 'worker.json'
        worker = json.loads(worker_path.read_bytes()) if worker_path.is_file() else None
        if worker:
            receipt['phases_from_worker'] = worker['phases']
            receipt['predictions_sealed_before_reference_access'] = worker['predictions_sealed_before_reference_access']
        files, total = check_tree(attempt)
        receipt['external_artifacts'] = {p.name: {'sha256': sha(p), 'bytes': p.stat().st_size}
            for p in files if p != destination}
        receipt['external_bytes_before_final_receipt'] = total
        receipt['status'] = 'passed' if (error_type is None and receipt['actual_exit_code'] == 0
            and receipt['cleanup']['absent'] is True and not receipt['cleanup'].get('initial_residue')
            and receipt['source_unchanged'] is True and worker and worker['status'] == 'passed'
            and worker['predictions_sealed_before_reference_access'] is True
            and all(v == 'completed' for v in worker['phases'].values())
            and time.monotonic()-started < CAP_S) else 'failed'
    except BaseException as error:
        receipt['status'] = 'failed'; error_type = error_type or type(error).__name__
    if error_type:
        receipt['error_type'] = error_type
    receipt['wall_s_lower_bound_before_final_publication'] = time.monotonic()-started
    write_json(destination, receipt)
    after = time.monotonic()-started
    if not math.isfinite(after) or after >= CAP_S:
        receipt.update(status='failed', publication_cap_exceeded=True)
        write_json(destination, receipt)
    # A receipt cannot contain completion time of its own fsync. Mandatory outer
    # terminal capture records this later observation; process exit tail unknown.
    print(json.dumps({'run_id': attempt.name, 'status': receipt['status'],
        'post_receipt_wall_s_lower_bound': time.monotonic()-started,
        'actual_exit_code': receipt['actual_exit_code'], 'cleanup_absent': receipt['cleanup']['absent']}), flush=True)
    return 0 if receipt['status'] == 'passed' and time.monotonic()-started < CAP_S else 1


if __name__ == '__main__':
    raise SystemExit(main())
