# SPDX-License-Identifier: MIT
"""Bounded authored RED/GREEN integration owner; no private data or networking."""
import hashlib
import json
import os
from pathlib import Path
import resource
import signal
import subprocess
import sys
import time

MIB, GIB = 1024**2, 1024**3
HERE = Path(__file__).resolve().parent


def sha(path):
    value = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(32768), b''):
            value.update(block)
    return value.hexdigest()


def process(pid):
    try:
        s = (Path('/proc') / str(pid) / 'stat').read_text().rsplit(')', 1)[1].split()
        return {'pid': pid, 'start': s[19], 'ppid': int(s[1]), 'pgid': int(s[2]),
                'rss': int(s[21]) * os.sysconf('SC_PAGE_SIZE')}
    except FileNotFoundError:
        return None


def group(pgid):
    rows = []
    for path in Path('/proc').iterdir():
        if path.name.isdigit():
            row = process(int(path.name))
            if row and row['pgid'] == pgid:
                rows.append(row)
    return rows


def memory():
    root = Path('/sys/fs/cgroup')
    stat = dict(line.split() for line in (root / 'memory.stat').read_text().splitlines())
    events = dict(line.split() for line in (root / 'memory.events').read_text().splitlines())
    return {'conservative': sum(int(stat[key]) for key in ('anon', 'shmem', 'kernel', 'file_dirty', 'file_writeback', 'unevictable')),
            'full_memory_stat': {key: int(value) for key, value in stat.items()},
            'raw_memory_current': int((root / 'memory.current').read_text()),
            'ceiling': min(15 * GIB, int((root / 'memory.max').read_text())),
            **{key: int(events[key]) for key in ('oom', 'oom_kill', 'oom_group_kill')}}


def write(path, value):
    with Path(path).open('x') as stream:
        json.dump(value, stream, indent=2, allow_nan=False)
        stream.write('\n')
        stream.flush()
        os.fsync(stream.fileno())


def main():
    os.sched_setaffinity(0, {0})
    # V8 reserves a large address cage. Only the Python owner has a soft AS cap;
    # Node's heap is bounded separately and every owned group shares the RSS cap.
    resource.setrlimit(resource.RLIMIT_AS, (128 * MIB, resource.RLIM_INFINITY))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_FSIZE, (8 * MIB,) * 2)
    plan_path, expected = sys.argv[1:]
    if Path(plan_path).stat().st_size > 65536 or sha(plan_path) != expected:
        raise ValueError('exact bounded plan required')
    plan = json.loads(Path(plan_path).read_text())
    if plan.get('enabled') is not True:
        raise ValueError('authored runtime disabled pending root admission')
    freeze_path = Path(plan['freeze_path'])
    if freeze_path.stat().st_size > 8 * MIB or sha(freeze_path) != plan['freeze_sha256']:
        raise ValueError('exact bounded source freeze required')
    freeze = json.loads(freeze_path.read_text())
    out, cache = Path(plan['output_path']), Path(plan['cache_path'])
    if (any(path.is_symlink() or not path.resolve().is_relative_to(Path('/dev/shm')) or path.exists()
            for path in (out, cache))):
        raise ValueError('fresh isolated external output/cache required')
    out.mkdir()
    start = time.monotonic()
    record = {'status': 'failed', 'plan_sha256': expected, 'freeze_sha256': plan['freeze_sha256'],
              'initial': memory(), 'phases': [], 'samples': [], 'known': [], 'entry_epochs': [],
              'source_pre_held': False, 'source_post_held': False, 'source_final_held': False,
              'private_source_read': False, 'network_requests': 0, 'native_hardware_qualified': False}
    pid = os.getpid()
    for _ in range(3):
        row = process(pid)
        if row is None:
            break
        record['entry_epochs'].append(row)
        pid = row['ppid']
    child, groups, peak, error = None, [], 0, None

    def source_guard():
        if sha(plan_path) != expected or sha(freeze_path) != plan['freeze_sha256']:
            raise ValueError('exact plan/freeze changed')
        alias = freeze['node_modules_alias']
        if not Path(alias['path']).is_symlink() or str(Path(alias['path']).resolve()) != alias['target']:
            raise ValueError('exact installed dependency alias changed')
        for pin in freeze['pins']:
            path = Path(pin['path'])
            if str(path.resolve()) != pin['realpath'] or path.stat().st_size != pin['bytes'] or sha(path) != pin['sha256']:
                raise ValueError('selected source/tool/dependency body changed')

    def interrupted(signum, frame):
        raise TimeoutError('fixed complete 50 s work deadline')

    signal.signal(signal.SIGALRM, interrupted)
    signal.signal(signal.SIGTERM, interrupted)
    signal.signal(signal.SIGINT, interrupted)
    signal.alarm(50)

    def guard():
        nonlocal peak
        state = memory()
        rows = [row for pgid in groups for row in group(pgid)]
        owner = process(os.getpid())
        rss = sum(row['rss'] for row in rows) + (owner['rss'] if owner else 0)
        peak = max(peak, rss)
        record['samples'].append({'since_entry_s': time.monotonic() - start, 'owned_rss': rss, **state})
        for row in rows:
            if not any(p['pid'] == row['pid'] and p['start'] == row['start'] for p in record['known']):
                record['known'].append(row)
        growth = plan.get('forecast_other_growth_bytes')
        if type(growth) is not int or growth < 0:
            raise ValueError('fresh concurrent-other growth required')
        if state['conservative'] + 384 * MIB + 8 * MIB + growth + GIB >= state['ceiling']:
            raise RuntimeError('combined 384 MiB / output8 / othergrowth / inside1 strict15 admission')
        if rss > 384 * MIB:
            raise RuntimeError('combined owned RSS cap')
        fs = os.statvfs('/dev/shm')
        if fs.f_bavail * fs.f_frsize < 512 * MIB:
            raise RuntimeError('external filesystem floor')
        size = sum(p.stat().st_size for root in (out, cache) if root.exists() for p in root.rglob('*') if p.is_file())
        if size > 6 * MIB:
            raise RuntimeError('new output/cache body cap; receipt reserve retained')
        if time.monotonic() - start > 50:
            raise TimeoutError('complete fixed 50 s work bound')

    try:
        guard()
        source_guard()
        record['source_pre_held'] = True
        for label in ('red', 'green'):
            report = out / (label + '-tests.json')
            env = {**os.environ, 'CI': '1', 'NODE_OPTIONS': '--max-old-space-size=128',
                   'WALKTHU_SIGNAL_REPORT': str(report), 'WALKTHU_SIGNAL_BASELINE_PHONE':
                       str(HERE / 'baseline-phone-lab.ts') if label == 'red' else ''}
            before = time.monotonic()
            with (out / (label + '.stdout')).open('xb') as stdout, (out / (label + '.stderr')).open('xb') as stderr:
                child = subprocess.Popen(plan['command'], cwd=plan['root'], env=env, stdout=stdout,
                                         stderr=stderr, start_new_session=True,
                                         preexec_fn=lambda: resource.setrlimit(resource.RLIMIT_AS,
                                             (resource.RLIM_INFINITY, resource.RLIM_INFINITY)))
                groups.append(child.pid)
                while True:
                    guard()
                    if child.poll() is not None:
                        break
                    time.sleep(.1)
                code = child.returncode
                if group(child.pid):
                    raise RuntimeError('completed phase retained owned processes')
            row = {'label': label, 'exit': code, 'seconds': time.monotonic() - before}
            record['phases'].append(row)
            if not report.is_file() or report.stat().st_size > MIB:
                raise RuntimeError('bounded actual Vitest JSON report required')
            result = json.loads(report.read_text())
            counts = {key: result.get(key) for key in ('numTotalTests', 'numPassedTests', 'numFailedTests', 'numPendingTests')}
            row['counts'] = counts
            if counts['numTotalTests'] != 12 or counts['numPendingTests'] != 0:
                raise RuntimeError('exact authored test count required')
            if label == 'red':
                named = [case for suite in result.get('testResults', []) for case in suite.get('assertionResults', [])
                         if 'exposes original native seconds and g bits' in case.get('title', '')]
                if code == 0 or len(named) != 1 or named[0].get('status') != 'failed' or not any(
                        'source_time' in message for message in named[0].get('failureMessages', [])):
                    raise RuntimeError('old source must fail the exact missing native-source input assertion')
                row['expected_missing_api_failure_observed'] = True
            elif code != 0 or counts['numPassedTests'] != 12 or counts['numFailedTests'] != 0:
                raise RuntimeError('actual twelve green integration cases required')
            child = None
        guard()
        source_guard()
        record['source_post_held'] = True
    except BaseException as exc:
        error = type(exc).__name__ + ': ' + str(exc)
    finally:
        signal.alarm(0)
        for pgid in groups:
            for sig in (signal.SIGTERM, signal.SIGKILL):
                if group(pgid):
                    try:
                        os.killpg(pgid, sig)
                    except ProcessLookupError:
                        pass
            if child and child.pid == pgid:
                try:
                    child.wait(timeout=1)
                except subprocess.TimeoutExpired:
                    pass
        record['remaining_owned'] = [row for pgid in groups for row in group(pgid)]
        try:
            source_guard()
            record['source_final_held'] = True
        except BaseException as exc:
            error = (error or '') + '; final source guard: ' + str(exc)
        record.update(final=memory(), seconds=time.monotonic() - start, error=error, owned_peak_rss=peak)
        record['oom_deltas'] = {key: record['final'][key] - record['initial'][key]
                                for key in ('oom', 'oom_kill', 'oom_group_kill')}
        if (error is None and record['source_post_held'] and record['source_final_held']
                and not record['remaining_owned'] and not any(record['oom_deltas'].values()) and record['seconds'] < 60):
            record['status'] = 'passed'
        write(out / 'receipt.json', record)
        print(json.dumps({'status': record['status'], 'receipt_sha256': sha(out / 'receipt.json'),
                          'seconds': record['seconds'], 'error': error}))
    return 0 if record['status'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
