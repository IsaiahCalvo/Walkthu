"""MIT. Serial bounded generic-native controls and one actual authored smoke."""
from pathlib import Path
import argparse,ctypes,hashlib,json,os,resource,signal,subprocess,sys,time
HERE=Path(__file__).resolve().parent
HELPERS=Path('/workspace/scratch/indoor-basalt-original-native-profile/experiments/basalt-solver-health')
sys.path.insert(0,str(HELPERS));sys.path.insert(0,str(HELPERS/'continuity'))
from run_trace import cleanup,children
from resource_watch import ResourceWatch
BASE=Path('/tmp/walkthu-basalt-generic-native-worker-external')
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def main():
 start=time.monotonic();c=argparse.ArgumentParser();c.add_argument('--plan',type=Path,required=True);c.add_argument('--sha256',required=True);c.add_argument('--output',type=Path,required=True);a=c.parse_args();out=a.output
 if not out.is_absolute()or out.parent!=BASE or out.exists()or any(x.is_symlink()for x in [BASE,*BASE.parents]):raise ValueError('fresh-owned-output')
 out.mkdir();r={'status':'pending','passed':False,'whole_cap_s':180,'execution_cap_s':160,'steps':{n:{'status':'not-executed'}for n in ['source-controls','native-controls','actual-smoke']},'native_qualified':False,'physical_accuracy':None,'acquired_samples':0};child=None;plan=None;watch=None
 def save():(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
 def verify():
  if sha(a.plan)!=a.sha256:raise ValueError('caller-plan-drift')
  values={}
  for item in plan['inputs']:
   p=Path(item['path'])
   if not p.is_file()or p.is_symlink()or p.stat().st_size!=item['bytes']or sha(p)!=item['sha256']:raise ValueError('source-tool-module-input-drift')
   values[str(p)]=item['sha256']
  for name,target in plan['aliases'].items():
   if str(Path(name).resolve())!=target:raise ValueError('guarded-alias-drift')
  return values
 def output_bytes():
  total=0;count=0
  for p in out.rglob('*'):
   if p.is_symlink():raise ValueError('output-symlink')
   if p.is_file():total+=p.stat().st_size;count+=1
  if total>16*1024**2 or count>32:raise ValueError('output-cap')
  return total
 def interrupted(*_):raise InterruptedError('caller-interrupted')
 def deadline(*_):raise TimeoutError('whole-deadline-cleanup-reserve')
 def command(name,args,cap):
  nonlocal child
  row=r['steps'][name];beg=time.monotonic();left=160-(beg-start)
  if left<4:raise TimeoutError('no-stage-budget')
  watch.sample('pre-'+name);row.update(status='pending',command=args);save()
  with(out/(name+'.txt')).open('x')as log:
   def limits():resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_FSIZE,(8*1024**2,8*1024**2))
   child=subprocess.Popen(args,cwd=HERE,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**{k:v for k,v in os.environ.items()if k not in ['NODE_OPTIONS','NODE_PATH','LD_PRELOAD']},'PYTHONDONTWRITEBYTECODE':'1','OMP_NUM_THREADS':'1','OPENBLAS_NUM_THREADS':'1'})
   row['pid']=child.pid;save()
   try:
    end=beg+min(cap,left-4)
    while True:
     watch.sample('owned-'+name);output_bytes()
     if time.monotonic()>=end:raise TimeoutError('stage-cap')
     try:row['exit_code']=child.wait(timeout=min(.5,max(.001,end-time.monotonic())));break
     except subprocess.TimeoutExpired:pass
   finally:
    row['remaining_owned']=cleanup(child)
    try:os.killpg(child.pid,0);row['group_absent']=False
    except ProcessLookupError:row['group_absent']=True
    row['wall_s']=time.monotonic()-beg;row['status']='passed'if row.get('exit_code')==0 and row['group_absent']and not row['remaining_owned']else'failed';child=None;save()
  if row['status']!='passed':raise RuntimeError('step-failed')
 save()
 try:
  signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted);signal.signal(signal.SIGALRM,deadline);signal.alarm(170)
  if sha(a.plan)!=a.sha256:raise ValueError('caller-plan')
  plan=json.loads(a.plan.read_text())
  if plan['schema']!='generic-native-current-profile-check-plan-v1'or plan['whole_s']!=180:raise ValueError('fixed-plan')
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-subreaper')
  r['plan_sha256']=a.sha256;r['actual_affinity']=sorted(os.sched_getaffinity(0));r['source_before']=verify();watch=ResourceWatch(out);watch.sample('preflight');save()
  command('source-controls',[plan['python']['path'],'-B',str(HERE/'test_derivation.py')],25)
  command('native-controls',[plan['node']['path'],'--max-old-space-size=512','--test','--test-concurrency=1',str(HERE/'backend.test.mjs'),str(HERE/'controller.test.mjs'),str(HERE/'candidate.test.mjs')],80)
  smoke=out/'authored-smoke';smoke.mkdir();command('actual-smoke',[plan['node']['path'],'--max-old-space-size=512',str(HERE/'software-smoke.mjs'),str(smoke)],60)
  summary=json.loads((smoke/'summary.json').read_text());r['actual_smoke']=summary
  if summary['state']!='passed'or summary['sourceKind']!='authored-packets-only'or summary['acquiredSamples']!=0 or len(summary['cases'])!=2 or any(v['completedFrames']!=2 or not v['disposed']or not v['exactSourceClockPreserved']for v in summary['cases']):raise ValueError('actual-authored-denominator')
  r.update(status='completed-generic-native-current-profile-check',passed=True)
 except BaseException as e:r.update(status='failed',passed=False,error_type=type(e).__name__,failure_reason=str(e)if str(e).replace('-','').isalnum()and len(str(e))<100 else'external-details-only')
 finally:
  signal.alarm(0);r['remaining_owned']=cleanup(child)
  try:
   signal.alarm(max(1,int(180-(time.monotonic()-start))));r['source_after']=verify();r['source_unchanged']=r.get('source_before')==r['source_after'];r['output_bytes']=output_bytes()
   if not r['source_unchanged']:r.update(passed=False,status='failed')
  except BaseException as e:r.update(passed=False,status='failed',postguard_error=type(e).__name__)
  finally:signal.alarm(0)
  if watch:r['resource_guard']=watch.summary
  r['elapsed_s']=time.monotonic()-start
  if r['elapsed_s']>=180 or r['remaining_owned']:r.update(passed=False,status='failed')
  save();r['post_publication_checkpoint_s']=time.monotonic()-start;save()
 print(json.dumps({'status':r['status'],'passed':r['passed'],'elapsed_s':r['elapsed_s'],'output':str(out)}));return 0 if r['passed']else 1
if __name__=='__main__':raise SystemExit(main())
