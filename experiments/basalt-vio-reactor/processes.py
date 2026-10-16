"""Original MIT Linux descendant ownership, including detached browser helpers."""
import os
from pathlib import Path
import signal
import subprocess
import time


def snapshot():
    out = {}
    for entry in Path('/proc').iterdir():
        if not entry.name.isdecimal():
            continue
        try:
            tail = (entry / 'stat').read_text().rsplit(')', 1)[1].split()
            out[int(entry.name)] = (int(tail[1]), int(tail[19]), tail[0])
        except (OSError, IndexError, ValueError):
            continue
    return out


def remember(child, owned):
    current = snapshot()
    selected = {child.pid, *(pid for pid, started in owned if pid in current and current[pid][1] == started)}
    changed = True
    while changed:
        changed = False
        for pid, (parent, started, state) in current.items():
            if parent in selected and pid not in selected:
                selected.add(pid)
                changed = True
    for pid in selected:
        if pid in current:
            owned.add((pid, current[pid][1]))
    if len(owned) > 512:
        raise ValueError('owned-process-cap')


def active(owned):
    current = snapshot()
    return [(pid, started) for pid, started in owned if pid in current and current[pid][1] == started and current[pid][2] not in ['Z', 'X']]


def watch(child, timeout, owned, monitor=None):
    deadline = time.monotonic() + timeout
    while True:
        remember(child, owned)
        if monitor is not None:
            monitor()
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise subprocess.TimeoutExpired(child.args, timeout)
        try:
            code = child.wait(timeout=min(.1, remaining))
            if monitor is not None:
                monitor()
            return code
        except subprocess.TimeoutExpired:
            pass


def cleanup(child, owned):
    remember(child, owned)
    for sig in [signal.SIGTERM, signal.SIGKILL]:
        # Match Linux start ticks before signalling each tracked descendant; a
        # reused PID is not ours. Include detached descendants outside the group.
        for pid, started in active(owned):
            try:
                os.kill(pid, sig)
            except ProcessLookupError:
                pass
        try:
            os.killpg(child.pid, sig)
        except ProcessLookupError:
            pass
        if sig == signal.SIGTERM:
            time.sleep(.1)
    child.wait(timeout=3)
    deadline = time.monotonic() + .5
    while active(owned) and time.monotonic() < deadline:
        time.sleep(.01)
    return {'observed_owned_processes': len(owned), 'active_owned_processes_after_cleanup': len(active(owned))}
