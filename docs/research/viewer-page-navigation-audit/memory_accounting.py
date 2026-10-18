"""Conservative cgroup accounting for bounded authored checks, not cache reclamation."""
from pathlib import Path

ACCOUNTING = 'anon+shmem+kernel+file_dirty+file_writeback+unevictable/v1'
REQUIRED = ('anon', 'shmem', 'kernel', 'file', 'file_dirty', 'file_writeback', 'unevictable')


def decode_snapshot(current_text, stat_text):
    # cgroup files are sampled separately: these are observations, not an atomic snapshot.
    current = int(current_text.strip())
    stat = dict((key, int(value)) for key, value in
                (line.split() for line in stat_text.splitlines()))
    if current < 0 or any(value < 0 for value in stat.values()):
        raise ValueError('negative-cgroup-memory-field')
    if any(key not in stat for key in REQUIRED):
        raise ValueError('missing-required-cgroup-memory-field')
    accounted = sum(stat[key] for key in REQUIRED if key != 'file')
    return {
        'accounting': ACCOUNTING,
        'memoryCurrentBytes': current,
        'memoryStatBytesAndCounters': stat,
        'conservativeAccountedBytes': accounted,
        # Informational ONLY; never subtracted from accounted bytes or promised reclaimed.
        'potentiallyReclaimableNonShmemFileBytesUnguaranteed': max(0,
            stat['file'] - stat['shmem'] - stat['file_dirty'] -
            stat['file_writeback'] - stat['unevictable']),
        'sampling': 'separate-current-and-stat-reads-not-atomic',
    }


def read_snapshot(cgroup=Path('/sys/fs/cgroup')):
    return decode_snapshot((cgroup / 'memory.current').read_text(),
                           (cgroup / 'memory.stat').read_text())


class MemoryEvidence:
    """Bounded receipt: full before/latest/peak stats plus every field's sampled range."""
    def __init__(self, first):
        self.before = first
        self.latest = first
        self.peak = first
        self.samples = 0
        self.ranges = {}
        self.current_min = first['memoryCurrentBytes']
        self.current_max = first['memoryCurrentBytes']
        self.observe(first)

    def observe(self, sample):
        self.samples += 1
        self.latest = sample
        if sample['conservativeAccountedBytes'] > self.peak['conservativeAccountedBytes']:
            self.peak = sample
        self.current_min = min(self.current_min, sample['memoryCurrentBytes'])
        self.current_max = max(self.current_max, sample['memoryCurrentBytes'])
        for key, value in sample['memoryStatBytesAndCounters'].items():
            prior = self.ranges.setdefault(key, {'minimum': value, 'maximum': value})
            prior['minimum'] = min(prior['minimum'], value)
            prior['maximum'] = max(prior['maximum'], value)

    def receipt(self):
        return {'before': self.before, 'latest': self.latest, 'peakAccounted': self.peak,
                'sampleCount': self.samples, 'memoryStatSampledRanges': self.ranges,
                'memoryCurrentMinimumBytes': self.current_min,
                'memoryCurrentMaximumBytes': self.current_max,
                'history': 'full-before-latest-peak-and-all-field-ranges-not-full-time-series'}
