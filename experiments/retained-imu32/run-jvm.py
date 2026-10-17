#!/usr/bin/env python3
"""MIT. Cached production-helper checks only; no Android, sensor or estimator run."""
import argparse, hashlib, json, os, pathlib, resource, signal, subprocess, time

def main():
    p = argparse.ArgumentParser()
    p.add_argument('--plan', type=pathlib.Path, required=True)
    p.add_argument('--sha256', required=True)
    p.add_argument('--output', type=pathlib.Path, required=True)
    a = p.parse_args()
    start = time.monotonic()
    a.output.mkdir(mode=0o700)
    r = {'status': 'pending', 'phases': [], 'resources': [], 'androidExecuted': False,
         'sensorExecuted': False, 'estimatorExecuted': False, 'planSha256': a.sha256}
    child = None
    groups = []
    sha = lambda path: hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest()
    def absent(pg):
        try: os.killpg(pg, 0); return False
        except ProcessLookupError: return True
    def save():
        r['elapsedSeconds'] = time.monotonic() - start
        (a.output / 'receipt.json').write_text(json.dumps(r, indent=2) + '\n')
    baseline = None
    def guard():
        nonlocal baseline
        cg = pathlib.Path('/sys/fs/cgroup')
        stats = dict((k, int(v)) for k, v in map(str.split, (cg / 'memory.stat').read_text().splitlines()))
        events = dict((k, int(v)) for k, v in map(str.split, (cg / 'memory.events').read_text().splitlines()))
        oom = {k: events[k] for k in ('oom', 'oom_kill', 'oom_group_kill')}
        baseline = oom if baseline is None else baseline
        total = sum(stats[k] for k in ('anon', 'shmem', 'kernel'))
        free = lambda path: os.statvfs(path).f_bavail * os.statvfs(path).f_frsize
        row = {'conservativeBytes': total, 'memoryCurrent': int((cg / 'memory.current').read_text()),
               'oom': oom, 'tmpFree': free('/tmp'), 'workspaceFree': free(a.output)}
        r['resources'].append(row)
        if total > 15 * 1024**3 or oom != baseline or row['tmpFree'] < 512 * 1024**2 or row['workspaceFree'] < 128 * 1024**2:
            raise RuntimeError('resource-guard')
        if time.monotonic() - start >= 115: raise TimeoutError('whole-guard')
        if sum(x.stat().st_size for x in a.output.rglob('*') if x.is_file()) > 16 * 1024**2:
            raise RuntimeError('output-cap')
        return total
    def verify():
        for item in plan['inputs']:
            path = pathlib.Path(item['path'])
            if str(path.resolve()) != item['realpath'] or path.stat().st_size != item['bytes'] or sha(path) != item['sha256']:
                raise RuntimeError('input-drift:' + path.name)
        guard()
    def interrupted(*_): raise InterruptedError('owned-step-interrupted')
    signal.signal(signal.SIGTERM, interrupted)
    signal.signal(signal.SIGINT, interrupted)
    try:
        if sha(a.plan) != a.sha256: raise ValueError('plan-hash')
        plan = json.loads(a.plan.read_text())
        os.sched_setaffinity(0, {1})
        current = guard()
        if current + plan['ownedReservationBytes'] + plan['otherFutureBytes'] >= 15 * 1024**3:
            raise RuntimeError('forecast-hold')
        verify(); r['inputsBefore'] = True
        for command in plan['commands']:
            guard()
            argv = [part.replace('{output}', str(a.output)) for part in command['argv']]
            phase = {'name': command['name'], 'argv': argv}; r['phases'].append(phase)
            with (a.output / (command['name'] + '.log')).open('xb') as log:
                def limits():
                    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
                    resource.setrlimit(resource.RLIMIT_FSIZE, (16 * 1024**2, 16 * 1024**2))
                child = subprocess.Popen(argv, stdout=log, stderr=subprocess.STDOUT, start_new_session=True,
                    preexec_fn=limits, env={'PATH': '/usr/bin:/bin', 'LANG': 'C.UTF-8'})
                groups.append(child.pid); phase['pgid'] = child.pid; save()
                while child.poll() is None:
                    if time.monotonic() - start >= 100: raise TimeoutError('work-cap')
                    guard(); time.sleep(.5)
                phase['exitCode'] = child.returncode; child = None
            phase['logSha256'] = sha(a.output / (command['name'] + '.log'))
            phase['stdout'] = (a.output / (command['name'] + '.log')).read_text()
            if phase['exitCode'] != 0: raise RuntimeError('command-failed:' + command['name'])
        verify(); r['inputsAfter'] = True; r['status'] = 'passed'
    except BaseException as error:
        r.update(status='failed', error=type(error).__name__ + ':' + str(error)[:300])
    finally:
        signal.signal(signal.SIGTERM, signal.SIG_IGN)
        for pg in groups:
            if not absent(pg):
                try: os.killpg(pg, signal.SIGKILL)
                except ProcessLookupError: pass
        if child: child.wait(timeout=5)
        r['ownedGroups'] = [{'pgid': pg, 'absent': absent(pg)} for pg in groups]
        if any(not x['absent'] for x in r['ownedGroups']): r['status'] = 'failed'
        try: guard()
        except BaseException as error: r.update(status='failed', finalError=type(error).__name__)
        save()
    print(json.dumps({'status': r['status'], 'elapsedSeconds': r['elapsedSeconds'], 'ownedGroups': r['ownedGroups']}))
    return 0 if r['status'] == 'passed' else 1

if __name__ == '__main__': raise SystemExit(main())
