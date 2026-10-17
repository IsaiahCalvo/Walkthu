# SPDX-License-Identifier: MIT
"""One-shot authored controls under the unchanged independently pinned v4 owner."""
import time
START = time.monotonic()
import argparse, hashlib, json, os, resource, subprocess, sys, types
from pathlib import Path
H = Path(__file__).resolve().parent
M = 1024**2

def digest(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as f:
        for b in iter(lambda: f.read(M), b''): h.update(b)
    return h.hexdigest()

def pinned(path, pin):
    p = Path(path)
    if str(p.resolve()) != pin['realpath'] or p.stat().st_size != pin['bytes'] or digest(p) != pin['sha256']:
        raise ValueError('source-or-tool-identity-drift:' + str(p))

def verify(plan):
    if digest(plan['_plan_path']) != plan['_plan_sha256']: raise ValueError('owned-plan-body-drift')
    for path, pin in plan['pins'].items(): pinned(path, pin)

def process_rows(children, plan):
    """/proc enumeration must prove itself; bounded actual ps is a fallback, not an empty ledger."""
    rows = []
    for p in Path('/proc').iterdir():
        if not p.name.isdigit(): continue
        try:
            b = (p/'stat').read_text(); f = b[b.rfind(')')+2:].split()
            rows.append({'pid': int(p.name), 'state': f[0], 'ppid': int(f[1]), 'group': int(f[2]), 'start': f[19]})
        except (FileNotFoundError, ProcessLookupError): pass
    expected = {os.getpid()} | {c.pid for c in children if c.poll() is None}
    if not expected.issubset({r['pid'] for r in rows}):
        # /proc/<pid>/task/<pid>/children is never treated as authority here.
        ps = plan['ps']; pinned(ps, plan['pins'][ps])
        child = subprocess.Popen([ps, '-e', '-o', 'pid=,ppid=,pgid=,stat='], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        try:
            stdout, stderr = child.communicate(timeout=.5)
        except BaseException:
            child.kill(); child.wait(timeout=.5); raise
        if child.returncode != 0 or stderr or len(stdout) > M: raise ValueError('native-ps-observation-failed')
        observed = []
        for line in stdout.decode('ascii').splitlines():
            fields = line.split()
            if len(fields) != 4: raise ValueError('native-ps-exact-row')
            pid, ppid, group = map(int, fields[:3])
            if pid == child.pid: continue  # Actual observer exited/reaped above, never an inferred absence.
            try:
                b = Path(f'/proc/{pid}/stat').read_text(); f = b[b.rfind(')')+2:].split()
            except (FileNotFoundError, ProcessLookupError): continue
            if (ppid, group) != (int(f[1]), int(f[2])): raise ValueError('native-ps-proc-race-or-identity-conflict')
            observed.append({'pid': pid, 'state': f[0], 'ppid': ppid, 'group': group, 'start': f[19]})
        rows = observed
        expected = {os.getpid()} | {c.pid for c in children if c.poll() is None}
        if not expected.issubset({r['pid'] for r in rows}): raise ValueError('ownership-observation-incomplete')
    groups = {c.pid for c in children}
    owned = {r['pid'] for r in rows if r['ppid'] == os.getpid() or r['group'] in groups}
    while True:
        more = owned | {r['pid'] for r in rows if r['ppid'] in owned}
        if more == owned: break
        owned = more
    return [r for r in rows if r['pid'] in owned]

def worker(plan):
    from worker import execute
    return execute(plan)

def main():
    q = argparse.ArgumentParser()
    q.add_argument('--execute', action='store_true'); q.add_argument('--plan', required=True); q.add_argument('--sha256', required=True)
    q.add_argument('--other-growth-bytes', type=int, required=True); q.add_argument('--reserve-basis', required=True)
    q.add_argument('--worker', action='store_true'); a = q.parse_args()
    if not a.execute or a.other_growth_bytes < 0 or not 1 <= len(a.reserve_basis) <= 256: raise ValueError('explicit-release-and-joint-growth-required')
    body = Path(a.plan).read_bytes()
    if len(body) > M or hashlib.sha256(body).hexdigest() != a.sha256: raise ValueError('externally-pinned-plan-required')
    p = json.loads(body); p['_plan_path'] = str(Path(a.plan).absolute()); p['_plan_sha256'] = a.sha256
    pinned(__file__, p['pins'][str(Path(__file__).resolve())])
    if os.sched_getaffinity(0) != {3}: raise ValueError('exact-CPU3-affinity-required')
    if a.worker: return worker(p)
    owner_path = p['owner']; pinned(owner_path, p['pins'][owner_path])
    raw = Path(owner_path).read_bytes()
    owner = types.ModuleType('ordinal_streaming_map_v4_owner'); owner.__file__ = owner_path
    exec(compile(raw, owner_path, 'exec'), owner.__dict__)
    owner.PYTHON = p['python']; owner.owned_rows = lambda children: process_rows(children, p)
    hard = resource.getrlimit(resource.RLIMIT_AS)[1]
    if hard != resource.RLIM_INFINITY: raise ValueError('Node-VM-needs-unlimited-inherited-AS;own512-is-forecast-not-quota')
    resource.setrlimit(resource.RLIMIT_AS, (128*M, hard))
    def limits():
        os.sched_setaffinity(0, {3}); resource.setrlimit(resource.RLIMIT_AS, (hard, hard))
        resource.setrlimit(resource.RLIMIT_FSIZE, (8*M, 8*M)); resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    def pub_limits():
        limits(); resource.setrlimit(resource.RLIMIT_AS, (128*M, 128*M))
    owner.child_limits = limits; owner.publisher_limits = pub_limits
    anchor = 'root.mkdir(exist_ok=True)'
    if owner.BOOTSTRAP.count(anchor) != 1: raise ValueError('exact-v4-bootstrap-anchor')
    owner.BOOTSTRAP = owner.BOOTSTRAP.replace(anchor, 'root.mkdir(parents=True,exist_ok=True)')
    for k in list(os.environ):
        if k.startswith(('NODE_', 'PYTHON', 'LD_')) or k == 'TMPDIR': os.environ.pop(k, None)
    out = Path(p['output'])
    if out.exists() or any(v.is_symlink() for v in out.parents): raise ValueError('fresh-one-shot-workspace-output-required')
    def probe(_):
        stat = dict(line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
        events = dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
        if any(int(events[k])!=0 for k in ('oom','oom_kill','oom_group_kill')): raise ValueError('all-three-shared-OOM-counters-must-stay-zero')
        def free(path): s = os.statvfs(path); return s.f_bavail*s.f_frsize
        ancestor = out.parent
        while not ancestor.exists(): ancestor = ancestor.parent
        if not out.exists() and free(ancestor) < 384*M: raise ValueError('owner352-plus-output16-plus-margin16-admission')
        if out.exists():
            files = [f for f in out.rglob('*') if f.is_file() or f.is_symlink()]
            if any(f.is_symlink() or f.stat().st_size >= 8*M for f in files) or sum(f.stat().st_size for f in files) >= 16*M: raise ValueError('whole-output-cap')
        used = sum(int(stat[k]) for k in ['anon', 'shmem', 'kernel'])
        return {'forecast': used+512*M+a.other_growth_bytes, 'anon_shmem_kernel': used, 'own_growth_forecast_bytes': 512*M,
                'own_RSS_coverage': 'UNKNOWN;forecast-not-quota', 'other_growth_bytes': a.other_growth_bytes, 'reserve_basis': a.reserve_basis,
                'oom': int(events['oom']), 'oom_kill': int(events['oom_kill']), 'oom_group_kill':int(events['oom_group_kill']), 'tmp_free': free('/tmp'), 'source_free': free(H),
                'output_free': free(out) if out.exists() else None}
    argv = [p['python'], '-B', str(H/'run.py'), '--execute', '--plan', str(Path(a.plan).absolute()), '--sha256', a.sha256,
            '--other-growth-bytes', str(a.other_growth_bytes), '--reserve-basis', a.reserve_basis, '--worker']
    result = owner.supervise(argv, out/'owner', a.sha256, started=START, budgets=(100, 8, 8, 4), probe=probe)
    os.set_blocking(sys.stdout.fileno(), False)
    try:
        body = (json.dumps(result, sort_keys=True)+'\n').encode()
        if len(body) > 8192 or os.write(sys.stdout.fileno(), body) != len(body): return 1
    except (BlockingIOError, BrokenPipeError): return 1
    return 0 if result['status'] == 'passed' and time.monotonic()-START < 120 else 1

if __name__ == '__main__': raise SystemExit(main())
