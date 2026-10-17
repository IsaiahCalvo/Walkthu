"""MIT. One released direct API compile; no Gradle, download, sensor or test execution."""
import time
START=time.monotonic()
import argparse,hashlib,json,os,resource,signal,subprocess,sys,types,zipfile
from pathlib import Path
HERE=Path(__file__).resolve().parent

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--plan-sha256',required=True);ap.add_argument('--admission',type=Path,required=True);ap.add_argument('--admission-sha256',required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args()
 plan=None;watch=None;reaper=None;child=None;group=None;cap=300
 r={'schema':'retained-imu32-actual-API-result/v1','status':'pending','androidExecuted':False,'sensorExecuted':False,'estimatorExecuted':False,'nativeQualified':False,'downloadBytes':0}
 def whole():
  if time.monotonic()-START>=cap:raise TimeoutError('inclusive300s-cap')
 def sample(stage,force=False):
  whole()
  if watch and(force or watch.last_time is None or time.monotonic()-watch.last_time>=.5):watch.sample(stage)
 def sha(p):
  h=hashlib.sha256()
  with Path(p).open('rb')as f:
   for b in iter(lambda:f.read(1024**2),b''):sample('hashing');h.update(b)
  return h.hexdigest()
 def check(x):
  p=Path(x['path'])
  if str(p.resolve())!=x['realpath']or p.stat().st_size!=x['bytes']or sha(p)!=x['sha256']:raise ValueError('exact-input-drift:'+str(p))
 def verify():
  if sha(HERE/'plan.json')!=a.plan_sha256:raise ValueError('plan-drift')
  for x in plan['inputs']:check(x)
 def disk():
  total=sum(p.stat().st_size for p in a.output.rglob('*')if p.is_file())
  if total>32*1024**2:raise ValueError('output32MiB-cap')
  return total
 def save():
  r['elapsed_s_lower_bound']=time.monotonic()-START
  with(a.output/'receipt.json').open('w')as f:json.dump(r,f,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
 def absent():
  if group is None:return True
  try:os.killpg(group,0);return False
  except ProcessLookupError:return True
 def interrupted(*_):raise InterruptedError('owned-API-interruption')
 # A root release must bind both the exact method and prospective other growth.
 raw=(HERE/'plan.json').read_bytes()
 if hashlib.sha256(raw).hexdigest()!=a.plan_sha256:raise ValueError('reviewed-plan')
 plan=json.loads(raw);ad=a.admission.read_bytes()
 if hashlib.sha256(ad).hexdigest()!=a.admission_sha256:raise ValueError('root-release-bytes')
 release=json.loads(ad)
 if release.get('released')is not True or release.get('plan_sha256')!=a.plan_sha256:raise ValueError('separate-root-lease-required')
 future=release.get('other_future_growth_bytes')
 if type(future)is not int or future<0:raise ValueError('explicit-other-growth')
 if a.output.parent!=Path('/tmp')or not a.output.name.startswith('walkthu-retained-imu32-api-')or a.output.exists()or a.output.is_symlink():raise ValueError('fresh-owned-tmp-output')
 a.output.mkdir(mode=0o700);save()
 try:
  signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted);os.sched_setaffinity(0,set(plan['cpu']))
  if str(Path(sys.executable).resolve())!=plan['python']['realpath']:raise ValueError('exact-interpreter')
  check(plan['python'])
  def load(name,pin):
   check(pin);m=types.ModuleType(name);exec(compile(Path(pin['path']).read_bytes(),pin['path'],'exec'),m.__dict__);return m
  # Verify helper bytes before importing their code. The clock already includes all loading.
  resources=load('retained_API_resources',plan['resource_helper']);watch=resources.ResourceWatch(a.output/'resources.jsonl')
  initial=watch.sample('fresh-admission')
  if any(initial['oom'].values())or initial['conservative']+plan['owned_reservation_bytes']+future>=15*1024**3:raise ValueError('fresh-combined-memory-or-OOM')
  reaper=load('retained_API_children',plan['reaper']);r['ownership']=reaper.enable_subreaper()
  if reaper.children():raise ValueError('preexisting-direct-children')
  verify();r['source_pre_guard']=True
  r['actual_API_class_presence']=[]
  for item in plan['API_class_presence']:
   with zipfile.ZipFile(item['path'])as z:
    if any(name not in z.namelist()for name in item['required']):raise ValueError('real-API-class-absent')
   r['actual_API_class_presence'].append(item)
  argv=[v.replace('{output}',str(a.output))for v in plan['command']['argv']]
  r['command']={'argv':argv,'status':'launch-attempted','cap_s':240};save();began=time.monotonic()
  def limits():resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_FSIZE,(16*1024**2,16*1024**2))
  with(a.output/'compiler.log').open('xb')as f:
   child=subprocess.Popen(argv,cwd=plan['source_root'],stdin=subprocess.DEVNULL,stdout=f,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','PYTHONDONTWRITEBYTECODE':'1'})
   group=child.pid;r['command']['pid']=group;save()
   while child.poll()is None:
    sample('actual-Kotlin-API');disk()
    if time.monotonic()-began>=240 or time.monotonic()-START>=270:raise TimeoutError('compile240s-or-work270s')
    time.sleep(.5)
   r['command'].update(status='exited',exit_code=child.returncode,wall_s=time.monotonic()-began)
  if child.returncode!=0:raise RuntimeError('actual-Kotlin-API-failed')
  child.wait();child=None;r['command']['group_absent']=absent()
  if not r['command']['group_absent']:raise RuntimeError('compiler-descendant-group-present')
  r['classes']={str(p.relative_to(a.output)):sha(p)for p in(a.output/'classes').rglob('*.class')}
  if not all(x in r['classes']for x in plan['required_output_classes']):raise ValueError('required-current-production-class-absent')
  r['compiler_log_sha256']=sha(a.output/'compiler.log');verify();r['source_post_guard']=True;r['status']='passed'
 except BaseException as e:r.update(status='failed',error={'type':type(e).__name__,'reason':str(e)[:600]})
 finally:
  signal.signal(signal.SIGTERM,signal.SIG_IGN)
  if child or not absent():
   for sig in [signal.SIGTERM,signal.SIGKILL]:
    if group is not None:
     try:os.killpg(group,sig)
     except ProcessLookupError:pass
    if child:
     try:child.wait(timeout=2)
     except subprocess.TimeoutExpired:pass
   if child and child.poll()is None:r['status']='failed'
  try:r['cleanup']=reaper.cleanup_adopted()if reaper else {'remaining_owned_children':None}
  except BaseException as e:r['cleanup']={'remaining_owned_children':None,'error':type(e).__name__}
  r['group_absent']=absent()
  if r['cleanup']['remaining_owned_children']is None or r['cleanup']['remaining_owned_children']or not r['group_absent']:r['status']='failed'
  try:sample('post-cleanup',True);r['output_bytes_lower_bound']=disk()
  except BaseException as e:r.update(status='failed',final_guard_error=type(e).__name__)
  r['plan_sha256']=a.plan_sha256;r['admission_sha256']=a.admission_sha256
  try:save();sample('post-receipt',True);disk()
  except BaseException:return 1
 try:
  terminal={'schema':'retained-imu32-API-terminal/v1','status':r['status'],'receipt_sha256':sha(a.output/'receipt.json'),'post_receipt_s_lower_bound':time.monotonic()-START,'actual_exit0_and_outer_whole_required':True,'group_absent':absent(),'remaining_owned_children':sorted(reaper.children())if reaper else None}
  with(a.output/'terminal.json').open('x')as f:json.dump(terminal,f,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
  sample('post-terminal',True);disk()
  print(json.dumps({'status':r['status'],'terminal_sha256':sha(a.output/'terminal.json'),'post_terminal_s_lower_bound':time.monotonic()-START,'actual_exit0_required':True}),flush=True)
  sample('post-stdout',True);disk()
  if watch:watch.close()
  whole()
 except BaseException:return 1
 return 0 if r['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
