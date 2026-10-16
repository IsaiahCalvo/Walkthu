"""MIT. Bounded, post-seal replay through the real application registration engine."""
import ctypes
import hashlib
import importlib.util
import json
import math
import os
from pathlib import Path
import signal
import subprocess
import time
import uuid

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
START = time.monotonic()
NODE = '/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'
folder = Path('/tmp/walkthu-two-fix-engine-replay') / str(uuid.uuid4())
folder.mkdir(parents=True, exist_ok=False)
receipt = {'schema': 'two-fix-engine-replay-v1', 'status': 'pending', 'execution_cap_s': 110,
           'whole_cap_s': 120, 'affinity': sorted(os.sched_getaffinity(0)), 'folder': str(folder),
           'actual_rows_read': False, 'reference_read': False, 'estimator_executed': False,
           'owned_groups': [], 'cleanup_complete': False}
groups = []
def write():
    (folder/'receipt.json').write_text(json.dumps(receipt, indent=2, allow_nan=False)+'\n')
def timeout(_sig, _frame):
    raise TimeoutError('whole execution110s')
def pin(path):
    p = Path(path)
    if p.is_symlink() or not p.is_file() or p.stat().st_size > 32*1024**2:
        raise ValueError('bounded regular input')
    b = p.read_bytes()
    return {'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest()}
def guards(entries):
    for p, expected in entries.items():
        if pin(p) != expected:
            raise ValueError('source/input bytes changed: '+str(p))
def command(args, label):
    remaining = 110-(time.monotonic()-START)
    if remaining <= 0: raise TimeoutError('execution exhausted')
    with (folder/(label+'.log')).open('xb') as log:
        child = subprocess.Popen(args, cwd=ROOT, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
        groups.append(child.pid)
        try:
            child.wait(timeout=min(60, remaining))
            if child.returncode: raise ValueError('command failed: '+label)
        finally:
            try: os.killpg(child.pid, signal.SIGKILL)
            except ProcessLookupError: pass
            child.wait(timeout=2)
def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m
signal.signal(signal.SIGALRM, timeout)
signal.alarm(110)
try:
    if ctypes.CDLL(None).prctl(36, 1, 0, 0, 0) != 0: raise ValueError('subreaper required')
    plan_bytes = (HERE/'freeze.json').read_bytes()
    plan = json.loads(plan_bytes)
    sources = {str(ROOT/p): value for p,value in plan['sources'].items()}
    guards(sources); guards(plan['inputs'])
    receipt['freeze_sha256'] = hashlib.sha256(plan_bytes).hexdigest()
    receipt['source_commit'] = subprocess.check_output(['git','rev-parse','HEAD'], cwd=ROOT, text=True, timeout=5).strip()
    receipt['inputs'] = plan['inputs']; receipt['sources'] = plan['sources']; write()
    command([str(ROOT/'node_modules/.bin/esbuild'), 'packages/shared/src/indoor/engine.ts', '--bundle', '--platform=node', '--format=cjs', '--outfile='+str(folder/'engine.cjs')], 'bundle')
    command([NODE, str(HERE/'replay.cjs'), str(folder/'engine.cjs'), '--controls'], 'controls')
    control = json.loads((folder/'controls.log').read_text()); assert control['passed'] and len(control['checks']) == 6
    receipt['controls'] = control; write()
    old = load('two_fix_existing_sealed_parser', ROOT/'experiments/rolling-translation-score/longer/score.py')
    run = Path(plan['producer_folder'])
    sealed = json.loads((run/'receipt.json').read_text())
    assert sealed['passed'] and sealed['all_frame_denominators'] == 1410 and sealed['groundTruthRead'] is False
    assert sealed['remaining_owned'] == [] and sealed['source_unchanged'] and sealed['final_source_unchanged']
    rows = {}; parsed = {}
    receipt['actual_rows_read'] = True; write()
    for method in ['basalt', 'jsfeat']:
        rows[method] = old.load_rows(run/(method+'-nominal/raw.jsonl'))
        parsed[method] = old.parse_rows(rows[method])
    assert parsed['basalt'][1] == parsed['jsfeat'][1]
    receipt['reference_read'] = True; write()
    truth = old.math.load_truth(plan['reference'])
    times = [r['t_ns'] for r in truth]
    reference = [old.math.reference_at(truth, times, t) for t in parsed['basalt'][1]]
    fixes = {}
    for i in [33, 200]:
        assert reference[i] is not None
        x, y, _z = reference[i][0]['position']
        fixes[i] = {'xPct': .5+x/100, 'yPct': .5-y/100}
        assert all(0 <= v <= 1 for v in fixes[i].values())
    origin = parsed['basalt'][1][0]
    methods = {}
    for method in rows:
        methods[method] = []
        for i, row in enumerate(rows[method]):
            c = row['provider']['candidate']
            methods[method].append({'index': i, 'at': (int(row['input']['source_ns'])-origin)/1e6,
                'candidate': None if c is None else {k:c[k] for k in ['xM','yM','upM','frameEpoch','worldEpoch','profileId']}})
    # This is the complete input boundary: no reference orientation or future positions.
    payload = {'queries': 601, 'fixes': fixes, 'methods': methods}
    (folder/'engine-input-private.json').write_text(json.dumps(payload, allow_nan=False))
    command([NODE, str(HERE/'replay.cjs'), str(folder/'engine.cjs'), str(folder/'engine-input-private.json'), str(folder/'engine-output-private.json')], 'actual-engine')
    outputs = json.loads((folder/'engine-output-private.json').read_text())
    aggregate = {'schema': 'two-fix-engine-aggregate-v1', 'development_only': True, 'reference_orientation_used': False,
                 'oracle_fix_indices': [33, 200], 'second_fix_x_offset_m': [0,.25,1], 'cases': {}}
    for key, records in outputs.items():
        assert len(records) == 601
        method = key.split(':')[0]
        states = {}; reasons = {}; errors = []; estimated = []; unavailable = 0; scales = []
        for i,r in enumerate(records):
            assert r['index'] == i and r['uncertainty'] == 'unknown'
            states[r['state']] = states.get(r['state'],0)+1
            reasons[r['reason']] = reasons.get(r['reason'],0)+1
            if r['page'] is None: continue
            assert i >= 200, 'future fix cannot enable an earlier output'
            assert rows[method][i]['provider']['candidate'] is not None, 'lost source cannot revive'
            estimated.append(i); scales.append(r['page']['scale'])
            if i in [33,200]: continue
            if reference[i] is None: unavailable += 1; continue
            x,y,_z = reference[i][0]['position']
            errors.append(math.hypot((r['page']['xPct']-.5)*100-x, (.5-r['page']['yPct'])*100-y))
        aggregate['cases'][key] = {'queries':601, 'state_counts':states, 'reason_counts':reasons,
            'estimated_queries':len(estimated), 'first_estimated':min(estimated) if estimated else None,
            'last_estimated':max(estimated) if estimated else None,
            'before_second_fix_estimated':sum(i<200 for i in estimated),
            'after_second_fix_unknown':sum(records[i]['page'] is None for i in range(201,601)),
            'reference_unavailable':unavailable, 'post_second_fix_error_m':old.math.statistics(errors),
            'registered_px_per_provider_m':scales[0] if scales else None}
    (folder/'aggregate.json').write_text(json.dumps(aggregate, indent=2, allow_nan=False)+'\n')
    guards(sources); guards(plan['inputs']); assert (HERE/'freeze.json').read_bytes() == plan_bytes
    receipt['source_and_inputs_unchanged'] = True
    receipt['status'] = 'completed-actual-engine-development-replay'
except BaseException as e:
    receipt['status'] = 'failed'; receipt['failure'] = {'type':type(e).__name__, 'reason':str(e)[:400]}
finally:
    signal.alarm(0)
    for group in groups:
        try: os.killpg(group, signal.SIGKILL)
        except ProcessLookupError: pass
    deadline = time.monotonic()+2
    while time.monotonic()<deadline:
        try:
            pid,_status=os.waitpid(-1,os.WNOHANG)
            if pid==0: time.sleep(.02)
        except ChildProcessError: break
    remaining=[]
    for proc in Path('/proc').iterdir():
        if not proc.name.isdigit(): continue
        try:
            fields=(proc/'stat').read_text().rsplit(') ',1)[1].split()
            if int(fields[1])==os.getpid() or int(fields[2]) in groups: remaining.append(int(proc.name))
        except OSError: pass
    receipt['owned_groups']=groups; receipt['remaining_owned']=remaining; receipt['cleanup_complete']=not remaining
    receipt['elapsed_lower_bound_s']=time.monotonic()-START
    if remaining or receipt['elapsed_lower_bound_s']>120: receipt['status']='failed'
    receipt['external_outputs']={p.name:pin(p) for p in folder.iterdir() if p.is_file() and p.name!='receipt.json'}
    assert sum(v['bytes'] for v in receipt['external_outputs'].values())<=128*1024**2
    write()
    terminal={'status':receipt['status'], 'post_write_elapsed_s':time.monotonic()-START,
              'receipt_sha256':hashlib.sha256((folder/'receipt.json').read_bytes()).hexdigest(), 'remaining_owned':remaining}
    (folder/'terminal.json').write_text(json.dumps(terminal,indent=2)+'\n')
    print(json.dumps({'folder':str(folder), **terminal}))
    raise SystemExit(0 if receipt['status']=='completed-actual-engine-development-replay' else 1)
