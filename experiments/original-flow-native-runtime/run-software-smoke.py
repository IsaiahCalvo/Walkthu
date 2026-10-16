#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""One authored real-WASM smoke; own subprocess cleanup, not a performance gate."""
import ctypes
import hashlib
import json
import os
from pathlib import Path
import signal
import subprocess
import time
import uuid

ROOT = Path(__file__).resolve().parents[2]
OUT = Path('/workspace/scratch/original-flow-native-smoke-external') / uuid.uuid4().hex
OUT.mkdir(parents=True)
DATA = OUT / 'owned'
DATA.mkdir()
START = time.monotonic()
NODE = '/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'
ARGV = [NODE, 'experiments/original-flow-native-runtime/software-smoke.mjs', str(DATA)]

def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

paths = [p for p in (ROOT / 'experiments/original-flow-native-runtime').iterdir() if p.is_file()]
paths += list((ROOT / 'apps/mobile/src/features/capture').glob('original-flow-native-*'))
pins = {str(p.relative_to(ROOT)): digest(p) for p in paths}
receipt = {'state': 'pending', 'argv': ARGV, 'cwd': str(ROOT), 'cpu': 1, 'cap_s': 120,
           'execution_cap_s': 85, 'cleanup_cap_s': 30, 'source_sha256': pins,
           'contention': 'Shared host/root production build; no latency qualification',
           'scope': 'Authored rasters/IMUs, real pinned WASM/profile/provider; no acquired camera/accuracy proof'}
child = None
cleaning = False

class Interrupted(Exception):
    pass

def save():
    temporary = OUT / 'receipt.tmp'
    temporary.write_text(json.dumps(receipt, indent=2) + '\n')
    temporary.replace(OUT / 'receipt.json')

def scan():
    found = []
    for p in Path('/proc').iterdir():
        if not p.name.isdecimal():
            continue
        try:
            text = (p / 'stat').read_text()
            f = text[text.rfind(')') + 2:].split()
            # This standalone runner has no baseline children. Ownership is the
            # launched session or children adopted by our verified subreaper.
            if child and (int(f[2]) == child.pid or int(f[1]) == os.getpid()):
                found.append({'pid': int(p.name), 'state': f[0], 'parent': int(f[1]),
                              'group': int(f[2]), 'start_ticks': f[19]})
        except (OSError, ValueError, IndexError):
            pass
    return found

def reap():
    while True:
        try:
            pid, status = os.waitpid(-1, os.WNOHANG)
            if not pid:
                return
            receipt.setdefault('reaped', []).append({'pid': pid, 'status': status})
        except ChildProcessError:
            return

def interrupted(number, _frame):
    receipt.setdefault('signals', []).append(number)
    if not cleaning:
        raise Interrupted('controlled-interruption')

save()
signal.signal(signal.SIGTERM, interrupted)
signal.signal(signal.SIGINT, interrupted)
try:
    library = ctypes.CDLL(None, use_errno=True)
    enabled = ctypes.c_int()
    if library.prctl(36, 1, 0, 0, 0) != 0 or library.prctl(37, ctypes.byref(enabled), 0, 0, 0) != 0 or enabled.value != 1:
        raise RuntimeError('verified-child-subreaper-required')
    receipt['subreaper_verified'] = True
    save()
    with (OUT / 'smoke.log').open('wb') as log:
        child = subprocess.Popen(['taskset', '-c', '1', *ARGV], cwd=ROOT,
                                 stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
        receipt['pid'] = child.pid
        save()
        try:
            child.wait(timeout=max(.01, 85 - (time.monotonic() - START)))
        except subprocess.TimeoutExpired:
            receipt['timed_out'] = True
        finally:
            # Preserve the real return code separately from cleanup and gate.
            receipt['child_exit_before_cleanup'] = child.poll()
except BaseException as error:
    receipt['error'] = type(error).__name__ + ':' + str(error)[:256]
finally:
    cleaning = True
    begin = time.monotonic()
    receipt['original_residue'] = scan()
    try:
        if child and child.poll() is None:
            os.killpg(child.pid, signal.SIGTERM)
            try:
                child.wait(timeout=.5)
            except subprocess.TimeoutExpired:
                os.killpg(child.pid, signal.SIGKILL)
                child.wait(timeout=.5)
        reap()
        while scan() and time.monotonic() - begin < 20:
            for member in scan():
                if member['state'] != 'Z':
                    # Check start identity again immediately before signaling.
                    if member in scan():
                        try:
                            os.kill(member['pid'], signal.SIGKILL)
                        except ProcessLookupError:
                            pass
            reap()
            if scan():
                time.sleep(.01)
        reap()
    except BaseException as error:
        receipt['cleanup_error'] = type(error).__name__
    receipt.update(final_owned_group=scan(), cleanup_wall_s=time.monotonic() - begin,
                   exit_code=None if child is None else child.returncode,
                   source_unchanged=all(digest(ROOT / p) == h for p, h in pins.items()),
                   wall_s=time.monotonic() - START)
    receipt['log_sha256'] = digest(OUT / 'smoke.log') if (OUT / 'smoke.log').exists() else None
    receipt['state'] = 'passed' if (child is not None and child.returncode == 0 and
        receipt.get('subreaper_verified') and not receipt.get('error') and not receipt.get('timed_out') and
        not receipt.get('signals') and not receipt.get('cleanup_error') and not receipt['final_owned_group'] and
        receipt['cleanup_wall_s'] <= 30 and receipt['source_unchanged'] and receipt['wall_s'] <= 120) else 'failed'
    save()
    print(json.dumps({'receipt': str(OUT / 'receipt.json'), **receipt}))
raise SystemExit(0 if receipt['state'] == 'passed' else 1)
