"""Six synthetic filesystem/Git fixtures; no live candidate path is passed to tests."""
import hashlib, io, json, os, resource, runpy, shutil, sys, time, unittest
from pathlib import Path
HERE=Path(__file__).resolve().parent
MIB=1024**2

def resources():
    events=dict(line.split()for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
    stats=dict(line.split()for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
    return {'OOM':{k:int(events[k])for k in ('oom','oom_kill','oom_group_kill')},'measured_memory_bytes':sum(int(stats[k])for k in ('anon','shmem','kernel')),'workspace_free_bytes':shutil.disk_usage('/workspace').free,'tmp_free_bytes':shutil.disk_usage('/tmp').free}

def main():
    start=time.monotonic();plan_path,expected,out_path=sys.argv[1:];raw=Path(plan_path).read_bytes()
    if hashlib.sha256(raw).hexdigest()!=expected:raise ValueError('exact-source-plan')
    plan=json.loads(raw);out=Path(out_path).absolute()
    if plan['schema']!='walkthu-exact-projection-six-controls/v1'or out.parent!=Path('/workspace/scratch/native-basalt-model-directory-external')or not out.name.startswith('projection-six-')or out.exists():raise ValueError('new-owned-synthetic-output-only')
    resource.setrlimit(resource.RLIMIT_AS,(64*MIB,64*MIB));os.sched_setaffinity(0,{2});sys.dont_write_bytecode=True
    before=resources()
    if any(before['OOM'].values())or before['measured_memory_bytes']+plan['own_forecast_bytes']+plan['other_forecast_bytes']>=15*1024**3:raise ValueError('fresh-shared-resource-admission')
    def guard():
        r=resources()
        if time.monotonic()-start>=25 or r['OOM']!=before['OOM']or r['measured_memory_bytes']>=15*1024**3 or r['tmp_free_bytes']<512*MIB or r['workspace_free_bytes']<128*MIB:raise ValueError('actual-control-resource-bound')
        return r
    def pins():
        observed={}
        for name,pin in plan['sources'].items():
            p=HERE/name;body=p.read_bytes()
            if str(p.resolve())!=str(p.absolute())or len(body)>65536:raise ValueError('small-direct-source')
            actual={'bytes':len(body),'sha256':hashlib.sha256(body).hexdigest()}
            if actual!=pin:raise ValueError('source-byte-drift')
            observed[name]=actual;guard()
        if Path(plan_path).read_bytes()!=raw:raise ValueError('plan-byte-drift')
        return observed
    guard();out.mkdir(mode=0o700);tmp=out/'tmp';tmp.mkdir(mode=0o700)
    for name in ('TMPDIR','TMP','TEMP'):os.environ[name]=str(tmp)
    os.environ['PYTHONDONTWRITEBYTECODE']='1';pre=pins();capture=io.StringIO();sys.path.insert(0,str(HERE))
    with __import__('contextlib').redirect_stdout(capture),__import__('contextlib').redirect_stderr(capture):
        namespace=runpy.run_path(str(HERE/'test_projection.py'),run_name='bounded_projection_tests')
        suite=unittest.defaultTestLoader.loadTestsFromTestCase(namespace['Controls'])
        if suite.countTestCases()!=6:raise ValueError('six-actual-methods')
        result=unittest.TextTestRunner(stream=capture,verbosity=2).run(suite)
    post=pins();after=guard();text=capture.getvalue()
    if len(text.encode())>MIB//2:raise ValueError('fixture-log-cap')
    receipt={'schema':'walkthu-exact-projection-six-controls-result/v1','status':'passed'if result.wasSuccessful()and result.testsRun==6 else'failed','tests_run':result.testsRun,'failures':len(result.failures),'errors':len(result.errors),'source_pre':pre,'source_post':post,'source_pre_post_held':pre==post,'resources_before':before,'resources_after':after,'test_output':text,'live_candidate_scans_or_projection_executed':False,'clock_scope':'Partial after Python imports through control/receipt preparation; complete external Bash observation required.','partial_body_s':time.monotonic()-start}
    p=out/'receipt.json';p.write_text(json.dumps(receipt,indent=2,sort_keys=True)+'\n');pins();guard()
    if sum(x.stat().st_size for x in out.iterdir()if x.is_file())>MIB:raise ValueError('owned-output1MiB')
    print(json.dumps({'status':receipt['status'],'receipt':str(p),'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}),flush=True)
    return 0 if receipt['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
