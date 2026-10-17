"""MIT. One bounded real replay. Source/tool guards and group accounting, no retries."""
import hashlib,json,os,signal,subprocess,time
from pathlib import Path
ROOT=Path('/tmp/walkthu-map-recovery-delivery');BASE=ROOT/'experiments/ordinal-monocular-map-recovery/diagnostics'
PLAN=BASE/'plan.json';OUT=Path('/tmp/walkthu-old-map-real2107-diagnostics-attempt1')
def digest(p):
 h=hashlib.sha256()
 with p.open('rb') as stream:
  for b in iter(lambda:stream.read(1024*1024),b''):h.update(b)
 return h.hexdigest()
def check(pins):
 for raw,v in pins.items():
  p=Path(raw)
  if str(p.resolve())!=v['realpath'] or p.stat().st_size!=v['bytes'] or digest(p)!=v['sha256']:raise RuntimeError('source-guard:'+raw)
def events():
 x=dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
 return {k:int(x[k]) for k in ['oom','oom_kill','oom_group_kill']}
def processes(group):
 found=[]
 for p in Path('/proc').iterdir():
  if not p.name.isdigit():continue
  try:
   s=(p/'stat').read_text().rsplit(')',1)[1].split()
   if int(s[2])==group:found.append({'pid':int(p.name),'start_ticks':int(s[19]),'rss_bytes':int(s[21])*os.sysconf('SC_PAGE_SIZE')})
  except (OSError,ValueError,IndexError):pass
 return found
def selfrss():
 try:return int(Path('/proc/self/statm').read_text().split()[1])*os.sysconf('SC_PAGE_SIZE')
 except (OSError,ValueError,IndexError):return None
def caller_epochs():
 result=[];pid=os.getppid()
 for _ in range(3):
  try:
   text=Path('/proc/'+str(pid)+'/stat').read_text();s=text.rsplit(')',1)[1].split()
   result.append({'pid':pid,'start_ticks':int(s[19]),'comm':text[text.index('(')+1:text.rindex(')')]});pid=int(s[1])
  except (OSError,ValueError,IndexError):break
 return result
callers=caller_epochs()
start=time.monotonic();plan_raw=PLAN.read_bytes();plan=json.loads(plan_raw)
OUT.mkdir(exist_ok=False);before=events();failure=None;child=None;stdout_fd=None;stderr_fd=None;known={};peakown=0;peakshared=0;largestgap=0;lastsample=None;baseline=None;timedout=False;sourceheld=False
try:
 if plan['schema']!='walkthu-sealed2107-old-map-recovery-diagnostics/v1':raise RuntimeError('plan-schema')
 check(plan['pins'])
 actual21=json.loads(Path(plan['actual21_proof']).read_text());actual6=json.loads(Path(plan['actual6_proof']).read_text())
 actual5=json.loads(Path(plan['actual5_proof']).read_text())
 if actual21['status']!='pass' or actual6['status']!='pass' or actual5['status']!='pass':raise RuntimeError('actual-controls-required')
 baseline=int(Path('/sys/fs/cgroup/memory.current').read_text());own=1024**3;other=1536*1024**2;floor=1024**3
 if baseline+own+other+floor>=15*1024**3:raise RuntimeError('strict-shared-memory-admission')
 for directory,floor in [('/tmp',512*1024**2),('/workspace',128*1024**2)]:
  st=os.statvfs(directory)
  if st.f_bavail*st.f_frsize<floor:raise RuntimeError('disk-floor:'+directory)
 if 2 not in os.sched_getaffinity(0):raise RuntimeError('cpu2-unavailable')
 stdout_fd=(OUT/'driver.stdout').open('xb');stderr_fd=(OUT/'driver.stderr').open('xb')
 argv=[plan['node'],'--max-old-space-size=256',str(BASE/'driver.mjs'),str(PLAN),hashlib.sha256(plan_raw).hexdigest(),str(OUT)]
 child=subprocess.Popen(argv,cwd=ROOT,stdout=stdout_fd,stderr=stderr_fd,start_new_session=True,preexec_fn=lambda:os.sched_setaffinity(0,{2}),env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1','TMPDIR':str(OUT),'OMP_NUM_THREADS':'1','OPENBLAS_NUM_THREADS':'1','MKL_NUM_THREADS':'1'})
 while True:
  now=time.monotonic()
  if lastsample is not None:largestgap=max(largestgap,now-lastsample)
  lastsample=now;group=processes(child.pid)
  for p in group:known[(p['pid'],p['start_ticks'])]=p
  thisrss=selfrss()
  if thisrss is None:raise RuntimeError('supervisor-rss-unknown')
  rss=thisrss+sum(p['rss_bytes'] for p in group);peakown=max(peakown,rss)
  shared=int(Path('/sys/fs/cgroup/memory.current').read_text());peakshared=max(peakshared,shared)
  if rss>own:raise RuntimeError('own-rss-cap')
  if shared+floor>=15*1024**3:raise RuntimeError('strict-shared-memory-cap')
  if events()!=before:raise RuntimeError('OOM-counter-changed')
  if sum(p.stat().st_size for p in OUT.iterdir() if p.is_file())>64*1024**2:raise RuntimeError('total-output-cap')
  if now-start>210:timedout=True;raise RuntimeError('work-deadline')
  if child.poll() is not None:break
  time.sleep(.1)
 if child.returncode!=0:raise RuntimeError('driver-nonzero:'+str(child.returncode))
except Exception as error:failure=str(error)
finally:
 if child is not None:
  if child.poll() is None or processes(child.pid):
   try:os.killpg(child.pid,signal.SIGKILL)
   except ProcessLookupError:pass
  try:child.wait(timeout=5)
  except subprocess.TimeoutExpired:failure=failure or 'child-not-reaped'
 if stdout_fd:stdout_fd.close()
 if stderr_fd:stderr_fd.close()
 try:check(plan['pins']);sourceheld=True
 except Exception as error:failure=failure or str(error)
 remaining=[] if child is None else processes(child.pid)
 if remaining:failure=failure or 'owned-group-remains'
 after=events()
 if after!=before:failure=failure or 'OOM-counter-changed'
 elapsed=time.monotonic()-start
 if elapsed>235:failure=failure or 'whole-supervisor-deadline'
 proof={'schema':'walkthu-old-map-real2107-diagnostics-attempt/v1','status':'pass' if failure is None else 'failed','failure':failure,
  'plan_sha256':hashlib.sha256(plan_raw).hexdigest(),'supervisor_sha256':digest(Path(__file__)),
  'caller_epochs_at_start':callers,'source_pre_post_held':sourceheld,'pin_count':len(plan['pins']),'child_pid':None if child is None else child.pid,
  'child_returncode':None if child is None else child.returncode,'known_group_pid_epochs':list(known.values()),'remaining_group':remaining,
  'observed_group_absent':child is not None and not remaining,'sampled_own_rss_peak_bytes':peakown,'sampled_shared_peak_bytes':peakshared,
  'memory_baseline_bytes':baseline,'own_reserve_bytes':1024**3,'other_reserve_bytes':1536*1024**2,'shared_unallocated_floor_bytes':1024**3,
  'conservative_admission_bytes':None if baseline is None else baseline+3584*1024**2,'memory_events_before':before,'memory_events_after':after,
  'largest_sample_gap_seconds':largestgap,'sampling_interval_target_seconds':.1,'supervisor_elapsed_seconds':elapsed,'work_timed_out':timedout,
  'evidence_limits':['Process/RSS observations are sampled; maxima and identities can miss between samples.','No full OS/DSO/stdlib attestation; inherited exact source/tool closure retained in plan.','Outer invocation-to-exit Bash time must be recorded separately.','Raw public image/feature/pose records remain external; no GT, phone, calibration, physical position or app mount qualification.']}
 (OUT/'proof.json').write_text(json.dumps(proof,indent=2)+'\n')
 print(json.dumps({k:proof[k] for k in ['status','failure','pin_count','child_returncode','observed_group_absent','sampled_own_rss_peak_bytes','supervisor_elapsed_seconds']}))
raise SystemExit(0 if failure is None else 1)
