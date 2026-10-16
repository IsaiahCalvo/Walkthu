"""MIT. Build-specific descendant history; cleanup never enforces the history cap."""
import os
from pathlib import Path
import signal
import time

# A native application spawns many sequential compiler processes. This bounds
# retained identities, not concurrency; the replay helper's512 limit is too low.
MAX_OBSERVED_IDENTITIES = 8192


def snapshot():
    result = {}
    for entry in Path('/proc').iterdir():
        if not entry.name.isdecimal():
            continue
        try:
            fields = (entry / 'stat').read_text().rsplit(')', 1)[1].split()
            result[int(entry.name)] = (int(fields[1]), int(fields[19]), fields[0])
        except (OSError, IndexError, ValueError):
            continue
    return result


def remember(child, owned, *, enforce_limit=True):
    current = snapshot()
    selected = {child.pid, *(pid for pid, tick in owned
                            if pid in current and current[pid][1] == tick)}
    while True:
        descendants = {pid for pid, value in current.items() if value[0] in selected}
        if descendants <= selected:
            break
        selected |= descendants
    owned.update((pid, current[pid][1]) for pid in selected if pid in current)
    if enforce_limit and len(owned) > MAX_OBSERVED_IDENTITIES:
        raise ValueError('owned-build-process-history-cap')


def active(owned):
    current = snapshot()
    return [(pid, tick) for pid, tick in owned if pid in current and
            current[pid][1] == tick and current[pid][2] not in ('Z', 'X')]


def cleanup(child, owned):
    # The watch may have failed precisely because this cap was reached. Discover
    # and retire its actual descendants anyway, including detached process groups.
    remember(child, owned, enforce_limit=False)
    for sig in (signal.SIGTERM, signal.SIGKILL):
        for pid, tick in active(owned):
            # Verify identity again adjacent to the signal, not only at discovery.
            try:
                fields = Path(f'/proc/{pid}/stat').read_text().rsplit(')', 1)[1].split()
                same_identity = int(fields[19]) == tick
            except (OSError, IndexError, ValueError):
                same_identity = False
            if same_identity:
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
    return {'observed_owned_processes': len(owned),
            'history_limit': MAX_OBSERVED_IDENTITIES,
            'active_owned_processes_after_cleanup': len(active(owned))}
