"""MIT. New wrapper/link only. Explicit future compiler resource handoff required."""
from pathlib import Path
import argparse,ctypes,hashlib,importlib.util,json,math,os,resource,shlex,signal,subprocess,sys,threading,time,uuid
HERE=Path(__file__).resolve().parent
PARENT=HERE.parents[1]/'experiments/original-flow-packaged-replay'
sys.path.insert(0,str(PARENT/'grid32'))
sys.path.insert(0,str(PARENT))
from resources import snapshot,accounted,ANON_LIMIT,no_new_oom,watch_guard
from stage import cleanup,children
from child_usage import wait_until,finish_for_usage

def main():
 started=time.monotonic();os.sched_setaffinity(0,{2});sys.dont_write_bytecode=True
 cli=argparse.ArgumentParser();cli.add_argument('--plan-sha256',required=True);a=cli.parse_args();deadline=started+600
 folder=Path('/tmp/walkthu-native-high-detail-profile-external')/('high-detail-build-'+str(uuid.uuid4()));folder.mkdir(parents=True)
 r={'status':'pending','id':folder.name,'output':str(folder),'wholeCapSeconds':600,'sharedCommandCapSeconds':570,'planSha256':a.plan_sha256,'commands':[],'moduleExecuted':False,'publicRowsRead':False,'nativeQualified':False};save=lambda:(folder/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');save()
 child=None;plan=None;old=None;stop=threading.Event();watch=None;memory={'samples':0,'peakAccounted':0,'failure':None,'cpuSeconds':0}
 def left(reserve=0):
  n=deadline-time.monotonic()-reserve
  if n<=0:raise TimeoutError('inclusive600-build-deadline')
  return n
 def sha(p):
  h=hashlib.sha256()
  with Path(p).open('rb')as f:
   for chunk in iter(lambda:f.read(65536),b''):left();h.update(chunk)
  return h.hexdigest()
 def check(pin):
  p=Path(pin['path'])
  if p.stat().st_size!=pin['bytes']or sha(p)!=pin['sha256']or('realpath'in pin and str(p.resolve())!=pin['realpath']):raise ValueError('declared-input-byte-identity:'+str(p))
 def disk():
  p=[p for p in folder.rglob('*')if p.is_file()];n=sum(x.stat().st_size for x in p);s=os.statvfs(folder)
  if n>134217728 or any(x.stat().st_size>33554432 for x in p)or s.f_bavail*s.f_frsize<536870912:raise ValueError('disk-output-or-reserve-cap')
  overlay=os.statvfs('/workspace');free=overlay.f_bavail*overlay.f_frsize
  if free<134217728:raise ValueError('overlay128MiB-reserve')
  return n
 def verify():
  if str(HERE.parents[1])!=plan['executionTree']:raise ValueError('executing-tree')
  check(plan['actualPreprocessorClosure'])
  for p in json.loads(Path(plan['actualPreprocessorClosure']['path']).read_text())['dependencies']:check(p)
  for p in plan['sourcePins']+plan['licensePins']+plan['retainedObjectsAndDepfiles']+[plan['oldCompleteClosurePlan'],plan['originalCompilePlan']]:check(p)
  for p,digest in old['known_sha256'].items():
   if sha(p)!=digest:raise ValueError('retained-source-header-or-object-changed:'+p)
 def command(job):
  nonlocal child
  if memory['failure']:raise ValueError('resource-watch-failed')
  seconds=min(job['capSeconds'],570-(time.monotonic()-started)-4)
  if seconds<=0:raise TimeoutError('no-command-budget')
  argv=[v.replace('@OUTPUT@',str(folder)).replace('@PYTHON@',sys.executable)for v in job['argv']];entry={'name':job['name'],'argv':argv,'status':'launch-attempted'};r['commands'].append(entry);disk();save();before=time.monotonic()
  def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(33554432,33554432));resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_AS,(2147483648,2147483648))
  try:
   with(folder/(job['name']+'.txt')).open('xb')as log:child=subprocess.Popen(argv,cwd=HERE,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1','OMP_NUM_THREADS':'1','OPENBLAS_NUM_THREADS':'1'});entry['wait4']=wait_until(child,before+seconds);entry['exitCode']=child.returncode
  finally:
   entry['operationObservedSeconds']=time.monotonic()-before;entry['wait4']=finish_for_usage(child);entry['cleanup']=cleanup(child);entry['wallSeconds']=time.monotonic()-before;child=None
  entry['status']='passed'if entry.get('exitCode')==0 and entry['wait4'].get('status')=='observed' and entry['cleanup']=={'remaining_owned':[],'group_absent':True}else'failed';disk();save()
  if entry['status']!='passed' or memory['failure']:raise RuntimeError('declared-build-job-failed')
 def depfiles(preflightOnly=False):
  expected=json.loads(Path(plan['actualPreprocessorClosure']['path']).read_text())['dependencies']
  known={**{p['path']:p['sha256']for p in expected},**{p['realpath']:p['sha256']for p in expected},**old['known_sha256'],**{x['path']:x['sha256']for x in plan['sourcePins']},**{x['path']:x['sha256']for x in old['sources']}}
  sdk=Path(plan['SDK_namespace']).resolve();actual={};official=[]
  for dep in ([folder/'frontend-preflight.d']if preflightOnly else [folder/'frontend.d',*[Path(p['path'])for p in plan['retainedObjectsAndDepfiles']if p['path'].endswith('.d')]]):
   if not dep.is_file()or dep.stat().st_size>262144:raise ValueError('bounded-actual-depfile')
   for item in shlex.split(dep.read_text().replace('\\\n',' ').split(':',1)[1]):
    raw=str(Path(item));p=Path(item).resolve();digest=sha(p)
    if known.get(raw)!=digest and known.get(str(p))!=digest:
     if not p.is_relative_to(sdk):raise ValueError('unfrozen-actual-compile-dependency:'+str(p))
     official.append(str(p))
    actual[str(p)]=digest
  return actual,sorted(set(official))
 try:
  def alarm(*_):raise TimeoutError('inclusive-build600')
  signal.signal(signal.SIGALRM,alarm);signal.signal(signal.SIGTERM,lambda *_:(_ for _ in ()).throw(InterruptedError('caller-term')));signal.signal(signal.SIGINT,lambda *_:(_ for _ in ()).throw(InterruptedError('caller-int')));signal.alarm(570)
  if any(os.environ.get(k)for k in ['CPATH','CPLUS_INCLUDE_PATH','C_INCLUDE_PATH','LIBRARY_PATH','LD_PRELOAD']):raise ValueError('ambient-compiler-input')
  if sha(HERE/'build-plan.json')!=a.plan_sha256:raise ValueError('exact-build-plan')
  plan=json.loads((HERE/'build-plan.json').read_text());check(plan['oldCompleteClosurePlan']);old=json.loads(Path(plan['oldCompleteClosurePlan']['path']).read_text())
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-subreaper')
  baseline=snapshot();no_new_oom(baseline,baseline)
  r['initialProjection']={'actualConservative':accounted(baseline),'compilerAndHelperEngineeringEstimate':1610612736,'otherNodeEngineeringEstimate':1342177280,'rootMetadataEstimate':134217728,'notQuotaOrReservation':True}
  r['initialProjectedBytes']=accounted(baseline)+1610612736+1342177280+134217728
  if r['initialProjectedBytes']>ANON_LIMIT:raise ValueError('compiler-plus-otherNode-memory-projection')
  r['initialCgroup']=baseline;r['memoryAdmissionLimits']='2GiB RLIMIT_AS per-process virtual limit, not aggregate RSS. Compiler+helper1.5GiB, otherNode1.25GiB androot128MiB are conservative engineering estimates, not quotas/reservations. Explicit resource/CPU handoff required; samples may miss growth.'
  def monitor():
   cpu=time.thread_time()
   try:
    while not stop.wait(.5):
     current=snapshot();memory['samples']+=1;memory['peakAccounted']=max(memory['peakAccounted'],accounted(current));watch_guard(baseline,current);disk()
   except BaseException as e:
    memory['failure']=type(e).__name__+':'+str(e)[:160]
    if child:
     try:os.killpg(child.pid,signal.SIGTERM)
     except ProcessLookupError:pass
     if not stop.wait(.25):
      try:os.killpg(child.pid,signal.SIGKILL)
      except ProcessLookupError:pass
   finally:memory['cpuSeconds']=time.thread_time()-cpu
  watch=threading.Thread(target=monitor,daemon=True);watch.start();verify();disk();r['preGuard']=True;save()
  for job in plan['commands']:
   command(job)
   if job['name']=='preprocess-high-detail-actual-headers':r['precompileActualDependencies'],r['precompileOfficialSDKDependencies']=depfiles(True);save()
  r['actualDependencies'],r['officialSDKDependencies']=depfiles();module=folder/'frontend.wasm';r['artifact']={'path':str(module),'bytes':module.stat().st_size,'sha256':sha(module)}
  if r['artifact']['sha256']in ['fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9','656101f6602030bbd026f77c1e59949894ff7173e4bd9d307e937eb0f3357b3c']:raise ValueError('old-module-cannot-claim-high-detail')
  r['status']='compiled-unexecuted-high-detail'
 except BaseException as e:r.update(status='failed',error=type(e).__name__+':'+str(e)[:300])
 finally:
  signal.alarm(0);stop.set()
  try:
   if watch:watch.join(timeout=2)
   r['cleanup']=cleanup(child);r['memoryWatch']=memory
   if r['cleanup']['remaining_owned']or child and r['cleanup']['group_absent']is not True or watch and(watch.is_alive()or memory['failure']):raise ValueError('owned-cleanup-or-resource-watch')
   signal.signal(signal.SIGALRM,lambda *_:(_ for _ in ()).throw(TimeoutError('postguard-deadline')));signal.alarm(max(1,math.ceil(left())))
   if plan is None or old is None:raise ValueError('no-verified-plan')
   verify();r['postGuard']=True;r['finalCgroup']=snapshot();r['noNewOOM']=no_new_oom(baseline,r['finalCgroup']);r['diskBytes']=disk()
  except BaseException as e:r.update(status='failed',finalError=type(e).__name__+':'+str(e)[:250])
  signal.alarm(0);r['wholeSeconds']=time.monotonic()-started
  if r['wholeSeconds']>=600:r['status']='failed';r['capExceeded']=True
  save();terminal=time.monotonic()-started
  if terminal>=600:r.update(status='failed',capExceeded=True);save()
 print(json.dumps({'status':r['status'],'output':str(folder),'postWriteObservedWallSeconds':terminal}));return 0 if r['status']=='compiled-unexecuted-high-detail'else 1
if __name__=='__main__':raise SystemExit(main())
