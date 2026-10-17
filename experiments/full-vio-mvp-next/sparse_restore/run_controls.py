"""MIT. One bounded attempt; source, outputs and failure states retained."""
import hashlib,json,os,resource,signal,subprocess,time
from pathlib import Path
HERE=Path(__file__).resolve().parent;PLAN=HERE/'controls-plan.json';OUT=Path('/tmp/walkthu-sdk-sparse-authored-proof-v1');FIX=Path('/tmp/walkthu-sdk-sparse-authored-v1')
def sha(p):
 h=hashlib.sha256()
 with p.open('rb')as f:
  for b in iter(lambda:f.read(65536),b''):h.update(b)
 return h.hexdigest()
def check(plan):
 for name,v in plan['pins'].items():
  p=Path(name)
  if str(p.resolve())!=v['realpath']or p.stat().st_size!=v['bytes']or sha(p)!=v['sha256']:raise RuntimeError('source-pin')
def memory():
 s=dict((k,int(v))for k,v in(line.split()for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines()));e=dict((k,int(v))for k,v in(line.split()for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines()))
 return sum(s[k]for k in('anon','shmem','kernel')),{k:e[k]for k in('oom','oom_kill','oom_group_kill')}
start=time.monotonic();raw=PLAN.read_bytes();plan=json.loads(raw);limits=plan['limits'];check(plan);base,before=memory()
if base+limits['own_bytes']+limits['other_bytes']+limits['inside_shared_floor_bytes']>=limits['strict_shared_bytes']or any(before.values()):raise RuntimeError('fresh-shared-memory-or-OOM-admission')
if OUT.exists()or FIX.exists():raise RuntimeError('NEW-fixtures-and-proof-only')
OUT.mkdir(mode=0o700)
child=subprocess.Popen(plan['argv'],cwd=HERE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,start_new_session=True,preexec_fn=lambda:os.sched_setaffinity(0,{0}),env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'})
f=Path('/proc',str(child.pid),'stat').read_text().rsplit(')',1)[1].split();epoch={'pid':child.pid,'start_ticks':f[19],'process_group':int(f[2])};timeout=False
try:stdout,stderr=child.communicate(timeout=max(1,40-(time.monotonic()-start)))
except subprocess.TimeoutExpired:
 timeout=True;os.killpg(child.pid,signal.SIGKILL);stdout,stderr=child.communicate(timeout=2)
try:os.killpg(child.pid,0);absent=False
except ProcessLookupError:absent=True
if not absent:os.killpg(child.pid,signal.SIGKILL)
check(plan);after_base,after=memory();rss=(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss+resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss)*1024;elapsed=time.monotonic()-start
logical=sum(p.stat().st_size for root in[FIX,HERE]for p in root.rglob('*')if p.is_file());allocated=sum(p.lstat().st_blocks*512 for p in [FIX,*FIX.rglob('*')])if FIX.exists()else 0
passed=child.returncode==0 and absent and not timeout and before==after and all(v==0 for v in after.values())and rss<=limits['own_bytes']and logical+len(stdout)+len(stderr)+65536<=limits['all_new_artifact_bytes']and elapsed<=45 and PLAN.read_bytes()==raw
proof={'schema':'walkthu-sparse-SDK-authored-controls-actual/v1','status':'pass'if passed else'failed','plan_sha256':hashlib.sha256(raw).hexdigest(),'pin_count':len(plan['pins']),'control_count':plan['controls'],'source_pre_post_held':True,'child_exit':child.returncode,'child_epoch':epoch,'owned_group_absent':absent,'timeout':timeout,'supervisor_seconds':elapsed,'summed_supervisor_child_RSS_highwater_upper_bytes':rss,'source_and_fixture_logical_bytes':logical,'fixture_allocated_bytes':allocated,'baseline_anon_shmem_kernel_bytes':base,'post_anon_shmem_kernel_bytes':after_base,'OOM_before':before,'OOM_after':after,'limits':limits,'no_SDK_AVD_image_or_network_input':True,'native_qualified':False,'evidence_limits':['Authored ZIP32 cases do not qualify actual official archive compatibility/allocation savings.','RSS sum is not continuous global/process coverage.','Full Bash interval is independently observed.','No full OS/stdlib/zlib-DSO attestation.']}
(OUT/'stdout.txt').write_bytes(stdout);(OUT/'stderr.txt').write_bytes(stderr);(OUT/'proof.json').write_text(json.dumps(proof,indent=2)+'\n');print(stdout.decode());print(stderr.decode());print(json.dumps(proof));raise SystemExit(0 if passed else 1)
