"""MIT. Bounded existing-module causal debug replay, not an app health/default change."""
from pathlib import Path
import argparse,ctypes,hashlib,json,math,os,resource,signal,subprocess,time,uuid
HERE=Path(__file__).resolve().parent
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def children():
 out=[]
 for p in Path('/proc').iterdir():
  if not p.name.isdecimal():continue
  try:
   s=dict(x.split(':',1)for x in(p/'status').read_text().splitlines()if':'in x)
   if int(s['PPid'])==os.getpid():out.append(int(p.name))
  except(FileNotFoundError,ProcessLookupError):pass
 return out
def reap():
 while True:
  try:
   if not os.waitpid(-1,os.WNOHANG)[0]:return
  except ChildProcessError:return
def cleanup(p):
 if p is not None and p.poll()is None:
  try:os.killpg(p.pid,signal.SIGTERM);p.wait(timeout=1)
  except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);p.wait(timeout=1)
 reap()
 for pid in children():
  try:os.kill(pid,signal.SIGKILL)
  except ProcessLookupError:pass
 end=time.monotonic()+3
 while time.monotonic()<end:
  reap()
  if not children():return[]
  time.sleep(.02)
 return children()
def verify(plan):
 result={}
 for p in plan['sources']+[plan['node'],plan['module'],plan['host']]+[v for c in plan['cases'].values()for v in c.values()]:
  f=Path(p['path'])
  if f.is_symlink()or not f.is_file()or f.stat().st_size!=p['bytes']or sha(f)!=p['sha256']:raise ValueError('exact-source-input')
  result[str(f)]=p['sha256']
 return result
def main():
 start=time.monotonic();cli=argparse.ArgumentParser();cli.add_argument('--plan',default=str(HERE/'trace-plan.json'));cli.add_argument('--sha256',required=True);cli.add_argument('--output',required=True);args=cli.parse_args();folder=Path(args.output).resolve();allowed=Path('/tmp/walkthu-basalt-solver-health-external')
 if folder.parent!=allowed or folder.exists()or any(p.is_symlink()for p in[allowed,*allowed.parents]):raise ValueError('fresh-external-output')
 folder.mkdir(parents=True);r={'id':str(uuid.uuid4()),'status':'pending','passed':False,'whole_cap_s':600,'execution_cap_s':580,'expected_emissions':620,'steps':{k:{'status':'not-executed'}for k in ['controls','tracking240','exploratory480']},'source_changed':None,'ground_truth_read':False,'new_native_compile':False,'policy_changes':False};save=lambda:(folder/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');save();plan=None;child=None;current=None
 def interrupted(*_):raise InterruptedError('caller-interruption')
 def deadline(*_):raise TimeoutError('whole-execution-cap')
 def step(name,command,cap):
  nonlocal child,current
  current=name;row=r['steps'][name];row.update(status='pending',command=command);save();before=time.monotonic();remaining=580-(before-start)
  if remaining<=4:raise TimeoutError('no-stage-budget')
  if os.statvfs(folder).f_bavail*os.statvfs(folder).f_frsize<512*1024**2:raise ValueError('disk-reserve')
  with(folder/(name+'.txt')).open('x')as log:
   def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(64*1024**2,64*1024**2));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
   child=subprocess.Popen(command,cwd=HERE,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**os.environ,'OMP_NUM_THREADS':'1','OPENBLAS_NUM_THREADS':'1','PYTHONDONTWRITEBYTECODE':'1'});row['pid']=child.pid;save()
   try:row['exit_code']=child.wait(timeout=min(cap,remaining-4))
   except subprocess.TimeoutExpired:row['timed_out']=True
   finally:
    row['remaining_owned']=cleanup(child)
    try:os.killpg(child.pid,0);row['group_absent']=False
    except ProcessLookupError:row['group_absent']=True
    row['wall_s']=time.monotonic()-before;row['status']='passed'if row.get('exit_code')==0 and not row.get('timed_out')and not row['remaining_owned']and row['group_absent']else'failed';child=None;save()
  if row['status']!='passed':raise RuntimeError('step-failed')
 try:
  signal.signal(signal.SIGINT,interrupted);signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGALRM,deadline);signal.alarm(max(1,math.ceil(580-(time.monotonic()-start))))
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise RuntimeError('fresh-subreaper')
  if sha(args.plan)!=args.sha256:raise ValueError('caller-plan-pin')
  plan=json.loads(Path(args.plan).read_text());r['plan_sha256']=args.sha256;r['source_before']=verify(plan);r['actual_affinity']=sorted(os.sched_getaffinity(0));step('controls',[plan['node']['path'],'--test',str(HERE/'test_trace.mjs')],45)
  for method in ['tracking240','exploratory480']:
   step(method,[plan['node']['path'],'--max-old-space-size=512',str(HERE/'trace.mjs'),str(Path(args.plan).resolve()),method,str(folder/method)],240)
   report=json.loads((folder/method/'report.json').read_text());r['steps'][method]['summary']={k:report.get(k)for k in ['status','completed_frames','numerical_parity_matches','disposed','debug_config_sha256','source_tape_sha256']};save()
   if report['status']!='completed-debug-causal-prefix'or report['completed_frames']!=310 or report['numerical_parity_matches']!=310 or report.get('disposed')is not True:raise RuntimeError('actual-prefix-parity-retirement')
  r['passed']=True;r['status']='completed-existing659-debug-causal-test'
 except BaseException as e:
  r.update(status='failed',passed=False,error_type=type(e).__name__,failure_reason=str(e)if str(e)in['caller-interruption','whole-execution-cap','exact-source-input','caller-plan-pin','step-failed','actual-prefix-parity-retirement','fresh-subreaper','no-stage-budget','disk-reserve']else'unclassified-no-raw-payload')
 finally:
  signal.alarm(0);r['remaining_owned']=cleanup(child)
  try:
   if plan is None or time.monotonic()-start>=600:raise TimeoutError('postguard-cap')
   signal.alarm(max(1,math.ceil(600-(time.monotonic()-start))));
   if sha(args.plan)!=args.sha256:raise ValueError('caller-plan-changed')
   r['source_after']=verify(plan);r['source_unchanged']=r['source_before']==r['source_after']
   if not r['source_unchanged']:r.update(passed=False,status='failed')
  except BaseException as e:r.update(passed=False,status='failed',postguard_error=type(e).__name__)
  finally:signal.alarm(0)
  r['elapsed_s']=time.monotonic()-start;r['total_external_bytes']=sum(p.stat().st_size for p in folder.rglob('*')if p.is_file())
  if r['elapsed_s']>600 or r['remaining_owned']or r['total_external_bytes']>256*1024**2:r.update(passed=False,status='failed')
  save();r['post_publication_checkpoint_s']=time.monotonic()-start;save()
 print(json.dumps({'status':r['status'],'output':str(folder),'elapsed_s':r['elapsed_s']}));return 0 if r['passed']else 1
if __name__=='__main__':raise SystemExit(main())
