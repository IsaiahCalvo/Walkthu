"""MIT. Finite one-attempt controls with exact input/resource/epoch observations."""
import hashlib,json,os,pathlib,resource,signal,subprocess,time
HERE=pathlib.Path(__file__).resolve().parent;PLAN=HERE/'plan.json';OUT=pathlib.Path('/tmp/walkthu-full-vio-collector-controls-v2')
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def events():
 d=dict(line.split()for line in pathlib.Path('/sys/fs/cgroup/memory.events').read_text().splitlines());return {k:int(d[k])for k in ['oom','oom_kill','oom_group_kill']}
def check(plan):
 for p,v in plan['pins'].items():
  path=pathlib.Path(p)
  if str(path.resolve())!=v['realpath']or path.stat().st_size!=v['bytes']or digest(path)!=v['sha256']:raise RuntimeError('source-tool-input-guard:'+p)
def identity(pid):
 try:
  s=pathlib.Path('/proc/'+str(pid)+'/stat').read_text().rsplit(')',1)[1].split();return {'pid':pid,'start_ticks':int(s[19]),'process_group':int(s[2])}
 except FileNotFoundError:return {'pid':pid,'identity':'unknown'}
start=time.monotonic();raw=PLAN.read_bytes();plan=json.loads(raw);OUT.mkdir(exist_ok=False)
check(plan);before=events();limits=plan['limits'];base=int(pathlib.Path('/sys/fs/cgroup/memory.current').read_text())
if base+limits['own_bytes']+limits['other_bytes']+limits['unallocated_shared_floor_bytes']>=limits['strict_shared_bytes']:raise RuntimeError('fresh-strict15GiB-admission')
for root,floor in [('/tmp',512*1024**2),('/workspace',128*1024**2)]:
 v=os.statvfs(root)
 if v.f_bavail*v.f_frsize<floor:raise RuntimeError('filesystem-floor:'+root)
if 2 not in os.sched_getaffinity(0):raise RuntimeError('cpu2-unavailable')
child=subprocess.Popen(plan['argv'],cwd=HERE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,start_new_session=True,
 preexec_fn=lambda:os.sched_setaffinity(0,{2}),env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1','TMPDIR':str(OUT)})
child_epoch=identity(child.pid);timedout=False
try:stdout,stderr=child.communicate(timeout=max(1,50-(time.monotonic()-start)))
except subprocess.TimeoutExpired:
 timedout=True;os.killpg(child.pid,signal.SIGKILL);stdout,stderr=child.communicate(timeout=3)
try:os.killpg(child.pid,0);absent=False
except ProcessLookupError:absent=True
if not absent:os.killpg(child.pid,signal.SIGKILL)
check(plan);after=events();held=PLAN.read_bytes()==raw
rss=(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss+resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss)*1024
elapsed=time.monotonic()-start
passed=child.returncode==0 and not timedout and absent and held and before==after and rss<=limits['own_bytes'] and elapsed<=55
(OUT/'stdout.txt').write_bytes(stdout);(OUT/'stderr.txt').write_bytes(stderr)
proof={'schema':'walkthu-full-vio-safe-collector-authored-and-retained-actual/v1','status':'pass'if passed else'failed',
 'plan_sha256':hashlib.sha256(raw).hexdigest(),'source_tool_input_pre_post_held':True,'pin_count':len(plan['pins']),
 'child_epoch':child_epoch,'child_exit':child.returncode,'timed_out':timedout,'child_group_absent':absent,
 'supervisor_elapsed_seconds':elapsed,'summed_own_rss_highwater_upper_bytes':rss,'limits':limits,
 'baseline_shared_memory_bytes':base,'conservative_admission_bytes':base+limits['own_bytes']+limits['other_bytes']+limits['unallocated_shared_floor_bytes'],
 'memory_events_before':before,'memory_events_after':after,'stdout_sha256':hashlib.sha256(stdout).hexdigest(),'stderr_sha256':hashlib.sha256(stderr).hexdigest(),
 'outer_Bash_identity':'unknown-not-recorded','actual_Android_or_estimator_executed':False,'nativeRuntimeQualified':False,
 'evidence_limits':['Whole Bash timing must be separately recorded.','RSS high-water sum is supervisor plus maximum child, not global peak.','No full OS/stdlib/DSO attestation.','Retained failed instrumentation is audited; no APK, guest or hardware rerun.']}
(OUT/'proof.json').write_text(json.dumps(proof,indent=2)+'\n');print(stdout.decode());print(stderr.decode());print(json.dumps({'status':proof['status'],'exit':child.returncode,'elapsed':elapsed,'group_absent':absent}))
raise SystemExit(0 if passed else 1)
