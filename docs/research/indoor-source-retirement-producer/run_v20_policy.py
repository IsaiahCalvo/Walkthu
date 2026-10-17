#!/usr/bin/env python3
"""MIT. NEW one-shot six pure policy controls; only run after an explicit lease."""
import argparse,contextlib,hashlib,io,json,os,resource,runpy,shutil,signal,sys,time,unittest
from pathlib import Path
HERE=Path(__file__).resolve().parent
POLICY=HERE.parent/'indoor-capacity-guest-v20-repair'
MIB=1024**2

def resources():
    events={k:int(v)for k,v in (line.split()for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())}
    stats={k:int(v)for k,v in (line.split()for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())}
    return {'events':{k:events[k]for k in ('oom','oom_kill','oom_group_kill')},'anon_shmem_kernel_bytes':sum(stats[k]for k in ('anon','shmem','kernel')),
        'tmp_free_bytes':shutil.disk_usage('/tmp').free,'workspace_free_bytes':shutil.disk_usage('/workspace').free}

def main():
    started=time.monotonic();parser=argparse.ArgumentParser(description=__doc__)
    for name in ('plan','expected-plan-sha256','out'):parser.add_argument('--'+name,required=True)
    args=parser.parse_args();raw=Path(args.plan).read_bytes()
    if hashlib.sha256(raw).hexdigest()!=args.expected_plan_sha256:raise ValueError('explicit-source-plan-required')
    plan=json.loads(raw)
    if plan['schema']!='walkthu-v20-six-pure64-control-plan/v1'or plan['expected_methods']!=6:raise ValueError('exact-six-policy-controls')
    required={str(POLICY/name)for name in ('audit.py','policy.py','test_policy.py','source-derivation.json','PLAN.json','README.md','findings.json')}|{str(HERE/'run_v20_policy.py')}
    if set(plan['inputs'])!=required:raise ValueError('source-only-exact-closure')
    out=Path(args.out).absolute();parent=Path('/workspace/scratch/native-basalt-model-directory-external')
    if out.parent!=parent or not out.name.startswith('v20-pure64-')or out.exists():raise ValueError('only-NEW-owned-control-output')
    resource.setrlimit(resource.RLIMIT_AS,(64*MIB,64*MIB));os.sched_setaffinity(0,{2})
    if os.getpgrp()!=os.getpid():os.setsid()
    raw_stat=Path('/proc/self/stat').read_text();fields=raw_stat[raw_stat.rfind(')')+2:].split()
    identity={'pid':os.getpid(),'start_ticks':fields[19],'group':os.getpgrp(),'group_is_private':os.getpgrp()==os.getpid()}
    baseline=resources()
    if any(baseline['events'].values())or baseline['anon_shmem_kernel_bytes']+320*MIB>=15*1024**3:raise RuntimeError('fresh-memory-or-OOM-admission')
    def guard():
        observed=resources()
        if time.monotonic()-started>=20:raise TimeoutError('control-body20s')
        if observed['anon_shmem_kernel_bytes']>15*1024**3 or observed['events']!=baseline['events']:raise RuntimeError('shared-memory-or-OOM-drift')
        if observed['tmp_free_bytes']<512*MIB or observed['workspace_free_bytes']<128*MIB:raise RuntimeError('filesystem-floor')
        if out.exists()and sum(p.stat().st_size for p in out.iterdir()if p.is_file())>MIB:raise RuntimeError('owned-output1MiB')
        return observed
    def source_pins():
        actual={}
        for path,expected in plan['inputs'].items():
            p=Path(path)
            if str(p.resolve())!=path:raise ValueError('source-canonical-path')
            body=p.read_bytes()
            if len(body)>262144:raise ValueError('small-source-cap')
            observed={'bytes':len(body),'sha256':hashlib.sha256(body).hexdigest()}
            if observed!=expected:raise ValueError('source-pin:'+p.name)
            actual[path]=observed['sha256'];guard()
        if Path(args.plan).read_bytes()!=raw:raise ValueError('plan-byte-drift')
        return actual
    guard();out.mkdir(mode=0o700);(out/'tmp').mkdir(mode=0o700)
    for key in ('TMPDIR','TMP','TEMP'):os.environ[key]=str(out/'tmp')
    os.environ['PYTHONDONTWRITEBYTECODE']='1';sys.dont_write_bytecode=True;pre=source_pins();capture=io.StringIO();code=1;error=None;actual_methods=0
    def stop(signum,_frame):raise TimeoutError('outer-signal:'+str(signum))
    signal.signal(signal.SIGTERM,stop)
    try:
        sys.path.insert(0,str(POLICY));sys.argv=[str(POLICY/'test_policy.py')]
        with contextlib.redirect_stdout(capture),contextlib.redirect_stderr(capture):
            namespace=runpy.run_path(str(POLICY/'test_policy.py'),run_name='bounded_source_controls')
            suite=unittest.defaultTestLoader.loadTestsFromTestCase(namespace['Controls']);actual_methods=suite.countTestCases()
            if actual_methods!=6:raise ValueError('actual-six-methods-required')
            result=unittest.TextTestRunner(stream=capture,verbosity=2).run(suite);code=0 if result.wasSuccessful()and result.testsRun==6 else 1
    except BaseException as exc:error=type(exc).__name__+': '+str(exc)[:300]
    post=source_pins();after=guard();text=capture.getvalue()
    if len(text.encode())>MIB//2:raise ValueError('control-text-cap')
    result={'schema':'walkthu-v20-six-pure64-control-result/v1','status':'passed'if code==0 and error is None and pre==post else'failed',
        'actual_control_exit':code,'error':error,'identity':identity,'expected_methods':6,'actual_methods':actual_methods,'control_output':text,
        'source_pre_sha256':pre,'source_post_sha256':post,'source_pre_post_held':pre==post,'resources_before':baseline,'resources_after':after,
        'control_body_s_lower_bound':time.monotonic()-started,'clock_scope':'Inside main after Python imports, before remaining receipt/stdout/source checks; partial interval, not complete shell invocation.',
        'external_complete_Bash_duration_exit_and_group_absence_required':True,'SDK_AVD_cache_artifact_or_candidate_scans_executed':False,'audit_main_executed':False}
    receipt=out/'receipt.json';receipt.write_text(json.dumps(result,indent=2,sort_keys=True)+'\n');source_pins();guard()
    print(json.dumps({'status':result['status'],'receipt':str(receipt),'receipt_sha256':hashlib.sha256(receipt.read_bytes()).hexdigest(),'identity':identity,'control_body_s_lower_bound':time.monotonic()-started}),flush=True)
    source_pins();guard()
    return 0 if result['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
