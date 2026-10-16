"""MIT. Actual authored-only generic context controls, bounded and source pinned."""
from pathlib import Path
import argparse,ctypes,hashlib,json,os,resource,signal,subprocess,sys,time
ROOT=Path('/workspace/scratch/indoor-basalt-original-native-profile')
sys.path.insert(0,str(ROOT/'experiments/basalt-solver-health/continuity'))
sys.path.insert(0,str(ROOT/'experiments/basalt-solver-health'))
from resource_watch import ResourceWatch
from run_trace import cleanup,children
def sha(p):
 h=hashlib.sha256()
 with Path(p).open('rb')as f:
  for b in iter(lambda:f.read(65536),b''):h.update(b)
 return h.hexdigest()
def main():
 start=time.monotonic();a=argparse.ArgumentParser();a.add_argument('--plan',type=Path,required=True);a.add_argument('--sha256',required=True);args=a.parse_args()
 if sha(args.plan)!=args.sha256:raise ValueError('caller-plan')
 plan=json.loads(args.plan.read_text());folder=Path(plan['output'])
 if folder.exists()or folder.parent!=Path('/tmp/walkthu-basalt-generic-context-external'):raise ValueError('fresh-output')
 folder.mkdir();r={'status':'pending','passed':False,'whole_cap_s':30,'execution_cap_s':20,'steps':{},'actual_affinity':sorted(os.sched_getaffinity(0)),'plan_sha256':args.sha256,'input_checkpoint_sha256':plan['input_checkpoint_sha256'],'numerical_estimator_run':False,'generic_registry_admitted':False};save=lambda:(folder/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');child=None;watch=ResourceWatch(folder);save()
 def verify():
  if sha(args.plan)!=args.sha256:raise ValueError('plan-drift')
  actual={}
  for item in plan['inputs']:
   p=Path(item['path'])
   if not p.is_file()or p.stat().st_size!=item['bytes']or sha(p)!=item['sha256']:raise ValueError('source-or-tool-drift')
   actual[str(p)]=item['sha256']
  return actual
 def interrupted(*_):raise InterruptedError('caller-interrupted')
 def deadline(*_):raise TimeoutError('execution20')
 try:
  signal.signal(signal.SIGINT,interrupted);signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGALRM,deadline);signal.alarm(20)
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-subreaper')
  r['source_before']=verify();watch.sample('preflight');save()
  for step in plan['commands']:
   name=step['name'];row=r['steps'][name]={'status':'pending','command':step['command']};save();before=time.monotonic()
   with(folder/(name+'.txt')).open('x')as log:
    def limits():resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_FSIZE,(16*1024**2,16*1024**2))
    env={k:v for k,v in os.environ.items()if k not in ['NODE_OPTIONS','NODE_PATH','LD_PRELOAD']}
    child=subprocess.Popen(step['command'],cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**env,'PYTHONDONTWRITEBYTECODE':'1'})
    row['pid']=child.pid;save()
    try:
     while True:
      watch.sample(name)
      if sum(p.stat().st_size for p in folder.rglob('*')if p.is_file())>32*1024**2:raise ValueError('output-cap')
      try:row['exit_code']=child.wait(timeout=.5);break
      except subprocess.TimeoutExpired:pass
    finally:
     row['remaining_owned']=cleanup(child)
     try:os.killpg(child.pid,0);row['group_absent']=False
     except ProcessLookupError:row['group_absent']=True
     row['wall_s']=time.monotonic()-before;row['status']='passed'if row.get('exit_code')==0 and row['remaining_owned']==[]and row['group_absent']else'failed';child=None;save()
    if row['status']!='passed':raise ValueError('step-failed')
  r['source_after']=verify();r['source_unchanged']=r['source_after']==r['source_before'];watch.sample('terminal');r.update(status='completed-authored-generic-controls',passed=r['source_unchanged'])
 except BaseException as e:r.update(status='failed',passed=False,error_type=type(e).__name__,failure_reason=str(e)if len(str(e))<100 else'external-details-only')
 finally:
  signal.alarm(0);r['remaining_owned']=cleanup(child);r['resource_guard']=watch.summary
  try:r['source_after']=verify();r['source_unchanged']=r['source_after']==r.get('source_before')
  except BaseException as e:r.update(status='failed',passed=False,postguard_error=type(e).__name__)
  r['elapsed_s']=time.monotonic()-start
  if r['elapsed_s']>=30 or r['remaining_owned']or not r.get('source_unchanged'):r.update(status='failed',passed=False)
  save();r['post_publication_checkpoint_s']=time.monotonic()-start;save()
 print(json.dumps({'status':r['status'],'passed':r['passed'],'elapsed_s':r['elapsed_s'],'output':str(folder)}));return 0 if r['passed']else 1
if __name__=='__main__':raise SystemExit(main())
