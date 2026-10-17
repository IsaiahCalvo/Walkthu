#!/usr/bin/env python3
"""MIT. Bounded six pure source/guard controls; no SDK, compiler, preparer or guest."""
import argparse,contextlib,hashlib,io,json,os,resource,runpy,shutil,signal,sys,time
from pathlib import Path
HERE=Path(__file__).resolve().parent
NAMES={'build.py','build_guards.py','bind_candidate.py','controls.py','derivation.json','check.py','README.md','cached-input-flow.json'}
MIB=1024**2

def resources():
    events={k:int(v)for k,v in(line.split()for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())}
    stats={k:int(v)for k,v in(line.split()for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())}
    return {'events':{k:events[k]for k in ('oom','oom_kill','oom_group_kill')},
        'anon_shmem_kernel_bytes':sum(stats[k]for k in ('anon','shmem','kernel')),
        'workspace_free_bytes':shutil.disk_usage('/workspace').free,'tmp_free_bytes':shutil.disk_usage('/tmp').free}

def main():
    started=time.monotonic();parser=argparse.ArgumentParser(description=__doc__)
    for key in ('plan','expected-plan-sha256','out'):parser.add_argument('--'+key,required=True)
    a=parser.parse_args();raw=Path(a.plan).read_bytes()
    if hashlib.sha256(raw).hexdigest()!=a.expected_plan_sha256:raise ValueError('exact-control-plan-required')
    plan=json.loads(raw)
    if plan['schema']!='walkthu-NEW-smoke-candidate-source-controls/v1':raise ValueError('control-plan-schema')
    if plan.get('selected_method')!='Controls.test_complete_Bash_budget_overrides_short_partial'or plan.get('authored_methods')!=1:raise ValueError('only-new-targeted-budget-control')
    if plan['bounds']!={'whole_s':20,'address_space_bytes':128*MIB,'other_forecast_bytes':256*MIB,'output_bytes':MIB,'workspace_floor_bytes':128*MIB,'tmp_floor_bytes':512*MIB}:
        raise ValueError('exact-control-bounds')
    if {Path(p).name for p in plan['inputs']}!=NAMES or len(plan['inputs'])!=len(NAMES):raise ValueError('exact-source-closure')
    out=Path(a.out).absolute();parent=Path('/workspace/scratch/native-basalt-model-directory-external')
    if out.parent!=parent or not out.name.startswith('source-controls-')or out.exists():raise ValueError('only-NEW-owned-control-output')
    resource.setrlimit(resource.RLIMIT_AS,(128*MIB,128*MIB));os.sched_setaffinity(0,{2})
    if os.getpgrp()!=os.getpid():os.setsid()
    raw_stat=Path('/proc/self/stat').read_text();parts=raw_stat[raw_stat.rfind(')')+2:].split()
    identity={'pid':os.getpid(),'start_ticks':parts[19],'group':os.getpgrp(),'group_is_private':os.getpgrp()==os.getpid()}
    baseline=resources()
    if any(baseline['events'].values())or baseline['anon_shmem_kernel_bytes']+384*MIB>=15*1024**3:raise RuntimeError('initial-resource-admission')
    def guard():
        seen=resources()
        if time.monotonic()-started>=20:raise TimeoutError('actual-whole-cap')
        if seen['anon_shmem_kernel_bytes']>15*1024**3 or seen['events']!=baseline['events']:raise RuntimeError('resource-or-OOM-guard')
        if seen['workspace_free_bytes']<128*MIB or seen['tmp_free_bytes']<512*MIB:raise RuntimeError('filesystem-floor')
        if out.exists()and sum(p.stat().st_size for p in out.rglob('*')if p.is_file())>MIB:raise RuntimeError('output-cap')
        return seen
    def sources():
        found={}
        for name,expected in plan['inputs'].items():
            path=Path(name)
            if path.parent!=HERE or path.resolve()!=path or path.name not in NAMES:raise ValueError('source-only-path-scope')
            body=path.read_bytes()
            if len(body)>262144:raise ValueError('small-source-cap')
            observed={'realpath':str(path),'bytes':len(body),'sha256':hashlib.sha256(body).hexdigest()}
            if observed!=expected:raise ValueError('source-pin:'+path.name)
            found[name]=observed['sha256'];guard()
        if Path(a.plan).read_bytes()!=raw:raise ValueError('plan-pre-post-bytes-changed')
        return found
    guard();out.mkdir(parents=True,mode=0o700);(out/'tmp').mkdir(mode=0o700)
    for key in ('TMPDIR','TMP','TEMP'):os.environ[key]=str(out/'tmp')
    os.environ['PYTHONDONTWRITEBYTECODE']='1'
    pre=sources();capture=io.StringIO();code=1;error=None
    def stop(signum,_frame):raise TimeoutError('external-signal:'+str(signum))
    signal.signal(signal.SIGTERM,stop)
    try:
        sys.path.insert(0,str(HERE));sys.argv=[str(HERE/'controls.py'),plan['selected_method']]
        with contextlib.redirect_stdout(capture),contextlib.redirect_stderr(capture):
            try:runpy.run_path(str(HERE/'controls.py'),run_name='__main__')
            except SystemExit as exc:code=0 if exc.code in (None,0)else int(exc.code)
        guard()
    except BaseException as exc:error=type(exc).__name__+': '+str(exc)[:300]
    post=sources();after=guard();elapsed=time.monotonic()-started
    result={'schema':'walkthu-NEW-smoke-targeted-budget-control-result/v1','status':'passed'if code==0 and error is None and pre==post else'failed',
        'actual_control_exit':code,'error':error,'identity':identity,'actual_checked_control_body_s_lower_bound':elapsed,'observer_clock_scope':'Inside main after imports; excludes startup and remaining result writes/source checks/stdout. Complete outer Bash duration and exit required.',
        'whole_cap_s':20,'source_pre_sha256':pre,'source_post_sha256':post,'source_pre_post_held':pre==post,
        'plan_pre_post_bytes_held':Path(a.plan).read_bytes()==raw,'events_before':baseline['events'],'resources_before':baseline,'resources_after':after,
        'authored_methods':1,'selected_method':plan['selected_method'],'control_output':capture.getvalue(),'external_actual_exit_duration_and_group_absence_required':True,
        'SDK_or_AVD_or_compiler_or_preparer_or_guest_executed':False}
    if len(result['control_output'].encode())>MIB//2:raise RuntimeError('control-text-cap')
    destination=out/'receipt.json';destination.write_text(json.dumps(result,indent=2,sort_keys=True)+'\n');sources();guard()
    print(json.dumps({'status':result['status'],'receipt':str(destination),'receipt_sha256':hashlib.sha256(destination.read_bytes()).hexdigest(),'identity':identity,'control_body_s_lower_bound':time.monotonic()-started}),flush=True)
    sources();guard() # Includes receipt and final stdout in the actual exit decision.
    return 0 if result['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
