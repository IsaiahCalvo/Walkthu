"""MIT. Finite source/math/denominator controls; no public image or estimator execution."""
import argparse,ctypes,json,math,os,resource,signal,subprocess,sys,time,uuid
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import run as helpers
HERE=Path(__file__).resolve().parent

def main():
 birth=time.monotonic();whole=120;deadline=birth+whole;helpers.WHOLE_DEADLINE=deadline
 cli=argparse.ArgumentParser();cli.add_argument('--plan-sha256',required=True);args=cli.parse_args()
 folder=Path('/tmp/walkthu-basalt-original-long-run-external')/('controls-'+str(uuid.uuid4()));folder.mkdir(parents=True)
 receipt={'status':'pending','passed':False,'whole_cap_s':whole,'output':str(folder),'expected_node':15,'expected_python':3,'groundTruthRead':False,'publicRowsRead':False,'source_before':None,'steps':{'Node15':{'status':'not-executed'},'Python3':{'status':'not-executed'}}}
 save=lambda:(folder/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
 save();child=None;plan=None
 try:
  def alarm(*_):raise TimeoutError('controls-deadline')
  signal.signal(signal.SIGALRM,alarm);signal.signal(signal.SIGINT,alarm);signal.signal(signal.SIGTERM,alarm);signal.alarm(110)
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or helpers.children():raise ValueError('fresh-subreaper-required')
  if helpers.sha(HERE/'plan.json')!=args.plan_sha256:raise ValueError('plan-identity')
  plan=json.loads((HERE/'plan.json').read_text());receipt['plan_sha256']=args.plan_sha256;receipt['source_before']=helpers.verify(plan);receipt['actual_affinity']=sorted(os.sched_getaffinity(0));save()
  for label,cmd in [('Node15',[plan['runtime']['node']['path'],'--experimental-strip-types','--test',str(HERE/'controls.mjs')]),('Python3',[sys.executable,'-B','-m','unittest','test_run.py','-v'])]:
   row=receipt['steps'][label];row.update(status='pending',command=cmd);save();start=time.monotonic()
   with(folder/(label+'.txt')).open('x')as log:
    def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(33554432,33554432));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
    child=subprocess.Popen(cmd,cwd=HERE,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'})
    row['pid']=child.pid;save()
    try:row['exit_code']=child.wait(timeout=max(.001,110-(time.monotonic()-birth)))
    except subprocess.TimeoutExpired:row['timed_out']=True
    finally:row['remaining_owned']=helpers.clean(child)
    try:os.killpg(child.pid,0);row['group_absent']=False
    except ProcessLookupError:row['group_absent']=True
   child=None;row['wall_s']=time.monotonic()-start;row['status']='passed' if row.get('exit_code')==0 and not row.get('timed_out')and not row['remaining_owned']and row['group_absent']else'failed';save()
   if row['status']!='passed':raise ValueError('focused-control-failed')
  receipt['passed']=True;receipt['status']='passed'
 except BaseException as e:receipt.update(passed=False,status='failed',error_type=type(e).__name__,reason=str(e)[:128])
 finally:
  signal.alarm(0);receipt['final_owned']=helpers.clean(child)
  try:
   signal.alarm(max(1,math.ceil(deadline-time.monotonic())))
   if plan is None:raise ValueError('unverified-plan')
   receipt['source_after']=helpers.verify(plan);receipt['source_unchanged']=receipt['source_before']==receipt['source_after']
  except BaseException as e:receipt.update(passed=False,status='failed',post_guard_error=type(e).__name__)
  signal.alarm(0);receipt['wall_s']=time.monotonic()-birth;receipt['files']={p.name:{'bytes':p.stat().st_size,'sha256':helpers.sha(p)}for p in folder.iterdir()if p.is_file()and p.name!='receipt.json'}
  if receipt['final_owned']or not receipt.get('source_unchanged')or receipt['wall_s']>whole:receipt.update(passed=False,status='failed')
  save()
 print(json.dumps({'status':receipt['status'],'wall_s':time.monotonic()-birth,'output':str(folder)}));return 0 if receipt['passed']else 1
if __name__=='__main__':raise SystemExit(main())
