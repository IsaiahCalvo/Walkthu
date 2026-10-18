# SPDX-License-Identifier: MIT
"""One fixed build/authored/private equivalence lease, aggregate output only."""
import json
import os
from pathlib import Path
import resource
import signal
import subprocess
import sys
import time

from run import group, memory, process, sha, write

MIB, GIB = 1024**2, 1024**3


def main():
    os.sched_setaffinity(0, {0})
    resource.setrlimit(resource.RLIMIT_AS, (96 * MIB, resource.RLIM_INFINITY))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_FSIZE, (4 * MIB,) * 2)
    plan_path, expected = sys.argv[1:]
    if Path(plan_path).stat().st_size > 65536 or sha(plan_path) != expected:
        raise ValueError('exact bounded plan required')
    plan = json.loads(Path(plan_path).read_text())
    if plan.get('enabled') is not True:
        raise ValueError('private equivalence disabled pending root admission')
    freeze_path = Path(plan['freeze_path'])
    if freeze_path.stat().st_size > 8 * MIB or sha(freeze_path) != plan['freeze_sha256']:
        raise ValueError('exact bounded source freeze required')
    freeze = json.loads(freeze_path.read_text())
    out = Path(plan['output_path'])
    if out.exists() or out.is_symlink() or not out.resolve().is_relative_to(Path('/dev/shm')):
        raise ValueError('fresh external output root required')
    out.mkdir()
    start = time.monotonic()
    record = {'status': 'failed', 'plan_sha256': expected, 'freeze_sha256': plan['freeze_sha256'],
              'initial': memory(), 'phases': [], 'samples': [], 'entry_epochs': [], 'known': [],
              'source_pre_held': False, 'source_post_held': False, 'source_final_held': False,
              'private_phase_launched': False, 'raw_details_written': False, 'network_requests': 0,
              'physical_FPR': None, 'native_hardware_qualification': None}
    pid = os.getpid()
    for _ in range(3):
        row = process(pid)
        if row is None:
            break
        record['entry_epochs'].append(row)
        pid = row['ppid']
    child, groups, peak, error = None, [], 0, None

    def interrupted(signum, frame):
        raise TimeoutError('fixed private equivalence 20 s work deadline')

    signal.signal(signal.SIGALRM, interrupted)
    signal.signal(signal.SIGTERM, interrupted)
    signal.signal(signal.SIGINT, interrupted)
    signal.alarm(20)

    def source_guard():
        if sha(plan_path) != expected or sha(freeze_path) != plan['freeze_sha256']:
            raise ValueError('plan/freeze changed')
        for pin in freeze['pins']:
            path = Path(pin['path'])
            if str(path.resolve()) != pin['realpath'] or path.stat().st_size != pin['bytes'] or sha(path) != pin['sha256']:
                raise ValueError('source/tool/metadata pin changed')
        alias = freeze['node_modules_alias']
        if not Path(alias['path']).is_symlink() or str(Path(alias['path']).resolve()) != alias['target']:
            raise ValueError('installed dependency alias changed')

    def guard():
        nonlocal peak
        state = memory()
        rows = [row for pgid in groups for row in group(pgid)]
        own = process(os.getpid())
        rss = sum(row['rss'] for row in rows) + (own['rss'] if own else 0)
        peak = max(peak, rss)
        record['samples'].append({'since_entry_s': time.monotonic() - start, 'owned_rss': rss, **state})
        for row in rows:
            if not any(prior['pid'] == row['pid'] and prior['start'] == row['start'] for prior in record['known']):
                record['known'].append(row)
        growth = plan.get('forecast_other_growth_bytes')
        if type(growth) is not int or growth < 0:
            raise ValueError('fresh concurrent-other growth required')
        if state['conservative'] + 128 * MIB + 4 * MIB + growth + GIB >= state['ceiling'] or rss > 128 * MIB:
            raise RuntimeError('own128/output4/othergrowth/inside1 strict15 refusal')
        fs = os.statvfs('/dev/shm')
        if fs.f_bavail * fs.f_frsize < 512 * MIB:
            raise RuntimeError('external filesystem floor')
        if sum(p.stat().st_size for p in out.iterdir() if p.is_file()) > 3 * MIB:
            raise RuntimeError('output body cap; receipt reserve retained')
        if time.monotonic() - start > 20:
            raise TimeoutError('fixed 20 s complete work deadline')

    try:
        guard()
        source_guard()
        record['source_pre_held'] = True
        bundle = out / 'comparison.cjs'
        commands = [
            ('build', [plan['esbuild_path'], plan['entry_path'], '--bundle', '--platform=node', '--format=cjs',
                       '--target=node22', '--outfile=' + str(bundle), '--metafile=' + str(out / 'build-meta.json'), '--log-level=warning']),
            ('authored', [plan['node_path'], '--max-old-space-size=64', str(bundle), '--authored',
                          plan_path, expected, str(out / 'authored-aggregate.json')]),
            ('private', [plan['node_path'], '--max-old-space-size=64', str(bundle), '--private',
                         plan_path, expected, str(out / 'private-aggregate.json')]),
        ]
        for label, argv in commands:
            before = time.monotonic()
            with (out / (label + '.stdout')).open('xb') as stdout, (out / (label + '.stderr')).open('xb') as stderr:
                child = subprocess.Popen(argv, cwd=plan['root'], env={**os.environ, 'NODE_OPTIONS': '--max-old-space-size=64'},
                                         stdout=stdout, stderr=stderr, start_new_session=True,
                                         preexec_fn=lambda: resource.setrlimit(resource.RLIMIT_AS,
                                             (resource.RLIM_INFINITY, resource.RLIM_INFINITY)))
                if label == 'private':
                    record['private_phase_launched'] = True
                groups.append(child.pid)
                while True:
                    guard()
                    if child.poll() is not None:
                        break
                    time.sleep(.1)
                code = child.returncode
            record['phases'].append({'label': label, 'exit': code, 'seconds': time.monotonic() - before})
            if code != 0 or group(child.pid):
                raise RuntimeError('fixed phase failed or retained owned processes')
            if label == 'build':
                record['bundle_sha256'] = sha(bundle)
                metadata = json.loads((out / 'build-meta.json').read_text())
                actual_inputs = {str((Path(plan['root']) / name).resolve()) for name in metadata['inputs']}
                pinned = {pin['realpath'] for pin in freeze['pins']}
                if not actual_inputs <= pinned:
                    raise RuntimeError('bundle consumed an undeclared source body')
            else:
                aggregate_path = out / (label + '-aggregate.json')
                if aggregate_path.stat().st_size > 65536:
                    raise ValueError('bounded safe aggregate required')
                result = json.loads(aggregate_path.read_text())
                if result.get('status') != 'passed':
                    raise RuntimeError('actual aggregate did not pass')
                if label == 'authored' and result.get('authored_controls') != 12:
                    raise RuntimeError('all twelve authored controls required before private phase')
                record[label + '_aggregate_sha256'] = sha(aggregate_path)
            child = None
        guard()
        source_guard()
        record['source_post_held'] = True
    except BaseException as exc:
        # Never publish subprocess contents or exception details from private data.
        error = type(exc).__name__ + ': details withheld'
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
        except BaseException:
            error = (error or '') + '; final source guard failed'
        record.update(error=error, seconds=time.monotonic() - start, final=memory(), owned_peak_rss=peak)
        record['oom_deltas'] = {key: record['final'][key] - record['initial'][key]
                                for key in ('oom', 'oom_kill', 'oom_group_kill')}
        if (error is None and record['source_post_held'] and record['source_final_held'] and not record['remaining_owned']
                and not any(record['oom_deltas'].values()) and record['seconds'] < 30):
            record['status'] = 'passed'
        write(out / 'receipt.json', record)
        print(json.dumps({'status': record['status'], 'seconds': record['seconds'],
                          'receipt_sha256': sha(out / 'receipt.json'), 'error': error}))
    return 0 if record['status'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
