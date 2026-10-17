import hashlib,json,os,resource,signal,subprocess,time
from pathlib import Path
ROOT=Path('/tmp/walkthu-windowed-map')
BASE=ROOT/'experiments/ordinal-monocular-segmented-replay'
PLAN=BASE/'public-controls-plan.json'
OUT=Path('/tmp/walkthu-segmented-public-controls-1')
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def identity(pid):
 try:
  s=Path('/proc/'+str(pid)+'/stat').read_text().rsplit(')',1)[1].split()
  return {'pid':pid,'start_ticks':int(s[19]),'process_group':int(s[2])}
 except (OSError,ValueError,IndexError):return {'pid':pid,'identity':'unknown'}
def events():
 e=dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
 return {k:int(e[k]) for k in ['oom','oom_kill','oom_group_kill']}
def hashes(plan):return {p:{'bytes':(ROOT/p).stat().st_size,'sha256':digest(ROOT/p)} for p in plan['inputs']}
start=time.monotonic();plan=json.loads(PLAN.read_text());OUT.mkdir(exist_ok=False)
pre=hashes(plan)
if pre!=plan['inputs']:raise RuntimeError('source-pre-guard')
node=Path(plan['node']);node_pre=digest(node)
if node_pre!=plan['node_sha256']:raise RuntimeError('node-pre-guard')
baseline=int(Path('/sys/fs/cgroup/memory.current').read_text());other=3072*1024**2;own=512*1024**2;floor=1024**3
if baseline+other+own+floor>=15*1024**3:raise RuntimeError('conservative-shared-memory-admission')
tmp=os.statvfs('/tmp');ws=os.statvfs('/workspace')
tmpfree=tmp.f_bavail*tmp.f_frsize;wsfree=ws.f_bavail*ws.f_frsize
if tmpfree<512*1024**2 or wsfree<128*1024**2:raise RuntimeError('disk-floors')
if 2 not in os.sched_getaffinity(0):raise RuntimeError('cpu2-unavailable')
before=events();argv=plan['argv']
p=subprocess.Popen(argv,cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE,start_new_session=True,preexec_fn=lambda:os.sched_setaffinity(0,{2}))
child=identity(p.pid);timedout=False
try:stdout,stderr=p.communicate(timeout=max(1,50-(time.monotonic()-start)))
except subprocess.TimeoutExpired:timedout=True;os.killpg(p.pid,signal.SIGKILL);stdout,stderr=p.communicate(timeout=3)
try:os.killpg(p.pid,0);absent=False
except ProcessLookupError:absent=True
if not absent:os.killpg(p.pid,signal.SIGKILL)
post=hashes(plan);node_post=digest(node);after=events()
childrss=resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss;ownrss=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
elapsed=time.monotonic()-start
passed=p.returncode==0 and not timedout and absent and pre==post and node_pre==node_post and before==after and (childrss+ownrss)*1024<=own and elapsed<=55
(OUT/'stdout.txt').write_bytes(stdout);(OUT/'stderr.txt').write_bytes(stderr)
proof={'schema':'walkthu-segmented-map-authored-actual/v1','status':'pass' if passed else 'failed',
 'plan_sha256':digest(PLAN),'supervisor_sha256':digest(Path(__file__)),'argv':argv,'node_sha256_pre':node_pre,'node_sha256_post':node_post,
 'inputs':pre,'post_inputs_equal':pre==post,'child_identity':child,'child_returncode':p.returncode,'child_timed_out':timedout,
 'child_process_group_absent':absent,'supervisor_elapsed_seconds':elapsed,'cpu_affinity':[2],
 'child_rss_highwater_kib':childrss,'supervisor_rss_highwater_kib':ownrss,'summed_own_highwater_upper_bytes':(childrss+ownrss)*1024,
 'baseline_shared_memory_bytes':baseline,'conservative_own_reserve_bytes':own,'other_reserve_bytes':other,'admission_total_bytes':baseline+own+other+floor,'shared_unallocated_floor_bytes':floor,
 'memory_events_before':before,'memory_events_after':after,'tmp_free_bytes':tmpfree,'workspace_free_bytes':wsfree,
 'stdout_sha256':hashlib.sha256(stdout).hexdigest(),'stderr_sha256':hashlib.sha256(stderr).hexdigest(),
 'limits':['Authored analytic geometry only, no real camera, GT or acquisition attestation.',
 'Nine actual source-manager and source-derivation controls with genuine bootstrap/PnP/loss/new bootstrap/PnP. Numeric geometry unchanged.',
 'No npm full verification, app mount, phone runtime or physical accuracy is claimed.',
 'High-water RSS sum bounds this supervisor and maximum child, not global shared memory peak.',
 'Whole Bash invocation timing must be recorded separately; supervisor elapsed excludes Python imports.']}
(OUT/'proof.json').write_text(json.dumps(proof,indent=2)+'\n')
print(stdout.decode());print(stderr.decode());print(json.dumps({'status':proof['status'],'child_returncode':p.returncode,'elapsed':elapsed}))
raise SystemExit(0 if passed else 1)
