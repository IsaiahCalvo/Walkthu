"""MIT. One-shot comparison under the unchanged reviewed v4 owned supervisor."""
import time
START = time.monotonic()
import argparse
import hashlib
import json
import os
from pathlib import Path
import resource
import subprocess
import sys
import types
from common import digest, pinned, pnp_prerequisite, write

HERE = Path(__file__).resolve().parent
M = 1024**2


def verify(plan, include_runtime=False):
    if digest(HERE/'plan.json') != plan['_expectedPlanSHA']:
        raise ValueError('comparison-plan-drift')
    for row in plan['sources']+plan['ordinalSources']+plan['ownerSources']+[plan['ownershipObserverPlan'],plan['cachedRuntimeMetadata'],plan['prerequisiteManifest'],plan['bootstrapSceneSourcePlan'],plan['base42Manifest'],plan['futurePnPRunnerPlan'],plan['historicalPnP27Plan']]+plan['failed27Evidence']+plan['prerequisiteMetadata']:
        pinned(row)
    if include_runtime:
        for row in plan['toolPins']:
            p = Path(row['path'])
            if (str(p.resolve()) != row['realpath'] or p.stat().st_size != row['bytes'] or
                    digest(p) != row['sha256']):
                raise ValueError('actual-tool-byte-or-alias-drift')
        for path, pin in plan['cachedRuntime']['selected_runtime_files'].items():
            p = Path(path)
            if not p.is_file() or p.stat().st_size != pin['bytes'] or digest(p) != pin['sha256']:
                raise ValueError('cached-runtime-file-drift-no-install-fallback')


def execute(plan, output, admission):
    start = time.monotonic(); output = Path(output)
    result = {'schema': 'walkthu-fixed-map-pnp-comparison-worker/v1', 'status': 'pending',
        'child_exit': 1, 'source_unchanged': False, 'stages': [], 'camera_or_public_data_read': False}
    try:
        result['prerequisite'] = pnp_prerequisite(admission,plan)
        verify(plan, include_runtime=True)
        tmp = output/'tmp'; cache = output/'node-cache'; tmp.mkdir(); cache.mkdir()
        env = {'PATH': '/usr/bin:/bin', 'LANG': 'C.UTF-8', 'LC_ALL': 'C.UTF-8', 'TZ': 'UTC',
            'TMPDIR': str(tmp), 'NODE_COMPILE_CACHE': str(cache), 'PYTHONDONTWRITEBYTECODE': '1',
            'PYTHONNOUSERSITE': '1', 'OMP_NUM_THREADS': '1', 'OPENBLAS_NUM_THREADS': '1',
            'MKL_NUM_THREADS': '1', 'BLIS_NUM_THREADS': '1', 'NODE_DISABLE_COLORS': '1'}
        expected = plan['_expectedPlanSHA']
        stages = [('seal-inputs', [plan['node'], '--max-old-space-size=128', str(HERE/'seal_inputs.mjs'), str(HERE/'plan.json'), expected, str(output)], 10, None),
            ('portable', [plan['node'], '--max-old-space-size=128', str(HERE/'portable.mjs'), str(HERE/'plan.json'), expected, str(output)], 35, None),
            ('opencv', [plan['opencvPython'], '-B', str(HERE/'reference.py'), str(output)], 40, 2*1024**3),
            ('score', [plan['opencvPython'], '-B', str(HERE/'score.py'), str(output)], 15, 2*1024**3)]
        fixed_seals = {}
        for name, argv, cap, address_space in stages:
            if time.monotonic()-start >= 105: raise TimeoutError('whole105s-work')
            verify(plan)
            for path, sha in fixed_seals.items():
                if digest(path) != sha: raise ValueError('sealed-input-or-method-output-changed')
            def limits():
                hard = resource.getrlimit(resource.RLIMIT_AS)[1]
                if address_space is not None: resource.setrlimit(resource.RLIMIT_AS, (address_space, address_space))
                elif hard != resource.RLIM_INFINITY: raise ValueError('Node-VM-needs-unlimited-AS-not-128MiBRSS')
                resource.setrlimit(resource.RLIMIT_CORE, (0, 0)); resource.setrlimit(resource.RLIMIT_FSIZE, (2*M, 2*M))
            at = time.monotonic(); child = None
            row = {'name': name, 'actual_exit': None, 'cap_s': cap, 'status': 'started'}
            result['stages'].append(row)
            try:
                with (output/(name+'.log')).open('xb') as log:
                    child = subprocess.Popen(argv, cwd=HERE, env=env, stdout=log, stderr=subprocess.STDOUT, preexec_fn=limits)
                    code = child.wait(timeout=min(cap, max(.001, 105-(time.monotonic()-start))))
            finally:
                if child is not None and child.poll() is None: child.kill(); child.wait(timeout=.5)
                row.update(actual_exit=None if child is None else child.poll(), wall_s=time.monotonic()-at)
                row['status'] = 'passed' if row['actual_exit'] == 0 and row['wall_s'] <= cap else 'failed-or-incomplete'
            if code != 0 or time.monotonic()-at > cap: raise ValueError('actual-comparison-stage-failed:'+name)
            names = {'seal-inputs': ['inputs.json','input-seal.json'], 'portable': ['portable-results.json','portable-seal.json'],
                     'opencv': ['opencv-results.json','opencv-seal.json'], 'score': ['comparison.json']}[name]
            for file in names: fixed_seals[str(output/file)] = digest(output/file)
        for path, sha in fixed_seals.items():
            if digest(path) != sha: raise ValueError('final-input-method-output-drift')
        verify(plan, include_runtime=True); pnp_prerequisite(admission,plan)
        result.update(status='passed', child_exit=0, source_unchanged=True,
            input_and_method_seals=fixed_seals, actual_comparison_completed=True)
    except BaseException as error:
        result.update(status='failed', error_type=type(error).__name__, error=str(error)[:256])
    result['observed_worker_wall_s'] = time.monotonic()-start
    if result['observed_worker_wall_s'] >= 105: result.update(status='failed', child_exit=1)
    pin = write(output/'worker.json', result)
    print(json.dumps({'receipt': pin['path'], 'sha256': pin['sha256']}), flush=True)
    return result['child_exit']


def main():
    p = argparse.ArgumentParser(); p.add_argument('--execute', action='store_true'); p.add_argument('--plan-sha256', required=True)
    p.add_argument('--controls-admission', type=Path, required=True); p.add_argument('--controls-admission-sha256', required=True)
    p.add_argument('--other-growth-bytes', type=int, required=True); p.add_argument('--reserve-basis', required=True)
    p.add_argument('--output', type=Path, required=True); p.add_argument('--worker', action='store_true'); a = p.parse_args()
    raw = (HERE/'plan.json').read_bytes()
    if not a.execute or a.other_growth_bytes < 0 or not 1 <= len(a.reserve_basis) <= 256 or hashlib.sha256(raw).hexdigest() != a.plan_sha256:
        raise ValueError('explicit-root-resource-lease-and-exact-source-plan')
    plan = json.loads(raw)
    if plan['released'] is not False: raise ValueError('external-root-lease-required')
    if plan['prerequisiteManifest'] is None or any(v is None for v in plan['futureProofs'].values()): raise ValueError('actual-bootstrap-scene-and-PnP34-proof-still-unavailable')
    plan['_expectedPlanSHA'] = a.plan_sha256
    admission = {'path': str(a.controls_admission),
        'bytes': a.controls_admission.stat().st_size, 'sha256': a.controls_admission_sha256}
    if os.sched_getaffinity(0) != {1}: raise ValueError('exact-CPU1')
    if admission['sha256'] != plan['prerequisiteManifest']['sha256']: raise ValueError('exact-source-bound-actual-prerequisite-manifest')
    pnp_prerequisite(admission,plan); verify(plan)
    if a.worker: return execute(plan, a.output, admission)
    if a.output.parent != Path(plan['outputParent']) or not a.output.name.startswith('actual-') or a.output.exists() or any(p.is_symlink() for p in a.output.parents):
        raise ValueError('fresh-one-shot-workspace-output')
    modules = []
    for row in plan['ownerSources']:
        module = types.ModuleType(row['role']); module.__file__ = row['path']
        exec(compile(pinned(row), row['path'], 'exec'), module.__dict__); modules.append(module)
    owner, observer = modules
    observer_plan = json.loads(pinned(plan['ownershipObserverPlan']))
    owner.PYTHON = plan['python']; owner.owned_rows = lambda children: observer.process_rows(children, observer_plan)
    hard = resource.getrlimit(resource.RLIMIT_AS)[1]
    if hard != resource.RLIM_INFINITY: raise ValueError('unlimited-inherited-AS-required-for-Node-VM')
    resource.setrlimit(resource.RLIMIT_AS, (128*M, hard))
    def limits():
        os.sched_setaffinity(0, {1}); resource.setrlimit(resource.RLIMIT_AS, (hard, hard))
        resource.setrlimit(resource.RLIMIT_FSIZE, (2*M, 2*M)); resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    def publication_limits(): limits(); resource.setrlimit(resource.RLIMIT_AS, (128*M, 128*M))
    owner.child_limits = limits; owner.publisher_limits = publication_limits
    if owner.BOOTSTRAP.count('root.mkdir(exist_ok=True)') != 1: raise ValueError('exact-owner-bootstrap-port')
    owner.BOOTSTRAP = owner.BOOTSTRAP.replace('root.mkdir(exist_ok=True)', 'root.mkdir(parents=True,exist_ok=True)')
    for key in list(os.environ):
        if key.startswith(('NODE_', 'PYTHON', 'LD_')) or key == 'TMPDIR': os.environ.pop(key, None)
    def probe(_):
        stats = dict(line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
        events = dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
        def free(path): s = os.statvfs(path); return s.f_bavail*s.f_frsize
        ancestor = a.output.parent
        while not ancestor.exists(): ancestor = ancestor.parent
        if not a.output.exists() and free(ancestor) < 384*M: raise ValueError('reviewed-owner-plus16MiB-output-admission')
        if a.output.exists():
            files = [p for p in a.output.rglob('*') if p.is_file() or p.is_symlink()]
            if any(p.is_symlink() or p.stat().st_size > 2*M for p in files) or sum(p.stat().st_size for p in files) > 16*M:
                raise ValueError('bounded-owned-workspace-output')
        used = sum(int(stats[k]) for k in ('anon','shmem','kernel'))
        return {'forecast': used+1280*M+a.other_growth_bytes, 'anon_shmem_kernel': used,
            'own_growth_forecast_bytes': 1280*M, 'other_growth_bytes': a.other_growth_bytes,
            'reserve_basis': a.reserve_basis, 'oom': int(events['oom']), 'oom_kill': int(events['oom_kill']),
            'tmp_free': free('/tmp'), 'source_free': free(HERE), 'output_free': free(a.output) if a.output.exists() else None}
    argv = [plan['python'], '-B', str(HERE/'run.py'), '--execute', '--plan-sha256', a.plan_sha256,
        '--controls-admission', str(a.controls_admission), '--controls-admission-sha256', a.controls_admission_sha256,
        '--other-growth-bytes', str(a.other_growth_bytes), '--reserve-basis', a.reserve_basis, '--output', str(a.output), '--worker']
    terminal = owner.supervise(argv, a.output/'owner', a.plan_sha256, started=START,
        budgets=(105,7,5,3), probe=probe)
    os.set_blocking(sys.stdout.fileno(), False)
    data = (json.dumps(terminal, sort_keys=True)+'\n').encode()
    if len(data) > 8192 or os.write(sys.stdout.fileno(), data) != len(data): return 1
    return 0 if terminal['status'] == 'passed' and time.monotonic()-START < 120 else 1


if __name__ == '__main__': raise SystemExit(main())
