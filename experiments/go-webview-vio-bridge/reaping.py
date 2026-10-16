"""Original MIT Linux-only child ownership. Never adopts/reaps pre-existing PID1 zombies."""
import ctypes
import os
import signal
import time
from pathlib import Path


def enable_subreaper():
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.prctl(36, 1, 0, 0, 0) != 0:
        raise OSError(ctypes.get_errno(), 'PR_SET_CHILD_SUBREAPER')
    observed = ctypes.c_int()
    if libc.prctl(37, ctypes.byref(observed), 0, 0, 0) != 0 or observed.value != 1:
        raise RuntimeError('subreaper-not-enabled')
    return {'linux_child_subreaper': True, 'owner_pid': os.getpid(), 'historical_pid1_zombies_claimed': False}


def children():
    selected = {}
    for p in Path('/proc').iterdir():
        if not p.name.isdecimal():
            continue
        try:
            tail = (p / 'stat').read_text().rsplit(')', 1)[1].split()
            if int(tail[1]) == os.getpid():
                selected[int(p.name)] = int(tail[19])
        except (OSError, ValueError, IndexError):
            continue
    if len(selected) > 512:
        raise RuntimeError('owned-child-cap')
    return selected


def reap():
    result = []
    while True:
        try:
            pid, status = os.waitpid(-1, os.WNOHANG)
        except ChildProcessError:
            break
        if pid == 0:
            break
        result.append({'pid': pid, 'wait_status': status})
        if len(result) > 512:
            raise RuntimeError('reaped-child-cap')
    return result


def cleanup_adopted():
    """Call ONLY after Popen leader wait/cleanup, so its returncode cannot be stolen.
    This fresh single-job supervisor spawns no unrelated children. Recheck Linux
    startticks immediately before signalling each own/adopted direct child."""
    reaped, signalled = [], []
    for sig in (signal.SIGTERM, signal.SIGKILL):
        selected = children()
        for pid, started in selected.items():
            if children().get(pid) != started:
                continue
            try:
                os.kill(pid, sig)
                signalled.append({'pid': pid, 'signal': sig})
            except ProcessLookupError:
                pass
        if sig == signal.SIGTERM:
            time.sleep(.05)
        reaped.extend(reap())
    deadline = time.monotonic() + .5
    while children() and time.monotonic() < deadline:
        reaped.extend(reap())
        time.sleep(.01)
    reaped.extend(reap())
    remaining = children()
    return {'reaped': reaped, 'signalled': signalled, 'remaining_owned_children': sorted(remaining),
            'scope': 'only children of this fresh subreaper after its single launched job; no historical/global-zero assertion'}
