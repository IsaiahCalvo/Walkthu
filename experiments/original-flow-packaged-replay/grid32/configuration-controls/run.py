"""MIT. Exactly three pure authored config controls; no dataset/SDK/modules/build."""
from pathlib import Path
import argparse,ctypes,hashlib,json,math,os,resource,signal,subprocess,sys,threading,time,uuid
HERE=Path(__file__).resolve().parent
GRID=HERE.parent
PARENT=GRID.parent
sys.path.insert(0,str(PARENT))
from resources import snapshot,accounted,ANON_LIMIT,no_new_oom,watch_guard
from stage import children,cleanup

def main():
 started=time.monotonic();os.sched_setaffinity(0,{3});sys.dont_write_bytecode=True
 cli=argparse.ArgumentParser();cli.add_argument('--plan-sha256',required=True);a=cli.parse_args();deadline=started+60
 out=Path('/tmp/walkthu-original-flow-packaged-replay-external')/('grid32-config-controls-'+str(uuid.uuid4()));out.mkdir(parents=True)
 r={'status':'pending','expected':3,'capSeconds':60,'output':str(out),'planSha256':a.plan_sha256,'nodeHeapMiB':256,'executionCpu':3,'harness':'single Node process importing node:test; no --test parent/worker duplication','noSDKBuildDatasetOrModules':True};save=lambda:(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');save()
 plan=None;child=None;watch=None;stop=threading.Event();watchResult={'samples':0,'maximumAccounted':0,'failure':None,'cpuSeconds':0}
 def left():
  n=deadline-time.monotonic()
  if n<=0:raise TimeoutError('whole60-control-deadline')
  return n
 def sha(path):
  h=hashlib.sha256()
  with Path(path).open('rb')as f:
   for b in iter(lambda:f.read(65536),b''):left();h.update(b)
  return h.hexdigest()
 def verify():
  for pin in plan['inputs']:
   p=Path(pin['path'])
   if p.stat().st_size!=pin['bytes']or sha(p)!=pin['sha256']or str(p.resolve())!=pin['realpath']:raise ValueError('frozen-software-input')
 def disk():
  sizes=[p.stat().st_size for p in out.rglob('*')if p.is_file()];tmp=os.statvfs('/tmp');overlay=os.statvfs('/workspace');v={'outputBytes':sum(sizes),'tmpFreeBytes':tmp.f_bavail*tmp.f_frsize,'overlayFreeBytes':overlay.f_bavail*overlay.f_frsize}
  if sum(sizes)>134217728 or any(n>33554432 for n in sizes)or v['tmpFreeBytes']<536870912 or v['overlayFreeBytes']<134217728:raise ValueError('output-or-filesystem-reserve')
  return v
 try:
  def alarm(*_):raise TimeoutError('whole60-control-deadline')
  signal.signal(signal.SIGALRM,alarm);signal.signal(signal.SIGTERM,lambda *_:(_ for _ in ()).throw(InterruptedError('caller-term')));signal.alarm(48)
  if sha(HERE/'plan.json')!=a.plan_sha256:raise ValueError('exact-control-plan')
  plan=json.loads((HERE/'plan.json').read_text());r['initialDisk']=disk()
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-subreaper')
  baseline=snapshot();no_new_oom(baseline,baseline);r['initialCgroup']=baseline
  if accounted(baseline)+320*1024**2>ANON_LIMIT:raise ValueError('node256-plus-helper64-prospective-guard')
  r['memoryScope']='singleNode heap256MiB plus64MiB helper estimate; not an aggregate hard cap/reservation; shared watchdog authoritative'
  def monitor():
   cpu=time.thread_time()
   try:
    while not stop.wait(.5):
     v=snapshot();watchResult['samples']+=1;watchResult['maximumAccounted']=max(watchResult['maximumAccounted'],accounted(v));watch_guard(baseline,v)
   except BaseException as e:
    watchResult['failure']=type(e).__name__+':'+str(e)[:160]
    if child:
     try:os.killpg(child.pid,signal.SIGTERM)
     except ProcessLookupError:pass
   finally:watchResult['cpuSeconds']=time.thread_time()-cpu
  watch=threading.Thread(target=monitor,daemon=True);watch.start();verify();r['preGuard']=True;save()
  if watchResult['failure']:raise ValueError('resource-watch-failed')
  command=[plan['node']['path'],'--max-old-space-size=256',str(GRID/'configuration.test.mjs')];r['command']=command;r['childStatus']='launch-attempted';save();before=time.monotonic()
  def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(33554432,33554432));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
  try:
   with(out/'stdout.txt').open('xb')as log:child=subprocess.Popen(command,cwd=GRID,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits);r['exitCode']=child.wait(timeout=min(45,left()-10))
  finally:r['childWallSeconds']=time.monotonic()-before
  r['childStatus']='exited';text=(out/'stdout.txt').read_text();r['reportFormat']='tap'if all(x in text for x in ['# tests 3\n','# pass 3\n','# fail 0\n'])else'node-spec'if all(x in text for x in ['ℹ tests 3\n','ℹ pass 3\n','ℹ fail 0\n'])else'unknown';r['all3Passed']=r['reportFormat']!='unknown';r['status']='passed'if r['exitCode']==0 and r['all3Passed']else'failed'
 except BaseException as e:r.update(status='failed',error=type(e).__name__+':'+str(e)[:200])
 finally:
  signal.alarm(0);stop.set()
  try:
   if watch:watch.join(timeout=2)
   r['cleanup']=cleanup(child);r['memoryWatch']=watchResult
   if r['cleanup']['remaining_owned']or child and r['cleanup']['group_absent']is not True or watch and(watch.is_alive()or watchResult['failure']):raise ValueError('strict-resource-or-owned-cleanup')
   signal.signal(signal.SIGALRM,lambda *_:(_ for _ in ()).throw(TimeoutError('postguard60')));signal.alarm(max(1,math.ceil(left())))
   if plan is None:raise ValueError('no-plan')
   verify();r['postGuard']=True;r['finalCgroup']=snapshot();r['noNewOOM']=no_new_oom(baseline,r['finalCgroup']);r['finalDisk']=disk();r['stdoutSha256']=sha(out/'stdout.txt')if(out/'stdout.txt').exists()else None
  except BaseException as e:r.update(status='failed',finalError=type(e).__name__+':'+str(e)[:200])
  signal.alarm(0);r['wholeSeconds']=time.monotonic()-started
  if r['wholeSeconds']>=60:r.update(status='failed',capExceeded=True)
  save();terminal=time.monotonic()-started
  if terminal>=60:r.update(status='failed',capExceeded=True);save()
 print(json.dumps({'status':r['status'],'output':str(out),'postWriteObservedSeconds':terminal}));return 0 if r['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
