# SPDX-License-Identifier: MIT
"""Source-ordered fixed GNU601 execution, independently bounded I/O and cleanup.

No GT path, scorer or policy is invoked. Complete witness qualification is a
separate sealed-file analysis; a zero native exit alone does not qualify poses.
"""
import time
START=time.monotonic()
import argparse,hashlib,json,os,resource,subprocess,sys,types
from pathlib import Path
H=Path(__file__).resolve().parent
OWNER=Path('/workspace/scratch/indoor-runtime/experiments/learned-revisit-ambiguity-support/execution-watchdog-v4/run_actual.py')
OWNER_SHA='32f031f6c13aa05fae0b1ae6c2b9f53e9c1b1a8dc34a7f9a91bbbf5cf81107d8'
M=1024**2

def observed_completion(start,observed,cap):
 if not 0<=observed-start<cap:raise ValueError('consumer-completion-observed-at-or-after-deadline')
 return observed-start

def identity(path):
 p=Path(path);d=hashlib.sha256();count=0
 with p.open('rb')as f:
  for b in iter(lambda:f.read(M),b''):d.update(b);count+=len(b)
 return {'bytes':count,'sha256':d.hexdigest(),'realpath':str(p.resolve())}

def verify(path,pin):
 if identity(path)!={k:pin[k]for k in ['bytes','sha256','realpath']}:raise ValueError('actual-consumed-input-drift:'+str(path))

def read(pin,cap=4*M):
 p=Path(pin['path'])
 if p.stat().st_size>cap:raise ValueError('bounded-metadata')
 b=p.read_bytes()
 if len(b)!=pin['bytes']or hashlib.sha256(b).hexdigest()!=pin['sha256']or str(p.resolve())!=pin['realpath']:raise ValueError('same-byte-metadata-admission')
 return json.loads(b)

def load(a):
 b=Path(a.plan).read_bytes()
 if hashlib.sha256(b).hexdigest()!=a.sha256:raise ValueError('externally-pinned-runtime-plan')
 p=json.loads(b)
 if p['schema']!='walkthu-GNU-v2-fixed601-runtime-plan/v1' or p['frames']!=601:raise ValueError('fixed-runtime-schema')
 if identity(__file__)!=p['entry_pin']:raise ValueError('entry-source-drift')
 return p

def worker(a,p):
 out=Path(p['output']);r={'schema':'walkthu-GNU-v2-fixed601-runtime-worker/v1','status':'pending','child_exit':1,'source_unchanged':False,'actual_consumer_exit':None,'actual_consumer_pid':None,'frames':0,'GTRead':False,'policyExecuted':False,'sourcePacedTimingQualified':False,'nativeQualified':False,'physicalAccuracy':None}
 def save():
  with(out/'worker.json').open('w')as f:json.dump(r,f,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
 save()
 try:
  for path,pin in p['pins'].items():verify(path,pin)
  build=read(p['build_receipt'],32*M);outer=read(p['build_outer']);tool=read(p['build_tool'])
  if build['status']!='passed' or not build['source_pre_guard']or not build['source_post_guard']or build['ELF']!={k:p['elf'][k]for k in ['bytes','sha256','realpath']}:raise ValueError('actual-successful-build-required')
  if outer['job_passed']is not True or outer['job_exit']!=0 or outer['inner_receipt_verified']is not True or outer['job_cleanup']['remaining']:raise ValueError('successful-owned-build-required')
  actual=tool['build']
  if actual['actual_tool_exit']!=0 or actual['actual_inner_exit']!=0 or actual['status']!=p['expected_build_tool_status'] or actual['final_owned'] or actual['job_cleanup_initial'] or actual['publication_cleanup_initial']:raise ValueError('actual-build-terminal-required')
  fixture=read(p['case']);frames=fixture['frames']
  if fixture['schema']!='walkthu-native-core-case/v1'or len(frames)!=601:raise ValueError('fixed601-input')
  files={}
  def add(pin,cap):
   if not set(pin)=={'path','bytes','sha256'}or pin['bytes']>cap or not Path(pin['path']).is_absolute():raise ValueError('sealed-case-file-pin')
   expected={**pin,'realpath':str(Path(pin['path']).resolve())};verify(pin['path'],expected)
   old=files.setdefault(pin['path'],expected)
   if old!=expected:raise ValueError('conflicting-input-alias')
  add(fixture['derivation']['evidence'],p['derivation_document_cap_bytes'])
  evidence=fixture['derivation']['evidence'];doc=read({**evidence,'realpath':str(Path(evidence['path']).resolve())},p['derivation_document_cap_bytes'])
  if not isinstance(doc,dict)or doc.get('schema')!=p['derivation_metadata_schema']:raise ValueError('actual-derivation-metadata-schema')
  r['derivation_metadata_schema_verified']=doc['schema']
  for pin in fixture['model'].values():add(pin,65536)
  for i,f in enumerate(frames):
   if f['ordinal']!=i or f['width']!=320 or f['height']!=240 or f['row_stride']!=320 or f['source_valid']is not True or f['gray']['bytes']!=76800:raise ValueError('unchanged601-packed-case')
   add(f['gray'],76800)
  r.update(input_files=len(files),input_file_bytes=sum(v['bytes']for v in files.values()),input_preverified=True,input_pin_manifest_sha256=hashlib.sha256(json.dumps(files,sort_keys=True,separators=(',',':')).encode()).hexdigest(),ELF={k:p['elf'][k]for k in ['bytes','sha256','realpath']},input_case_sha256=p['case']['sha256']);save()
  private=out/'private-models';private.mkdir(mode=0o700)
  argv=[p['elf']['path'],p['case']['path'],p['case']['sha256'],str(private)]
  r['consumer_argv']=argv;r['consumer_execution']='invocation-pending';save()
  with(out/'protocol.jsonl').open('xb')as protocol,(out/'diagnostics.txt').open('xb')as log:
   launched=time.monotonic();r.update(consumer_launch_monotonic_s=launched,consumer_wait_returned=False);save()
   child=subprocess.Popen(argv,stdout=protocol,stderr=log,cwd=out,env=dict(os.environ));r.update(actual_consumer_pid=child.pid,consumer_execution='actual-process-started');save()
   try:
    code=child.wait(timeout=p['consumer_cap_s']);r['consumer_wait_returned']=True
   finally:
    observed=time.monotonic();r.update(consumer_wait_observed_monotonic_s=observed,consumer_observed_wall_s=observed-launched,consumer_completion_within_declared_phase=(r['consumer_wait_returned']and observed-launched<p['consumer_cap_s']))
    if child.poll()is not None:r['actual_consumer_exit']=child.returncode
    save()
   observed_completion(launched,observed,p['consumer_cap_s'])
   os.fsync(protocol.fileno());os.fsync(log.fileno())
  if code!=0:raise ValueError('actual-native-consumer-failed')
  # Shape/count is not the independent per-frame proof. That proof occurs only
  # after actual exit, cleanup, hashes and source seals have been independently
  # observed by the caller. No raw response body is published here.
  counts={};rows=0;footer=False
  with(out/'protocol.jsonl').open('rb')as f:
   while True:
    line=f.readline(8*M+1)
    if not line:break
    if len(line)>8*M or not line.endswith(b'\n'):raise ValueError('bounded-complete-protocol-line')
    v=json.loads(line);rows+=1
    if v.get('protocol')!='walkthu-gnu-native-frontend-v2-consumer/v1':raise ValueError('actual-v2-protocol')
    action=v.get('action')
    if action:
     if v.get('abi_code')!=0:raise ValueError('actual-ABI-failure')
     counts[action]=counts.get(action,0)+1
    elif rows==1:
     if v.get('input_case_sha256')!=p['case']['sha256']or v.get('expected_frames')!=601:raise ValueError('actual-case-header')
    else:
     if v.get('status')!='completed-ABI-calls-only'or v.get('submitted_frames')!=601:raise ValueError('actual601-footer')
     footer=True
  if counts!={'create':1,'creation':1,'submit':601,'pump':601,'close':1}or rows!=1207 or not footer:raise ValueError('all601-actual-call-denominators')
  for path,pin in files.items():verify(path,pin)
  for path,pin in p['pins'].items():verify(path,pin)
  load(a)
  r.update(status='passed',child_exit=0,source_unchanged=True,frames=601,actual_protocol_rows=rows,actual_ABI_actions=counts,protocol=identity(out/'protocol.jsonl'),diagnostics=identity(out/'diagnostics.txt'),input_postverified=True,qualification='pending-independent-all601-witness-policy-proof-and-outer-terminal')
 except BaseException as e:r.update(status='failed',error_type=type(e).__name__,error=str(e)[:350])
 save();print(json.dumps({'receipt':str(out/'worker.json'),'sha256':identity(out/'worker.json')['sha256']}),flush=True);return r['child_exit']

def main():
 q=argparse.ArgumentParser();q.add_argument('--execute',action='store_true');q.add_argument('--plan',required=True);q.add_argument('--sha256',required=True);q.add_argument('--other-growth-bytes',type=int,required=True);q.add_argument('--reserve-basis',required=True);q.add_argument('--worker',action='store_true');a=q.parse_args()
 if not a.execute or a.other_growth_bytes<0 or not 1<=len(a.reserve_basis)<=256:raise ValueError('explicit-runtime-admission')
 p=load(a)
 if a.worker:return worker(a,p)
 raw=OWNER.read_bytes()
 if hashlib.sha256(raw).hexdigest()!=OWNER_SHA:raise ValueError('exact-qualified-owner')
 owner=types.ModuleType('GNU601_runtime_owner');owner.__file__=str(OWNER);exec(compile(raw,str(OWNER),'exec'),owner.__dict__)
 hard=resource.getrlimit(resource.RLIMIT_AS)[1]
 if hard!=resource.RLIM_INFINITY and hard<2*1024**3:raise ValueError('inherited-AS-prevents-declared-native-child-limit')
 resource.setrlimit(resource.RLIMIT_AS,(512*M,2*1024**3))
 def limits():
  os.sched_setaffinity(0,{3});resource.setrlimit(resource.RLIMIT_AS,(2*1024**3,2*1024**3));resource.setrlimit(resource.RLIMIT_FSIZE,(128*M,128*M));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
 owner.child_limits=limits
 anchor='root.mkdir(exist_ok=True)'
 if owner.BOOTSTRAP.count(anchor)!=1:raise ValueError('qualified-bootstrap-anchor')
 owner.BOOTSTRAP=owner.BOOTSTRAP.replace(anchor,'root.mkdir(parents=True,exist_ok=True)')
 out=Path(p['output'])
 if out.exists()or any(v.is_symlink()for v in out.parents):raise ValueError('fresh-exact-runtime-output')
 for k in ['NODE_OPTIONS','NODE_PATH','PYTHONPATH','PYTHONHOME','LD_PRELOAD','LD_LIBRARY_PATH','TMPDIR']:os.environ.pop(k,None)
 os.environ.update(LANG='C.UTF-8',LC_ALL='C.UTF-8',PATH='/usr/bin:/bin',PYTHONDONTWRITEBYTECODE='1')
 def probe(_):
  stat=dict(line.split()for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());events=dict(line.split()for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
  def free(path):s=os.statvfs(path);return s.f_bavail*s.f_frsize
  fsfree=free(out if out.exists()else out.parent)
  if not out.exists()and fsfree<p['output_cap_bytes']+160*M:raise ValueError('192MiB-output-plus128reserve-plus32margin')
  if out.exists():
   files=[v for v in out.rglob('*')if v.is_file()or v.is_symlink()]
   if any(v.is_symlink()or v.stat().st_size>=128*M for v in files)or sum(v.stat().st_size for v in files)>=p['output_cap_bytes']:raise ValueError('actual-runtime-output-cap')
  used=sum(int(stat[k])for k in ['anon','shmem','kernel'])
  return {'forecast':used+p['forecast_bytes']+a.other_growth_bytes,'anon_shmem_kernel':used,'own_stage_forecast_bytes':p['forecast_bytes'],'other_growth_bytes':a.other_growth_bytes,'reserve_basis':a.reserve_basis,'oom':int(events['oom']),'oom_kill':int(events['oom_kill']),'tmp_free':free('/tmp'),'source_free':free(H),'output_free':fsfree if out.exists()else None}
 argv=[sys.executable,'-B',str(H/'run.py'),'--execute','--plan',str(Path(a.plan).absolute()),'--sha256',a.sha256,'--other-growth-bytes',str(a.other_growth_bytes),'--reserve-basis',a.reserve_basis,'--worker']
 result=owner.supervise(argv,out/'owner',a.sha256,started=START,budgets=(260,20,15,5),probe=probe)
 os.set_blocking(sys.stdout.fileno(),False);b=(json.dumps(result,sort_keys=True)+'\n').encode()
 try:
  if len(b)>8192 or os.write(sys.stdout.fileno(),b)!=len(b):return 1
 except(BlockingIOError,BrokenPipeError):return 1
 return 0 if result['status']=='passed'and time.monotonic()-START<300 else 1
if __name__=='__main__':raise SystemExit(main())
