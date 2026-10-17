import time
START=time.monotonic()
import ast,hashlib,json,os,resource,signal,subprocess,sys,uuid
from pathlib import Path
resource.setrlimit(resource.RLIMIT_AS,(128*1024**2,128*1024**2));resource.setrlimit(resource.RLIMIT_FSIZE,(8*1024**2,8*1024**2));resource.setrlimit(resource.RLIMIT_CPU,(16,16));resource.setrlimit(resource.RLIMIT_CORE,(0,0));os.sched_setaffinity(0,{3})
planpath=Path('/tmp/walkthu-v2-service-scope-plan-98750525.json');pb=planpath.read_bytes();assert hashlib.sha256(pb).hexdigest()=='d5e141453c9695bef5e698355d935c579be1bf2ef38e0710fbd85c96e0add079';p=json.loads(pb)
out=Path('/tmp/walkthu-v2-service-scope-'+uuid.uuid4().hex);out.mkdir(mode=0o700)
M=1024**2
r={'schema':'walkthu-Level2-authored-controls-actual/v1','status':'failed','plan_sha256':hashlib.sha256(pb).hexdigest(),'source_commit':p['source_commit'],'output':str(out),'source_pre_held':False,'source_post_held':False,'samples':[],'runtime_or_builder_or_SDK_or_genuine_Level1_execution':False,'helper_controls_expected':1,'AST_checks':[],'command':None,'actual_exit':None,'group_absent':None,'python':{'executable':sys.executable,'realpath':str(Path(sys.executable).resolve()),'version':sys.version,'dynamic_DSO_closure':'UNKNOWN/not-qualified'}}
child=None;group=None;baseline=None

def sample(work=True):
 global baseline
 st=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());ev=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines());oom={k:int(ev[k])for k in ('oom','oom_kill','oom_group_kill')}
 free={x:os.statvfs(x).f_bavail*os.statvfs(x).f_frsize for x in ('/tmp','/workspace')};used=sum(int(st[k])for k in ('anon','shmem','kernel'))
 v={'elapsed_s':time.monotonic()-START,'conservative_bytes':used,'oom':oom,'free':free};r['samples'].append(v)
 if baseline is None:baseline=oom
 if any(oom.values())or oom!=baseline or used+128*M>=15*1024**3 or free['/tmp']<512*M or free['/workspace']<128*M:raise ValueError('resource-admission-or-live-guard')
 if time.monotonic()-START>=(16 if work else 20):raise TimeoutError('original-work-or-whole-cap')

def sources():
 for path,pin in p['pins'].items():
  b=Path(path).read_bytes();assert len(b)==pin['bytes']and hashlib.sha256(b).hexdigest()==pin['sha256'],path
 assert planpath.read_bytes()==pb

def save():
 (out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
try:
 sample();sources();r['source_pre_held']=True
 for path in p['pins']:
  if path.endswith('.py'):
   ast.parse(Path(path).read_bytes(),filename=path);r['AST_checks'].append(path)
 cwd='/workspace/scratch/indoor-final-gate-v12/experiments/native-basalt-v2-service-smoke';argv=[sys.executable,'-B','-m','unittest','-v','test_level1.RefusalControls.test_explicit_direct_and_whole_scopes_cannot_substitute'];r['command']=argv
 at=time.monotonic()
 with(out/'controls.log').open('xb')as log:
  child=subprocess.Popen(argv,cwd=cwd,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'});group=child.pid;r['child_pid']=child.pid
  while True:
   try:r['actual_exit']=child.wait(timeout=.5);break
   except subprocess.TimeoutExpired:sample()
 r['test_wall_s']=time.monotonic()-at
 sources();r['source_post_held']=True;sample()
 assert r['actual_exit']==0
 r['status']='passed'
except BaseException as e:r.update(error_type=type(e).__name__,error=str(e)[:300])
finally:
 if child is not None and child.poll()is None:
  for sig in (signal.SIGTERM,signal.SIGKILL):
   try:os.killpg(group,sig)
   except ProcessLookupError:pass
   try:child.wait(timeout=.5)
   except subprocess.TimeoutExpired:pass
 if group:
  try:os.killpg(group,0);r['group_absent']=False
  except ProcessLookupError:r['group_absent']=True
  except OSError:r['group_absent']='UNKNOWN'
 if r['group_absent']is not True:r['status']='failed'
 try:sources();sample(False)
 except BaseException as e:r.update(status='failed',final_error=type(e).__name__+':'+str(e)[:100])
 r['elapsed_before_receipt_s']=time.monotonic()-START;save()
try:
 sample(False);os.set_blocking(1,False);body=(json.dumps({'status':r['status'],'receipt':str(out/'receipt.json'),'receipt_sha256':hashlib.sha256((out/'receipt.json').read_bytes()).hexdigest(),'elapsed_s':time.monotonic()-START,'actual_exit':r['actual_exit'],'group_absent':r['group_absent']})+'\n').encode();assert len(body)<8192 and os.write(1,body)==len(body);sample(False)
except BaseException:sys.exit(1)
sys.exit(0 if r['status']=='passed'else 1)
