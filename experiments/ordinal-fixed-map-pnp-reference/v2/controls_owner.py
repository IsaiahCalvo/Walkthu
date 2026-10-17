"""MIT. Finite child-free authored-control owner. No cached data/reference access."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import resource
import signal
import sys
import threading
import time

HERE = Path(__file__).resolve().parent
START = time.monotonic()
M = 1024**2


def main():
    q = argparse.ArgumentParser(description=__doc__)
    q.add_argument('--execute', action='store_true'); q.add_argument('--plan-sha256', required=True)
    q.add_argument('--minor-reservation-mib', type=int, required=True)
    q.add_argument('--output', type=Path, required=True); a = q.parse_args()
    if not a.execute or not 0 <= a.minor_reservation_mib <= 16384:
        raise ValueError('root-exact-lease-and-joint-reserve-required')
    resource.setrlimit(resource.RLIMIT_AS, (128*M, 128*M))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0)); resource.setrlimit(resource.RLIMIT_FSIZE, (M, M))
    os.sched_setaffinity(0, {2})
    def expired(*_): raise TimeoutError('whole35s-authored-control-owner')
    signal.signal(signal.SIGALRM, expired); signal.setitimer(signal.ITIMER_REAL, max(.01, 34-(time.monotonic()-START)))
    plan_bytes = (HERE/'plan.json').read_bytes(); plan = json.loads(plan_bytes)
    if hashlib.sha256(plan_bytes).hexdigest() != a.plan_sha256 or plan['released'] is not False:
        raise ValueError('exact-unreleased-source-plan-root-lease-required')
    def pins():
        if hashlib.sha256((HERE/'plan.json').read_bytes()).hexdigest() != a.plan_sha256:
            raise ValueError('plan-drift')
        rows=plan['sources']+plan['ordinalSources']+plan['ownerSources']+[plan['base42Manifest'],plan['bootstrapSceneSourcePlan'],plan['ownershipObserverPlan'],plan['cachedRuntimeMetadata'],plan['futurePnPRunnerPlan'],plan['historicalPnP27Plan']]+plan['failed27Evidence']+[plan['prerequisiteManifest']]+plan['prerequisiteMetadata']
        manifest=json.loads(Path(plan['base42Manifest']['path']).read_bytes())
        rows+=list(manifest['files'].values())
        for row in rows:
            p=Path(row['path'])
            if p.is_symlink() or str(p.resolve())!=str(p) or p.stat().st_size!=row['bytes'] or hashlib.sha256(p.read_bytes()).hexdigest()!=row['sha256']:
                raise ValueError('exact-source-or-actual-prerequisite-metadata-drift')
    def sample():
        s = dict(line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
        e = dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
        return {'elapsed_s': time.monotonic()-START,
            'conservative_bytes': sum(int(s[k]) for k in ('anon','shmem','kernel')),
            'oom': {k: int(e[k]) for k in ('oom','oom_kill','oom_group_kill')},
            'tmp_free': os.statvfs('/tmp').f_bavail*os.statvfs('/tmp').f_frsize,
            'workspace_free': os.statvfs('/workspace').f_bavail*os.statvfs('/workspace').f_frsize}
    def guard(value):
        if (value['conservative_bytes'] >= 15*1024**3 or any(value['oom'].values()) or
                value['tmp_free'] < 512*M or value['workspace_free'] < 128*M or
                value['elapsed_s'] >= 35):
            raise RuntimeError('authored-controls-resource-or-time-guard')
    baseline = sample(); guard(baseline)
    forecast = baseline['conservative_bytes']+128*M+a.minor_reservation_mib*M
    if forecast >= 15*1024**3 or baseline['workspace_free'] < 132*M:
        raise RuntimeError('joint-future-growth-or-output-reservation')
    if (a.output.parent != Path(plan['outputParent']) or not a.output.name.startswith('controls-') or
            a.output.exists() or any(p.is_symlink() for p in a.output.parents)):
        raise ValueError('fresh-exact-workspace-output')
    a.output.parent.mkdir(mode=0o700, exist_ok=True); a.output.mkdir(mode=0o700)
    temporary = a.output/'tmp'; temporary.mkdir(mode=0o700)
    os.environ['TMPDIR'] = str(temporary); os.environ['PYTHONDONTWRITEBYTECODE'] = '1'
    pins(); samples = [baseline]; stop = threading.Event(); faults = []
    def monitor():
        while not stop.wait(.5):
            try:
                value = sample(); samples.append(value); guard(value)
                if sum(p.stat().st_size for p in a.output.rglob('*') if p.is_file()) > 4*M:
                    raise ValueError('sampled-owned-control-output-cap')
            except BaseException as error:
                faults.append(type(error).__name__+': '+str(error)); os.kill(os.getpid(), signal.SIGUSR1); return
    def monitor_failed(*_): raise RuntimeError('sampled-resource-monitor-failed')
    signal.signal(signal.SIGUSR1, monitor_failed)
    thread = threading.Thread(target=monitor, daemon=True); thread.start()
    receipt = {'status': 'pending', 'plan_sha256': a.plan_sha256, 'source_held': False,
        'control_count': 8, 'cached_data_or_reference_bodies_read': False,
        'actual_numerical_public_replay': False, 'solver_CV_NumPy_imported': False, 'childfree_control_body': True,
        'minor_reservation_bytes': a.minor_reservation_mib*M, 'forecast_bytes': forecast}
    try:
        import unittest
        sys.path.insert(0, str(HERE))
        os.environ['COMPARISON_TEST_FIXTURE_ROOT']=str(temporary)
        suite = unittest.defaultTestLoader.discover(str(HERE), pattern='test_*.py')
        if suite.countTestCases() != 8: raise ValueError('exact8-map-reference-metadata-controls')
        with (a.output/'controls.log').open('x') as log:
            result = unittest.TextTestRunner(stream=log, verbosity=2).run(suite)
            log.flush(); os.fsync(log.fileno())
        receipt.update(tests_run=result.testsRun, failures=len(result.failures), errors=len(result.errors),
                       skipped=len(result.skipped), status='passed' if result.wasSuccessful() and result.testsRun == 8 and not result.skipped else 'failed')
        if time.monotonic()-START >= 30: raise TimeoutError('authored-control-work30s')
    except BaseException as error:
        receipt.update(status='failed', error=type(error).__name__+': '+str(error)[:512])
    finally:
        stop.set(); thread.join(timeout=.75)
        if thread.is_alive() or faults: receipt.update(status='failed', monitor_faults=faults)
    try:
        pins(); receipt['source_held'] = True
        final = sample(); samples.append(final); guard(final)
        # Authored test source launches no child. Read actual scoped PPID state;
        # unreadable task identity refuses rather than claiming an empty scope.
        children = []
        for p in Path('/proc').glob('[0-9]*'):
            try: fields = (p/'stat').read_text().rsplit(') ', 1)[1].split()
            except FileNotFoundError: continue
            if int(fields[1]) == os.getpid(): children.append({'pid': int(p.name), 'start_ticks': int(fields[19])})
        receipt['final_owned_children'] = children
        if children or any(temporary.iterdir()): raise ValueError('unexpected-control-child-or-temp-output')
    except BaseException as error:
        receipt.update(status='failed', post_error=type(error).__name__+': '+str(error)[:512])
    receipt.update(samples=samples, monitor_best_effort=True, elapsed_before_receipt_s=time.monotonic()-START)
    def publish():
        body = (json.dumps(receipt, indent=2)+'\n').encode()
        with (a.output/'receipt.tmp').open('wb') as stream:
            stream.write(body); stream.flush(); os.fsync(stream.fileno())
        os.replace(a.output/'receipt.tmp', a.output/'receipt.json')
        return hashlib.sha256(body).hexdigest()
    digest = publish()
    try:
        pins(); guard(sample())
        if sum(p.stat().st_size for p in a.output.rglob('*') if p.is_file()) > 4*M:
            raise ValueError('owned-control-output-cap')
        print(json.dumps({'status': receipt['status'], 'receipt_sha256': digest,
            'elapsed_s': time.monotonic()-START, 'actual_exit0_required': True}), flush=True)
        guard(sample())
    except BaseException as error:
        receipt.update(status='failed', terminal_error=type(error).__name__+': '+str(error)[:512]); publish()
    return 0 if receipt['status'] == 'passed' and time.monotonic()-START < 35 else 1


if __name__ == '__main__':
    raise SystemExit(main())
