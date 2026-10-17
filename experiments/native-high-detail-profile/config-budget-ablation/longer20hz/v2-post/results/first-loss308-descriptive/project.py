"""MIT. Single predeclared descriptive metadata projection; no policy or estimator."""
from pathlib import Path
import os,sys,json,hashlib,time,resource,signal,threading
H=Path(__file__).resolve().parent
BASE=H.parents[5]/'original-flow-packaged-replay'
sys.path.insert(0,str(BASE))
from resources import snapshot,accounted,no_new_oom,watch_guard

def main():
 started=time.monotonic();os.sched_setaffinity(0,{0});resource.setrlimit(resource.RLIMIT_AS,(134217728,134217728));out=Path(sys.argv[1]);out.mkdir();p=json.loads((H/'plan.json').read_text());r={'schema':'single-first-loss-descriptive-receipt/v1','status':'pending','index':308,'WasmEstimatorPolicyOrGTExecution':False,'laterRowOutcomesClassified':False,'ownedChildLaunches':0};stop=threading.Event();watch={'samples':0,'failure':None};thread=None
 def check_disk():
  values={x:os.statvfs(x).f_bavail*os.statvfs(x).f_frsize for x in ['/tmp','/workspace']}
  if values['/tmp']<536870912 or values['/workspace']<134217728:raise ValueError('disk-reserve')
  return values
 def failure(*_):raise TimeoutError('descriptive-projection-deadline')
 def identity():
  raw=Path(p['raw']['path'])
  if str(raw.resolve())!=p['raw']['realpath']or raw.stat().st_size!=p['raw']['bytes']:raise ValueError('raw-identity')
  return raw
 try:
  signal.signal(signal.SIGTERM,failure);signal.signal(signal.SIGALRM,failure);signal.alarm(24);baseline=snapshot();r['initialCgroup']=baseline;r['initialDisk']=check_disk()
  if any(baseline['memory.events'].get(k)!=0 for k in ['oom','oom_kill','oom_group_kill']):raise ValueError('OOM0')
  basebound=p['originalRootBaseline']+p['fullGateAllowance'];forecast=max(accounted(baseline),basebound)+p['forecastBytes']+p['rootSafety'];r['forecast']={'freshConservativeBytes':accounted(baseline),'originalBaselinePlusFullGateBound':basebound,'ownBytes':p['forecastBytes'],'safetyBytes':p['rootSafety'],'combinedBytes':forecast,'notQuotaOrReservation':True}
  if forecast>=16106127360:raise ValueError('fresh-forecast')
  def watch_loop():
   try:
    while not stop.wait(.5):watch_guard(baseline,snapshot());check_disk();watch['samples']+=1
   except BaseException as e:watch['failure']=type(e).__name__+':'+str(e)
  thread=threading.Thread(target=watch_loop,daemon=True);thread.start();raw=identity();digest=hashlib.sha256();count=0;projection=None
  with raw.open('rb')as f:
   while True:
    line=f.readline(1048577)
    if not line:break
    if len(line)>1048576 or not line.endswith(b'\n'):raise ValueError('bounded-complete-jsonl')
    digest.update(line)
    if count==308:
     row=json.loads(line);d=row['output'];finish=d['source_support_observer']['optimizer_finish'];trial=d['solver_continuity'];assert type(finish['converged'])is bool and type(finish['terminated'])is bool and isinstance(finish['source_reason'],str)and len(finish['source_reason'])<=512
     projection={'index':308,'opaqueInputSha256':hashlib.sha256(json.dumps(row['input'],sort_keys=True,separators=(',',':')).encode()).hexdigest(),'converged':finish['converged'],'terminated':finish['terminated'],'sourceReason':finish['source_reason'],'iterations':finish['iterations'],'rejectedIterations':finish['rejected_iterations'],'trialAccounting':{k:trial[k]for k in ['backup_trials','accepted_trials','restore_returned_trials','exact_public_state_equal_restores']}}
     if any(type(v)is not int or v<0 or v>64 for v in [projection['iterations'],projection['rejectedIterations'],*projection['trialAccounting'].values()]):raise ValueError('bounded-trial-counts')
    count+=1
  if count!=601 or digest.hexdigest()!=p['raw']['sha256']or projection is None:raise ValueError('complete-exact-sealed-source')
  r['streamedRows']=count;r['rawHashVerified']=True;identity();r['projection']=projection;r['status']='passed'
 except BaseException as e:r.update(status='failed',reason=type(e).__name__+':'+str(e)[:512])
 finally:
  stop.set()
  if thread:thread.join(1)
  r['watch']=watch
  try:r['finalDisk']=check_disk();r['noNewOOM']=no_new_oom(baseline,snapshot())
  except BaseException as e:r.update(status='failed',finalReason=type(e).__name__+':'+str(e)[:512])
  if watch['failure']or thread and thread.is_alive():r['status']='failed'
  try:os.waitpid(-1,os.WNOHANG);nochildren=False
  except ChildProcessError:nochildren=True
  r['wholeSeconds']=time.monotonic()-started;r['maxRssLinuxKiB']=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss;r['noOwnedChildrenWaitpidProof']=nochildren;r['remainingOwnedChildren']=[]if nochildren else None
  if not nochildren:r['status']='failed'
  if r['wholeSeconds']>=30:r['status']='failed'
  (out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');signal.alarm(0)
 print(json.dumps({'status':r['status'],'output':str(out),'seconds':r['wholeSeconds'],'remainingOwnedChildren':[]}));return 0 if r['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
