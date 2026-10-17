"""MIT. One bounded source-only attempt; evidence and failures are retained."""
import hashlib,json,os,resource,signal,subprocess,time
from pathlib import Path
HERE=Path(__file__).resolve().parent;PLAN=HERE/'margin-guest-controls-plan.json'
OUT=Path('/tmp/walkthu-current-guest-margin-controls-v3')
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def memory():
    s=dict((k,int(v))for k,v in(line.split()for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines()))
    e=dict((k,int(v))for k,v in(line.split()for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines()))
    return sum(s[k]for k in('anon','shmem','kernel')),{k:e[k]for k in('oom','oom_kill','oom_group_kill')}
def check(plan):
    for key,pin in plan['pins'].items():
        p=Path(key)
        if str(p.resolve())!=pin['realpath']or p.stat().st_size!=pin['bytes']or digest(p)!=pin['sha256']:raise ValueError('pre-post-source-pin:'+key)
start=time.monotonic();raw=PLAN.read_bytes();plan=json.loads(raw);check(plan);base,before=memory();limits=plan['limits']
if base+sum(limits[k]for k in('own_bytes','other_bytes','unallocated_shared_floor_bytes'))>=limits['strict_shared_bytes']:raise ValueError('fresh15GiB-admission-refused')
for path,floor in[('/workspace',128*1024**2),('/tmp',512*1024**2)]:
    v=os.statvfs(path)
    if v.f_bavail*v.f_frsize<floor:raise ValueError('filesystem-floor:'+path)
OUT.mkdir(exist_ok=False)
if 0 not in os.sched_getaffinity(0):raise ValueError('CPU0-unavailable')
child=subprocess.Popen(plan['argv'],cwd=HERE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,start_new_session=True,preexec_fn=lambda:os.sched_setaffinity(0,{0}),env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'})
epoch=Path('/proc',str(child.pid),'stat').read_text().rsplit(')',1)[1].split()[19];timedout=False
try:out,err=child.communicate(timeout=max(1,40-(time.monotonic()-start)))
except subprocess.TimeoutExpired:
    timedout=True;os.killpg(child.pid,signal.SIGKILL);out,err=child.communicate(timeout=2)
try:os.killpg(child.pid,0);absent=False
except ProcessLookupError:absent=True
if not absent:os.killpg(child.pid,signal.SIGKILL)
check(plan);post,after=memory();elapsed=time.monotonic()-start
rss=(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss+resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss)*1024
passed=child.returncode==0 and absent and not timedout and before==after and all(v==0 for v in after.values())and rss<=limits['own_bytes']and PLAN.read_bytes()==raw and elapsed<=45
proof={'schema':'walkthu-current-dual-guest-margin-controls-actual/v3','status':'pass'if passed else'failed','plan_sha256':hashlib.sha256(raw).hexdigest(),'pin_count':len(plan['pins']),'source_pre_post_held':True,'child_pid':child.pid,'child_start_ticks':epoch,'child_exit':child.returncode,'child_group_absent':absent,'timed_out':timedout,'supervisor_elapsed_seconds':elapsed,'baseline_anon_shmem_kernel_bytes':base,'post_anon_shmem_kernel_bytes':post,'summed_supervisor_child_RSS_highwater_upper_bytes':rss,'memory_events_before':before,'memory_events_after':after,'limits':limits,'Android_or_guest_or_SDK_AVD_body_execution':False,'native_qualified':False,'evidence_limits':['Bash whole interval is separately observed.','RSS sum is not an all-process global peak.','Generated source is unreleased; metadata binding is not JNI Level1 or Service Level2.']}
(OUT/'stdout.txt').write_bytes(out);(OUT/'stderr.txt').write_bytes(err);(OUT/'proof.json').write_text(json.dumps(proof,indent=2)+'\n');print(out.decode());print(err.decode());print(json.dumps(proof));raise SystemExit(0 if passed else 1)
