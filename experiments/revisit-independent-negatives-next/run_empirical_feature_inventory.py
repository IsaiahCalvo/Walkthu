# SPDX-License-Identifier: MIT
"""Disabled-plan owner for one complete feature-only index experiment.

No network/reference reader exists. Fresh root admission, pinned numerical tools,
all source checks and complete EOF inventory are prerequisites, not assumptions.
"""
import hashlib
import importlib
import json
import os
from pathlib import Path
import resource
import signal
import sys
import time

from produce_empirical_inventory import load_frozen_engine, produce

GIB = 1024**3
MIB = 1024**2


def sha(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(32768), b''):
            digest.update(block)
    return digest.hexdigest()


def memory():
    root = Path('/sys/fs/cgroup')
    stat = {key: int(value) for key, value in
            (line.split() for line in (root / 'memory.stat').read_text().splitlines())}
    events = {key: int(value) for key, value in
              (line.split() for line in (root / 'memory.events').read_text().splitlines())}
    fields = ('anon', 'shmem', 'kernel', 'file_dirty', 'file_writeback', 'unevictable')
    return {'accounting': '+'.join(fields), 'conservative_bytes': sum(stat[key] for key in fields),
            'raw_memory_current': int((root / 'memory.current').read_text()), 'full_memory_stat': stat,
            'strict_ceiling': min(15 * GIB, int((root / 'memory.max').read_text())),
            **{key: events[key] for key in ('oom', 'oom_kill', 'oom_group_kill')}}


def epoch(pid):
    try:
        fields = (Path('/proc') / str(pid) / 'stat').read_text().rsplit(')', 1)[1].split()
        return {'pid': pid, 'start': fields[19], 'ppid': int(fields[1]), 'pgid': int(fields[2])}
    except FileNotFoundError:
        return None


def total_bytes(root):
    total = 0
    for path in root.iterdir():
        if path.is_symlink() or not path.is_file():
            raise ValueError('only flat regular private source/output files admitted')
        total += path.stat().st_size
    return total


def main():
    # NumPy may reserve virtual mappings; this is not a2GiB physical allowance.
    # Actual RSS remains128MiB, measured throughout, and failure stays failure.
    resource.setrlimit(resource.RLIMIT_AS, (2 * GIB, 2 * GIB))
    resource.setrlimit(resource.RLIMIT_CPU, (85, 85))
    resource.setrlimit(resource.RLIMIT_FSIZE, (8 * MIB, 8 * MIB))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    os.sched_setaffinity(0, {0})
    os.environ['OPENBLAS_NUM_THREADS'] = '1'
    os.environ['OMP_NUM_THREADS'] = '1'
    os.environ['MKL_NUM_THREADS'] = '1'
    plan_path, expected = sys.argv[1:]
    if Path(plan_path).stat().st_size > 65536 or sha(plan_path) != expected:
        raise ValueError('bounded exact plan required')
    plan = json.loads(Path(plan_path).read_text())
    output = Path(plan['output_path'])
    features = Path(plan['feature_root'])
    if any(not path.resolve().is_relative_to(Path('/dev/shm')) for path in (output, features)):
        raise ValueError('raw sources/private outputs must remain under /dev/shm')
    output.mkdir()
    start = time.monotonic()
    record = {'status': 'failed', 'plan_sha256': expected, 'initial': memory(),
              'source_pre_held': False, 'source_post_held': False, 'source_final_held': False,
              'optical_numeric_values_consumed': False, 'network_requests': 0,
              'physical_FPR': None, 'automaticFixAuthorized': False, 'entry_epochs': [], 'samples': []}
    pid = os.getpid()
    for _ in range(3):
        row = epoch(pid)
        if row is None:
            break
        record['entry_epochs'].append(row)
        pid = row['ppid']
    error, last_sample = None, -1.0

    def interrupt(signum, frame):
        raise TimeoutError('fixed80s complete inventory work deadline')

    signal.signal(signal.SIGALRM, interrupt)
    signal.signal(signal.SIGTERM, interrupt)
    signal.signal(signal.SIGINT, interrupt)
    signal.alarm(80)

    def source_guard():
        if sha(plan_path) != expected:
            raise ValueError('exact plan changed')
        for row in plan['pins']:
            path = Path(row['path'])
            if path.is_symlink() or not path.is_file() or path.stat().st_size != row['bytes'] or sha(path) != row['sha256']:
                raise ValueError('source/data/tool pin changed; raw contents withheld')

    def guard(force=False):
        nonlocal last_sample
        since = time.monotonic() - start
        if since > 80:
            raise TimeoutError('80s complete inventory work bound')
        if not force and since - last_sample < 0.25:
            return
        last_sample = since
        state = memory()
        rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024
        free = os.statvfs('/dev/shm').f_bavail * os.statvfs('/dev/shm').f_frsize
        row = {'since_entry_s': since, 'owned_peak_rss_bytes': rss, 'devshm_free': free, **state}
        record['samples'].append(row)
        growth = plan.get('forecast_other_growth_bytes')
        if type(growth) is not int or growth < 0:
            raise ValueError('fresh concurrent-other growth required')
        if state['conservative_bytes'] + 128 * MIB + 8 * MIB + growth + GIB >= state['strict_ceiling']:
            raise RuntimeError('own128/output8/othergrowth/inside1GiB strict15 admission')
        if rss > 128 * MIB or free < 512 * MIB:
            raise RuntimeError('RSS128MiB or512MiB external filesystem floor')
        if total_bytes(output) > 8 * MIB or total_bytes(features) + total_bytes(output) > 192 * MIB:
            raise RuntimeError('private output8MiB/combined original192MiB raw reservation')

    try:
        # A disabled preparation fails before hashing/reading any actual CSV.
        if plan.get('enabled') is not True or not isinstance(plan.get('numeric_runtime'), dict):
            raise ValueError('disabled pending fresh root/runtime qualification')
        runtime = plan['numeric_runtime']
        required = {plan['feature_receipt_path'], str(Path(__file__).resolve()),
                    str(features / 'test2_maggie.csv'), str(features / 'test3_maggie.csv')}
        pinned = {row['path'] for row in plan['pins']}
        if not required <= pinned or not runtime.get('pins') or not set(runtime['pins']) <= pinned:
            raise ValueError('actual source receipt/complete CSVs/owner/numerical runtime must be pinned')
        if (runtime.get('entry_path') not in runtime['pins'] or runtime.get('core_path') not in runtime['pins']
                or runtime.get('core_import') not in ('numpy.core._multiarray_umath', 'numpy._core._multiarray_umath')):
            raise ValueError('declared NumPy entry and actual numerical core paths must be pinned')
        guard(True)
        source_guard()
        record['source_pre_held'] = True
        import numpy as np
        if np.__version__ != runtime['version'] or str(Path(np.__file__).resolve()) != runtime['entry_path']:
            raise ValueError('selected pinned numerical runtime identity differs')
        core = importlib.import_module(runtime['core_import'])
        if str(Path(core.__file__).resolve()) != runtime['core_path']:
            raise ValueError('selected pinned numerical core identity differs')
        record['numeric_runtime'] = {'version': np.__version__, 'selected_pins': runtime['pins'],
            'core_import': runtime['core_import'], 'core_path': runtime['core_path'],
            'closure_limit': 'selected declared NumPy entry/core identities; OS/stdlib/DSO dependency closure not attested'}
        receipt_path = Path(plan['feature_receipt_path'])
        if receipt_path.stat().st_size > 8 * MIB:
            raise ValueError('bounded source acquisition receipt required')
        receipt = receipt_path.read_bytes()
        with load_frozen_engine(plan['experiments_root']) as engine:
            result = produce(engine, features, receipt, output, plan['producer_sha256'], guard)
        guard(True)
        source_guard()
        record['source_post_held'] = True
        record['result'] = result
        record['status'] = 'passed'
    except BaseException as exc:
        # Known errors intentionally withhold row values, vectors, candidates,
        # source timestamps and coordinates. Keep exception type only otherwise.
        allowed = (ValueError, RuntimeError, TimeoutError)
        error = type(exc).__name__ + (': ' + str(exc) if type(exc) in allowed else ': details withheld')
        record['status'] = 'failed'
    finally:
        signal.alarm(0)
        if record['source_pre_held']:
            try:
                source_guard()
                record['source_final_held'] = True
            except BaseException:
                record['status'] = 'failed'
                error = (error or '') + '; final source guard failed'
        record.update({'error': error, 'seconds': time.monotonic() - start, 'final': memory(),
                       'owned_peak_rss_bytes': resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024,
                       'scope': 'complete feature-only logical prior-episode index; no first-walk/online or physical accuracy/FPR qualification'})
        record['oom_deltas'] = {key: record['final'][key] - record['initial'][key]
                                for key in ('oom', 'oom_kill', 'oom_group_kill')}
        if any(record['oom_deltas'].values()) or record['seconds'] >= 90 or not record['source_final_held']:
            record['status'] = 'failed'
        gaps = [b['since_entry_s'] - a['since_entry_s'] for a, b in zip(record['samples'], record['samples'][1:])]
        record['maximum_observed_resource_sample_gap_s'] = max(gaps, default=None)
        record['preserved_private_files'] = [{'name': path.name, 'bytes': path.stat().st_size}
                                             for path in output.iterdir() if path.is_file()]
        receipt_bytes = 1 + sum(len(chunk.encode('utf-8')) for chunk in
                                json.JSONEncoder(indent=2, allow_nan=False).iterencode(record))
        feature_bytes = total_bytes(features) if features.is_dir() else 0
        if total_bytes(output) + receipt_bytes > 8 * MIB or feature_bytes + total_bytes(output) + receipt_bytes > 192 * MIB:
            raise RuntimeError('receipt forecast exceeds declared output cap; partial files preserved')
        with (output / 'execution-receipt.json').open('x') as stream:
            json.dump(record, stream, indent=2, allow_nan=False)
            stream.write('\n')
            stream.flush()
            os.fsync(stream.fileno())
        print(json.dumps({'status': record['status'], 'receipt_sha256': sha(output / 'execution-receipt.json'),
                          'error': error, 'seconds': record['seconds']}))
    return 0 if record['status'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
