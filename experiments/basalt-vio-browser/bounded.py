"""MIT original supervisor: bound all host/bundle work, including browser transport.

Only process-owned groups are signalled. Raw files remain in the external root.
"""
import argparse
import json
import os
from pathlib import Path
import signal
import subprocess
import time
import uuid

HERE = Path(__file__).resolve().parent
EXTERNAL = Path('/workspace/scratch/basalt-vio-browser-external')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['prepare', 'run'])
    args = parser.parse_args()
    cap = 120 if args.action == 'prepare' else 165
    ident = str(uuid.uuid4())
    folder = EXTERNAL / 'supervisor' / ident
    folder.mkdir(parents=True)
    result = {'run_id': ident, 'action': args.action, 'state': 'pending',
              'exit_code': None, 'timeout_seconds': cap, 'timed_out': False}
    receipt = folder / 'result.json'
    def save():
        receipt.write_text(json.dumps(result, indent=2) + '\n')
    save()
    started = time.monotonic()
    child = None
    try:
        with (folder / 'host.log').open('wb') as log:
            child = subprocess.Popen(['node', str(HERE / ('prepare.cjs' if args.action == 'prepare' else 'run.cjs'))],
                                     stdout=log, stderr=subprocess.STDOUT, start_new_session=True,
                                     cwd=HERE.parent.parent)
            try:
                result['exit_code'] = child.wait(timeout=cap)
            except subprocess.TimeoutExpired:
                result['timed_out'] = True
                os.killpg(child.pid, signal.SIGTERM)
                try:
                    child.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    os.killpg(child.pid, signal.SIGKILL)
                    child.wait(timeout=3)
                result['exit_code'] = 124
            # A child that exits unexpectedly must not leave owned Chromium running.
            try:
                os.killpg(child.pid, signal.SIGTERM)
                result['remaining_group_term_sent'] = True
                time.sleep(0.1)
                # The leader may already have exited while a descendant ignores
                # TERM. Do not use leader.poll() as proof the group is gone.
                try:
                    os.killpg(child.pid, signal.SIGKILL)
                    result['remaining_group_kill_sent'] = True
                except ProcessLookupError:
                    result['remaining_group_kill_sent'] = False
            except ProcessLookupError:
                result['remaining_group_term_sent'] = False
        result['state'] = 'completed' if result['exit_code'] == 0 else 'failed'
    except BaseException as error:
        result['state'] = 'failed'
        result['error'] = str(error)
        if child is not None:
            try:
                os.killpg(child.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
        raise
    finally:
        result['wall_seconds'] = time.monotonic() - started
        save()
    print(json.dumps(result))
    return 0 if result['state'] == 'completed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
