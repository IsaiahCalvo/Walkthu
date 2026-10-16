"""Original MIT external process-group deadline for the persistent reactor runner."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import resource
import signal
import subprocess
import time
import uuid

HERE = Path(__file__).resolve().parent


from processes import cleanup, watch


def limits():
    resource.setrlimit(resource.RLIMIT_FSIZE, (16 * 1024 * 1024, 16 * 1024 * 1024))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--external', required=True)
    parser.add_argument('runner_args', nargs=argparse.REMAINDER)
    args = parser.parse_args()
    forwarded = args.runner_args[1:] if args.runner_args[:1] == ['--'] else args.runner_args
    if '--external' in forwarded:
        raise ValueError('supervisor owns artifact root')
    requested = Path(args.external).absolute()
    if str(requested) != '/workspace/scratch/basalt-vio-reactor-external' or any(parent.is_symlink() for parent in [requested, *requested.parents]):
        raise ValueError('dedicated-external-root-required/no-symlink-ancestors')
    root = requested.resolve()
    folder = root / 'supervisor' / str(uuid.uuid4())
    folder.mkdir(parents=True)
    receipt = folder / 'result.json'
    out = {'status': 'pending', 'exit_code': None, 'deadline_s': 180,
           'actual_exit_code': None, 'child_budget_s': 176, 'cleanup_reserve_s': 4, 'timed_out': False,
           'supervisor_sha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest()}
    def save():
        receipt.write_text(json.dumps(out, indent=2) + '\n')
    save()
    started = time.monotonic()
    child = None
    owned = set()
    try:
        with (folder / 'runner.log').open('wb') as log:
            child = subprocess.Popen(['node', str(HERE / 'run.cjs'), '--external', str(root), *forwarded],
                                     cwd=HERE.parent.parent, stdout=log, stderr=subprocess.STDOUT,
                                     start_new_session=True, preexec_fn=limits)
            try:
                out['exit_code'] = watch(child, max(.01, 176 - (time.monotonic() - started)), owned)
            except subprocess.TimeoutExpired:
                out['timed_out'] = True
                out['exit_code'] = 124
            finally:
                out['cleanup'] = cleanup(child, owned)
                out['actual_exit_code'] = child.returncode
                try:
                    os.killpg(child.pid, 0)
                    out['process_group_absent'] = False
                except ProcessLookupError:
                    out['process_group_absent'] = True
        out['status'] = 'completed' if out['exit_code'] == 0 else 'failed'
    except BaseException as error:
        out['status'] = 'failed'
        out['error'] = str(error)
        if child is not None:
            out['cleanup'] = cleanup(child, owned)
        raise
    finally:
        out['wall_s'] = time.monotonic() - started
        out['within_deadline'] = out['wall_s'] <= 180
        if not out['within_deadline'] or out.get('cleanup', {}).get('active_owned_processes_after_cleanup', 1):
            out['status'] = 'failed'
        out['log_sha256'] = hashlib.sha256((folder / 'runner.log').read_bytes()).hexdigest() if (folder / 'runner.log').exists() else None
        save()
    print(json.dumps(out))
    return 0 if out['status'] == 'completed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
