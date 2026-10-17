# SPDX-License-Identifier: MIT
"""Single GNU consumer metadata-cap repair, independently bounded I/O and cleanup.

No estimator, GT, scorer or policy is executed. Only one consumerTU compiles;
21 exact completed GNU objects are reused and the resulting ELF stays unrun.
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
 if p['schema']!='walkthu-GNU-v2-single-consumer-cap-build-plan/v1':raise ValueError('fixed-runtime-schema')
 if identity(__file__)!=p['entry_pin']:raise ValueError('entry-source-drift')
 return p

def worker(a,p):
 out=Path(p['output']);r={'schema':'walkthu-GNU-consumer-cap-owned-worker/v1','status':'pending','child_exit':1,'source_unchanged':False,'compiler_execution':'not-invoked','estimator_execution':False}
 def save():(out/'worker.json').write_text(json.dumps(r,indent=2)+'\n')
 save()
 try:
  for path,pin in p['pins'].items():verify(path,pin)
  from worker import build
  r['compiler_execution']='build-invoked-outcome-unknown';save()
  try:r['build']=build(p,out)
  finally:
   ep=out/'build-evidence.json'
   if ep.exists():
    ev=json.loads(ep.read_bytes());r['recorded_compiler_commands']=ev['commands'];r['compiler_execution']='actual-command-recorded'if ev['commands']else'no-command-recorded'
  for path,pin in p['pins'].items():verify(path,pin)
  load(a);r.update(status='passed',child_exit=0,source_unchanged=True)
 except BaseException as e:r.update(status='failed',error_type=type(e).__name__,error=str(e)[:350])
 save();print(json.dumps({'receipt':str(out/'worker.json'),'sha256':identity(out/'worker.json')['sha256']}),flush=True);return r['child_exit']

def clean_compiler_environment():
 keys=['NODE_OPTIONS','NODE_PATH','PYTHONPATH','PYTHONHOME','LD_PRELOAD','LD_LIBRARY_PATH','TMPDIR','CPATH','CPLUS_INCLUDE_PATH','C_INCLUDE_PATH','LIBRARY_PATH','COMPILER_PATH','GCC_EXEC_PREFIX','GCC_SPECS']
 removed=[k for k in keys if k in os.environ]
 for k in keys:os.environ.pop(k,None)
 return removed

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
  os.sched_setaffinity(0,{3});resource.setrlimit(resource.RLIMIT_AS,(2*1024**3,2*1024**3));resource.setrlimit(resource.RLIMIT_FSIZE,(64*M,64*M));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
 owner.child_limits=limits
 anchor='root.mkdir(exist_ok=True)'
 if owner.BOOTSTRAP.count(anchor)!=1:raise ValueError('qualified-bootstrap-anchor')
 owner.BOOTSTRAP=owner.BOOTSTRAP.replace(anchor,'root.mkdir(parents=True,exist_ok=True)')
 out=Path(p['output'])
 if out.exists()or any(v.is_symlink()for v in out.parents):raise ValueError('fresh-exact-runtime-output')
 removed=clean_compiler_environment()
 os.environ.update(LANG='C.UTF-8',LC_ALL='C.UTF-8',PATH='/usr/bin:/bin',PYTHONDONTWRITEBYTECODE='1')
 def probe(_):
  stat=dict(line.split()for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());events=dict(line.split()for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
  def free(path):s=os.statvfs(path);return s.f_bavail*s.f_frsize
  fsfree=free(out if out.exists()else out.parent)
  if not out.exists()and fsfree<p['output_cap_bytes']+160*M:raise ValueError('192MiB-output-plus128reserve-plus32margin')
  if out.exists():
   files=[v for v in out.rglob('*')if v.is_file()or v.is_symlink()]
   if any(v.is_symlink()or v.stat().st_size>=64*M for v in files)or sum(v.stat().st_size for v in files)>=p['output_cap_bytes']:raise ValueError('actual-runtime-output-cap')
  used=sum(int(stat[k])for k in ['anon','shmem','kernel'])
  return {'forecast':used+p['forecast_bytes']+a.other_growth_bytes,'anon_shmem_kernel':used,'own_stage_forecast_bytes':p['forecast_bytes'],'other_growth_bytes':a.other_growth_bytes,'reserve_basis':a.reserve_basis,'oom':int(events['oom']),'oom_kill':int(events['oom_kill']),'tmp_free':free('/tmp'),'source_free':free(H),'output_free':fsfree if out.exists()else None}
 argv=[sys.executable,'-B',str(H/'run.py'),'--execute','--plan',str(Path(a.plan).absolute()),'--sha256',a.sha256,'--other-growth-bytes',str(a.other_growth_bytes),'--reserve-basis',a.reserve_basis,'--worker']
 result=owner.supervise(argv,out/'owner',a.sha256,started=START,budgets=(145,15,15,5),probe=probe)
 result['removed_ambient_variable_names']=removed
 os.set_blocking(sys.stdout.fileno(),False);b=(json.dumps(result,sort_keys=True)+'\n').encode()
 try:
  if len(b)>8192 or os.write(sys.stdout.fileno(),b)!=len(b):return 1
 except(BlockingIOError,BrokenPipeError):return 1
 return 0 if result['status']=='passed'and time.monotonic()-START<180 else 1
if __name__=='__main__':raise SystemExit(main())
