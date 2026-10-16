"""MIT. Separate600s supervisor; immutable9094 inner build, no target execution."""
from pathlib import Path
import argparse,ctypes,hashlib,json,math,os,signal,subprocess,sys,threading,time,uuid
HERE=Path(__file__).resolve().parent;GRID=HERE.parent;PARENT=GRID.parent
sys.path.insert(0,str(PARENT))
from resources import snapshot,accounted,ANON_LIMIT,no_new_oom,watch_guard
from stage import children,cleanup

def main():
 started=time.monotonic();os.sched_setaffinity(0,{2});sys.dont_write_bytecode=True
 parser=argparse.ArgumentParser();parser.add_argument('--plan-sha256',required=True);args=parser.parse_args();deadline=started+600
 out=Path('/tmp/walkthu-original-flow-packaged-replay-external')/('grid32-launch-'+str(uuid.uuid4()));out.mkdir(parents=True)
 r={'status':'pending','id':out.name,'output':str(out),'planSha256':args.plan_sha256,'wholeCapSeconds':600,'childCapSeconds':570,'cpu':2,'cpu0NeverLaunched':True,'moduleExecuted':False};save=lambda:(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');save()
 plan=None;child=None;baseline=None;stop=threading.Event();thread=None;watch={'samples':0,'peakAccounted':0,'failure':None,'cpuSeconds':0}
 def left():
  n=deadline-time.monotonic()
  if n<=0:raise TimeoutError('inclusive-launch600')
  return n
 def sha(p):
  h=hashlib.sha256()
  with Path(p).open('rb')as f:
   for b in iter(lambda:f.read(65536),b''):left();h.update(b)
  return h.hexdigest()
 def verify():
  for pin in plan['inputs']:
   p=Path(pin['path'])
   if p.stat().st_size!=pin['bytes']or str(p.resolve())!=pin['realpath']or sha(p)!=pin['sha256']:raise ValueError('frozen-launch-source-or-controls')
 def disk():
  paths=[p for p in out.rglob('*')if p.is_file()]
  innerFiles=[p for d in out.parent.glob('grid32-build-*')if d.name not in plan['preexistingBuildFolders']for p in d.rglob('*')if p.is_file()]
  sizes=[p.stat().st_size for p in paths+innerFiles];s=os.statvfs(out);free=s.f_bavail*s.f_frsize
  if sum(sizes)>134217728 or any(n>33554432 for n in sizes)or free<536870912:raise ValueError('sampled-output-or-tmp-reserve')
  return{'outputBytes':sum(sizes),'tmpFreeBytes':free,'scope':'sampled and pre/post rejection, not filesystem quota'}
 try:
  signal.signal(signal.SIGALRM,lambda *_:(_ for _ in ()).throw(TimeoutError('launch575-reserves25')));signal.signal(signal.SIGTERM,lambda *_:(_ for _ in ()).throw(InterruptedError('caller-term')));signal.signal(signal.SIGINT,lambda *_:(_ for _ in ()).throw(InterruptedError('caller-int')));signal.alarm(575)
  if sha(HERE/'plan.json')!=args.plan_sha256:raise ValueError('launch-plan-identity')
  plan=json.loads((HERE/'plan.json').read_text());verify();r['sourcePreGuard']=True
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-launch-subreaper')
  baseline=snapshot();r['initialCgroup']=baseline;no_new_oom(baseline,baseline)
  if accounted(baseline)+2147483648+268435456>ANON_LIMIT:raise ValueError('prospective-perprocess-plus-helper-estimate')
  r['initialDisk']=disk();r['resourceScope']='RLIMIT_AS2GiB per-process in immutable inner;helper256MiB estimate; sampled shared15GiB/OOM/disk only, no aggregate quota or reservation'
  def monitor():
   t=time.thread_time()
   try:
    while not stop.wait(.5):
     current=snapshot();watch['samples']+=1;watch['peakAccounted']=max(watch['peakAccounted'],accounted(current));watch_guard(baseline,current);disk()
   except BaseException as e:
    watch['failure']=type(e).__name__+':'+str(e)[:200]
    if child:
     try:os.killpg(child.pid,signal.SIGTERM)
     except ProcessLookupError:pass
   finally:watch['cpuSeconds']=time.thread_time()-t
  thread=threading.Thread(target=monitor,daemon=True);thread.start()
  argv=[plan['python']['path'],'-B',str(GRID/'build.py'),'--plan-sha256',plan['innerPlanSha256']];r['argv']=argv;r['childStatus']='launch-attempted';save();before=time.monotonic()
  with(out/'inner-stdout.txt').open('xb')as log:
   child=subprocess.Popen(argv,cwd=GRID,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'});r['ownedPG']=child.pid;r['childStatus']='started';save();print(json.dumps({'launch':r['id'],'ownedPG':child.pid,'sourcePlan':args.plan_sha256,'innerPlan':plan['innerPlanSha256'],'accountedBytes':accounted(baseline),'tmpFreeBytes':r['initialDisk']['tmpFreeBytes']}),flush=True);r['exitCode']=child.wait(timeout=min(570,left()-25))
  r['childWallSeconds']=time.monotonic()-before;r['childStatus']='exited';r['cleanup']=cleanup(child)
  lines=(out/'inner-stdout.txt').read_text().splitlines();summary=json.loads(lines[-1]);r['innerSummary']=summary;inner=Path(summary['output'])/'receipt.json';r['innerReceipt']={'path':str(inner),'sha256':sha(inner),'bytes':inner.stat().st_size};actual=json.loads(inner.read_text())
  if r['exitCode']!=0 or actual['status']!='compiled-unexecuted-grid32'or r['cleanup']!={'remaining_owned':[],'group_absent':True}or watch['failure']:raise ValueError('inner-build-or-strict-cleanup-failed')
  r['status']='compiled-unexecuted-grid32'
 except BaseException as e:r.update(status='failed',error=type(e).__name__+':'+str(e)[:250])
 finally:
  signal.alarm(0);stop.set()
  try:
   if thread:thread.join(timeout=2)
   r['cleanup']=cleanup(child);r['watch']=watch
   if r['cleanup']['remaining_owned']or child and r['cleanup']['group_absent']is not True or thread and(thread.is_alive()or watch['failure']):raise ValueError('final-owned-resource-cleanup')
   signal.signal(signal.SIGALRM,lambda *_:(_ for _ in ()).throw(TimeoutError('post-launch-deadline')));signal.alarm(max(1,math.ceil(left())))
   if plan is None or baseline is None:raise ValueError('missing-admission')
   verify();r['sourcePostGuard']=True;r['finalCgroup']=snapshot();r['noNewOOM']=no_new_oom(baseline,r['finalCgroup']);r['finalDisk']=disk()
  except BaseException as e:r.update(status='failed',finalError=type(e).__name__+':'+str(e)[:250])
  signal.alarm(0);r['wholeSeconds']=time.monotonic()-started
  if r['wholeSeconds']>=600:r.update(status='failed',capExceeded=True)
  save();terminal=time.monotonic()-started
  if terminal>=600:r.update(status='failed',capExceeded=True);save()
 print(json.dumps({'status':r['status'],'output':str(out),'postWriteObservedSeconds':terminal}),flush=True);return 0 if r['status']=='compiled-unexecuted-grid32'else 1
if __name__=='__main__':raise SystemExit(main())
