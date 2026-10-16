"""MIT. Research-local sampled ownership; original cleanup/starttick rules unchanged."""
import resource
import subprocess
import time

from processes import remember


class Accounting:
    """Aggregate metadata only; CPU is this Python process, never child CPU."""
    def __init__(self):
        self.phases = {}

    def call(self, name, operation):
        started, before = time.monotonic(), resource.getrusage(resource.RUSAGE_SELF)
        try:
            return operation()
        finally:
            after = resource.getrusage(resource.RUSAGE_SELF)
            wall = time.monotonic() - started
            phase = self.phases.setdefault(name, {'calls': 0, 'wall_s': 0., 'user_s': 0., 'system_s': 0., 'maximum_wall_s': 0.})
            phase['calls'] += 1
            phase['wall_s'] += wall
            phase['user_s'] += after.ru_utime - before.ru_utime
            phase['system_s'] += after.ru_stime - before.ru_stime
            phase['maximum_wall_s'] = max(phase['maximum_wall_s'], wall)

    def snapshot(self):
        return {'sampling_interval_s': 1., 'cpu_scope': 'RUSAGE_SELF user/system only; excludes child CPU',
                'phase_scope': 'watch-total includes ownership/disk/waits; nested phases must not be summed',
                'ownership_limit': 'sampled ancestry with Linux startticks; final original cleanup and fresh subreaper adopted-child cleanup remain mandatory; not continuous process attestation',
                'disk_limit': 'hard32MiB per-file RLIMIT unchanged; aggregate128MiB sampled1Hz and checked at child exit/finalization, not an aggregate filesystem quota',
                'phases': {name: dict(value) for name, value in self.phases.items()}}


def watch(child, timeout, owned, monitor=None, accounting=None):
    """One ownership/disk sample per second, plus mandatory exit sample.

    The child wait uses the exact remaining deadline. Slow samples consume that
    same allowance; no timeout reset, catch-up scan burst, or product gate edit.
    Cleanup stays with the caller in finally, including when a sample raises.
    """
    accounting = accounting if accounting is not None else Accounting()

    def run():
        deadline = time.monotonic() + timeout
        next_sample = time.monotonic()

        def sample():
            accounting.call('ownership-sample', lambda: remember(child, owned))
            if monitor is not None:
                accounting.call('disk-sample', monitor)

        while True:
            now = time.monotonic()
            if now >= deadline:
                raise subprocess.TimeoutExpired(child.args, timeout)
            if now >= next_sample:
                sample_started = now
                sample()
                next_sample = max(sample_started + 1., time.monotonic())
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise subprocess.TimeoutExpired(child.args, timeout)
            wait_for = min(remaining, max(0., next_sample - time.monotonic()))
            if wait_for <= 0:
                continue
            try:
                code = child.wait(timeout=wait_for)
            except subprocess.TimeoutExpired:
                continue
            sample()
            # The terminal scan also consumes the unchanged caller allowance.
            if time.monotonic() > deadline:
                raise subprocess.TimeoutExpired(child.args, timeout)
            return code

    return accounting.call('watch-total', run)
