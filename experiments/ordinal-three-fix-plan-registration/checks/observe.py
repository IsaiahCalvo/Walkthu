"""MIT. Saved external Bash/time/identity observer; a real caller tool exit is still mandatory."""
import time
START = time.monotonic()
import argparse
import hashlib
import json
import os
from pathlib import Path
import selectors
import shlex
import signal
import subprocess
import sys
import run

M = 1024**2


def resources(other):
    stats = dict(line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
    events = dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
    def free(path):
        value = os.statvfs(path)
        return value.f_bavail*value.f_frsize
    used = sum(int(stats[key]) for key in ('anon', 'shmem', 'kernel'))
    return {'conservative_bytes': used, 'forecast_bytes': used+512*M+other,
            'OOM3': {key: int(events[key]) for key in ('oom', 'oom_kill', 'oom_group_kill')},
            'tmp_free': free('/tmp'), 'workspace_free': free('/workspace')}


def guard(sample):
    if sample['forecast_bytes'] >= 15*1024**3 or any(sample['OOM3'].values()):
        raise ValueError('fresh-conservative-forecast-or-OOM')
    if sample['tmp_free'] < 512*M or sample['workspace_free'] < 128*M:
        raise ValueError('disk-floor')
    if time.monotonic()-START >= 35:
        raise TimeoutError('external-observer-whole35s')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--execute', action='store_true')
    parser.add_argument('--plan-sha256', required=True)
    parser.add_argument('--other-growth-bytes', type=int, required=True)
    parser.add_argument('--reserve-basis', required=True)
    args = parser.parse_args()
    if not args.execute or args.other_growth_bytes < 0 or not 1 <= len(args.reserve_basis) <= 256:
        raise ValueError('root-explicit-exact-plan-lease-required')
    body = (run.HERE/'plan.json').read_bytes()
    if hashlib.sha256(body).hexdigest() != args.plan_sha256:
        raise ValueError('exact-frozen-plan')
    plan = json.loads(body)
    plan['_sha256'] = args.plan_sha256
    baseline = resources(args.other_growth_bytes)
    guard(baseline)
    if baseline['workspace_free'] < 384*M:
        raise ValueError('initial-owned-output-reserve384MiB')
    output = Path(plan['output'])
    if output.exists() or any(p.is_symlink() for p in output.parents):
        raise ValueError('fresh-output')
    run.verify(plan)
    owner = run.load(plan['owner'], 'three_fix_external_cleanup_owner')
    observer = run.load(plan['observer'], 'three_fix_external_proc_observer')
    observer_plan = {'ps': plan['ps'], 'pins': {row['path']: row for row in plan['pins']}}
    owner.owned_rows = lambda children: observer.process_rows(children, observer_plan)
    owner.enable_subreaper()
    inner = [plan['timeout'], '--signal=TERM', '--kill-after=3', '37', plan['taskset'], '-c', '2',
             plan['python'], '-B', str(run.HERE/'run.py'), '--execute', '--plan-sha256', args.plan_sha256,
             '--other-growth-bytes', str(args.other_growth_bytes), '--reserve-basis', args.reserve_basis]
    argv = [plan['bash'], '--noprofile', '--norc', '-c', 'time -p '+shlex.join(inner)]
    env = {'PATH': '/usr/bin:/bin', 'LANG': 'C.UTF-8', 'LC_ALL': 'C.UTF-8', 'TZ': 'UTC',
           'PYTHONDONTWRITEBYTECODE': '1', 'PYTHONNOUSERSITE': '1'}
    child = None
    failure = None
    captures = {'stdout': bytearray(), 'stderr': bytearray()}
    identities = {}
    samples = [baseline]
    cleanup = None
    bash_started = None
    bash_completed = None
    def interrupted(signum, _frame):
        raise TimeoutError('observer-signal:'+str(signum))
    for signum in (signal.SIGALRM, signal.SIGTERM, signal.SIGINT):
        signal.signal(signum, interrupted)
    signal.setitimer(signal.ITIMER_REAL, max(.001, 35-(time.monotonic()-START)))
    try:
        bash_started = time.monotonic()
        child = subprocess.Popen(argv, cwd=run.HERE, env=env, stdout=subprocess.PIPE,
                                 stderr=subprocess.PIPE, start_new_session=True)
        selector = selectors.DefaultSelector()
        for name in captures:
            stream = getattr(child, name)
            os.set_blocking(stream.fileno(), False)
            selector.register(stream, selectors.EVENT_READ, name)
        next_sample = 0
        while child.poll() is None or selector.get_map():
            for key, _ in selector.select(timeout=.05):
                data = os.read(key.fileobj.fileno(), 8192)
                if not data:
                    selector.unregister(key.fileobj)
                    continue
                captures[key.data].extend(data)
                if len(captures[key.data]) > 32768:
                    raise ValueError('external-captured-byte-cap')
            if time.monotonic() >= next_sample:
                sample = resources(args.other_growth_bytes)
                samples.append(sample)
                guard(sample)
                for row in owner.owned_rows([child]):
                    identities[(row['pid'], row['start'])] = row
                next_sample = time.monotonic()+.5
        child.wait(timeout=.1)
        bash_completed = time.monotonic()
        selector.close()
    except BaseException as error:
        failure = type(error).__name__+': '+str(error)[:256]
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        if child is not None:
            cleanup = owner.cleanup([child], min(START+39, time.monotonic()+3))
            child.poll()
    terminal = None
    source_held = False
    try:
        if child is None or child.returncode != 0 or failure is not None:
            raise ValueError('actual-contained-Bash-exit-or-monitor-failure')
        terminal = json.loads(captures['stdout'].decode().strip())
        if terminal['status'] != 'passed' or terminal['actual_inner_exit'] != 0 or terminal['publisher_exit'] != 0:
            raise ValueError('actual-v4-terminal-not-passed')
        if terminal['final_owned'] or terminal['job_cleanup']['remaining'] or terminal['publication_cleanup']['remaining']:
            raise ValueError('actual-v4-scoped-cleanup')
        if cleanup['remaining']:
            raise ValueError('external-adopted-scope-remains')
        publication = terminal['publication']
        if run.digest(output/'owner/receipt.json') != publication['sha256'] or not publication['inner_receipt_verified'] or not publication['job_passed']:
            raise ValueError('actual-v4-publication-join')
        run.verify(plan)
        source_held = True
        final = resources(args.other_growth_bytes)
        samples.append(final)
        guard(final)
    except BaseException as error:
        if failure is None:
            failure = type(error).__name__+': '+str(error)[:256]
    post = []
    for row in identities.values():
        path = Path('/proc')/str(row['pid'])/'stat'
        try:
            fields = path.read_text().rsplit(') ', 1)[1].split()
            same = fields[19] == row['start']
        except (FileNotFoundError, ProcessLookupError):
            same = False
        post.append({'pid': row['pid'], 'start': row['start'], 'same_identity_present': same})
    if any(row['same_identity_present'] for row in post):
        failure = failure or 'known-owned-identity-still-present'
    passed = failure is None and source_held and time.monotonic()-START < 35
    report = {'schema': 'walkthu-three-fix29-external-Bash-observation/v1',
              'status': 'passed' if passed else 'failed', 'failure': failure,
              'plan_sha256': args.plan_sha256, 'argv': argv,
              'actual_contained_Bash_exit': child.returncode if child is not None else None,
              'Bash_reserved_time_p_stderr': captures['stderr'].decode(errors='replace'),
              'actual_v4_terminal': terminal, 'captured_stdout': captures['stdout'].decode(errors='replace'),
              'source_held': source_held, 'resource_samples': samples, 'outer_cleanup': cleanup,
              'known_live_owned_identities': list(identities.values()), 'known_identity_postcheck': post,
              'Bash_launch_through_reaped_exit_s': bash_completed-bash_started if bash_completed is not None else None,
              'observer_elapsed_before_publication_lower_bound_s': time.monotonic()-START,
              'clock_limits': 'Bash time covers contained command only. Observer clock starts before preflight and ends below after report write. Actual caller tool exit and whole wall remain independently required.',
              'actual_caller_tool_exit_required': True, 'physical_qualification': False}
    if not output.exists():
        output.mkdir(parents=True)
    run.write(output/'external-Bash-observation.json', report)
    try:
        guard(resources(args.other_growth_bytes))
        files = [path for path in output.rglob('*') if path.is_file() or path.is_symlink()]
        if any(path.is_symlink() or path.stat().st_size > M for path in files) or sum(path.stat().st_size for path in files) > 4*M:
            raise ValueError('whole4MiB-output-and1MiB-file-cap')
        if time.monotonic()-START >= 35:
            raise TimeoutError('external-postpublication-whole35s')
    except BaseException as error:
        passed = False
        print(json.dumps({'status': 'failed', 'terminal_error': type(error).__name__,
                          'receipt_is_provisional': True}), flush=True)
        return 1
    print(json.dumps({'status': report['status'], 'actual_contained_Bash_exit': report['actual_contained_Bash_exit'],
                      'report_sha256': run.digest(output/'external-Bash-observation.json'),
                      'observer_elapsed_after_publication_lower_bound_s': time.monotonic()-START,
                      'actual_caller_tool_exit_required': True}), flush=True)
    if not passed:
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
