"""Bounded full-gate read-only observations. No counter reset or process authority."""
import json
import os
from pathlib import Path
import time

PERIOD_S = .5
MAX_SAMPLES = 8000  # 4000s capacity, beyond the declared3740s outer+cleanup.
LIMIT = 15 * 1024**3
TMP_RESERVE = 512 * 1024**2
OVERLAY_RESERVE = 128 * 1024**2

class ResourceLimitError(RuntimeError):
    pass

class ResourceWatch:
    def __init__(self, output, reader=None, clock=time.monotonic):
        self.output = Path(output)
        self.reader = reader or self.read
        self.clock = clock
        self.baseline = None
        self.count = 0
        self.last_time = None
        self.failure = None
        self.summary = {'period_s': PERIOD_S, 'capacity': MAX_SAMPLES, 'samples': 0,
                        'max_gap_s': 0, 'peak_conservative_bytes': 0,
                        'peak_memory_current_bytes': 0, 'min_tmp_free_bytes': None,
                        'min_overlay_free_bytes': None, 'last': None}
        self.stream = self.output.open('x')

    @staticmethod
    def read():
        group = Path('/sys/fs/cgroup')
        stats = dict(line.split() for line in (group / 'memory.stat').read_text().splitlines())
        events = dict(line.split() for line in (group / 'memory.events').read_text().splitlines())
        value = {k: int(stats[k]) for k in ['anon', 'shmem', 'kernel']}
        value['memory_current'] = int((group / 'memory.current').read_text())
        value['oom'] = {k: int(events[k]) for k in ['oom', 'oom_kill', 'oom_group_kill']}
        for key, path in [('tmp_free', '/tmp'), ('overlay_free', '/workspace')]:
            s = os.statvfs(path); value[key] = s.f_bavail * s.f_frsize
        return value

    def sample(self, stage):
        try:
            if self.count >= MAX_SAMPLES: raise ResourceLimitError('sample-capacity-exhausted')
            value = self.reader()
            for key in ['anon', 'shmem', 'kernel', 'memory_current', 'tmp_free', 'overlay_free']:
                if type(value[key]) is not int or value[key] < 0: raise ResourceLimitError('invalid-observation')
            oom = value['oom']
            if set(oom) != {'oom', 'oom_kill', 'oom_group_kill'} or any(type(v) is not int or v < 0 for v in oom.values()):
                raise ResourceLimitError('invalid-oom-observation')
            now = self.clock()
            if self.last_time is not None and now < self.last_time: raise ResourceLimitError('monotonic-clock-rollback')
            if self.baseline is None: self.baseline = dict(oom)
            conservative = sum(value[k] for k in ['anon', 'shmem', 'kernel'])
            self.count += 1
            row = {**value, 'conservative': conservative, 'ordinal': self.count, 'monotonic_s': now, 'stage': stage}
            self.stream.write(json.dumps(row, separators=(',', ':')) + '\n'); self.stream.flush()
            self.summary['samples'] = self.count
            self.summary['max_gap_s'] = max(self.summary['max_gap_s'], now - self.last_time if self.last_time is not None else 0)
            self.last_time = now
            self.summary['peak_conservative_bytes'] = max(self.summary['peak_conservative_bytes'], conservative)
            self.summary['peak_memory_current_bytes'] = max(self.summary['peak_memory_current_bytes'], value['memory_current'])
            for key in ['tmp_free', 'overlay_free']:
                name = 'min_' + key + '_bytes'
                self.summary[name] = value[key] if self.summary[name] is None else min(self.summary[name], value[key])
            self.summary['last'] = row
            if conservative > LIMIT: raise ResourceLimitError('conservative-memory-limit')
            if oom != self.baseline: raise ResourceLimitError('oom-counter-change')
            if value['tmp_free'] < TMP_RESERVE: raise ResourceLimitError('tmp-reserve')
            if value['overlay_free'] < OVERLAY_RESERVE: raise ResourceLimitError('overlay-reserve')
            if self.failure: raise ResourceLimitError(self.failure)
            return row
        except Exception as error:
            if self.failure is None: self.failure = str(error)
            raise ResourceLimitError(self.failure) from error

    def close(self):
        self.stream.flush(); os.fsync(self.stream.fileno()); self.stream.close()
        return {**self.summary, 'oom_baseline': self.baseline, 'failure': self.failure}
