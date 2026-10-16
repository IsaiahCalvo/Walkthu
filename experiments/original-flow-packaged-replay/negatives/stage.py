"""MIT. Bounded, fresh-subreaper public software experiment; no app/phone authority."""
from pathlib import Path
import argparse,ctypes,hashlib,json,math,os,resource,signal,subprocess,sys,time,uuid,threading
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from resources import snapshot,admit,no_new_oom,watch_guard,accounted,ANON_LIMIT
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]

def children():
 result=[]
 for p in Path('/proc').iterdir():
  if not p.name.isdecimal():continue
  try:
   v=(p/'stat').read_text().rsplit(')',1)[1].split()
   if int(v[1])==os.getpid():result.append(int(p.name))
  except(FileNotFoundError,ProcessLookupError):pass
 return result

def reap():
 while True:
  try:
   pid,_=os.waitpid(-1,os.WNOHANG)
   if not pid:return
  except ChildProcessError:return

def cleanup(child):
 # Kill the whole owned session even if its leader already exited. As a fresh
 # subreaper, any remaining adopted direct child belongs to this single launch.
 if child:
  try:os.killpg(child.pid,signal.SIGTERM)
  except ProcessLookupError:pass
  try:child.wait(timeout=.25)
  except subprocess.TimeoutExpired:pass
  try:os.killpg(child.pid,signal.SIGKILL)
  except ProcessLookupError:pass
  try:child.wait(timeout=1)
  except subprocess.TimeoutExpired:pass
 until=time.monotonic()+3
 while time.monotonic()<until:
  reap()
  for pid in children():
   try:os.kill(pid,signal.SIGKILL)
   except ProcessLookupError:pass
  if not children():break
  time.sleep(.02)
 reap()
 absent=None
 if child:
  try:os.killpg(child.pid,0);absent=False
  except ProcessLookupError:absent=True
 return {'remaining_owned':children(),'group_absent':absent}

def main():
 started=time.monotonic();sys.dont_write_bytecode=True;os.sched_setaffinity(0,{3})
 cli=argparse.ArgumentParser();cli.add_argument('action',choices=['controls','browser']);cli.add_argument('--plan-sha256',required=True);cli.add_argument('--assets-manifest');cli.add_argument('--assets-sha256');cli.add_argument('--controls-receipt');cli.add_argument('--controls-sha256');a=cli.parse_args()
 cap={'controls':120,'assets':60,'browser':120}[a.action];deadline=started+cap
 folder=Path('/tmp/walkthu-original-flow-packaged-replay-external')/(a.action+'-'+str(uuid.uuid4()));folder.mkdir(parents=True)
 r={'schema':'walkthu-provided-public-stage/v1','id':folder.name,'status':'pending','action':a.action,'output':str(folder),'cap_s':cap,'plan_sha256':a.plan_sha256,'expectedTransactions':3 if a.action=='browser'else 0,'cases':{k:{'status':'not-executed','expected':n}for k,n in {'empty':1,'frozen':2}.items()},'nativeQualified':False,'numericalParity':'failed','geometricVerification':None,'GTRead':False,'samplingMonitor':'none; no inherited100ms /proc+disk polling','runtimeAuthority':'new provided-public profile only; original4fbd unchanged','concurrentLoad':{'rootVerificationCpus':[1,4],'guestCpus':[0],'thisStageCpu':3,'otherSharedCpus':'not isolated','effectiveCpuQuota':4,'isolatedLatency':False}}
 def save():(folder/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
 save();plan=None;child=None;manifest=None;baselineMemory=None;watchStop=threading.Event();watchThread=None;watchResult={'samples':0,'maximumAccountedBytes':0,'failure':None,'threadCpu_s':0}
 def remaining(reserve=0):
  n=deadline-time.monotonic()-reserve
  if n<=0:raise TimeoutError('inclusive-whole-stage-deadline')
  return n
 def sha(p):
  h=hashlib.sha256()
  with Path(p).open('rb')as f:
   for b in iter(lambda:f.read(65536),b''):remaining();h.update(b)
  return h.hexdigest()
 def check(pin):
  p=Path(pin['path'])
  if not p.is_file()or p.stat().st_size!=pin['bytes']or('realpath'in pin and str(p.resolve())!=pin['realpath'])or sha(p)!=pin['sha256']:raise ValueError('frozen-input-identity:'+str(p))
 def verify():
  if str(ROOT)!=plan['executionTree']:raise ValueError('actual-executing-tree')
  for p in plan['inputs']:check(p)
  if manifest:
   if sha(a.assets_manifest)!=a.assets_sha256:raise ValueError('exact-assets-manifest')
   for name,p in manifest['files'].items():check({'path':str(Path(a.assets_manifest).parent/name),**p})
 def disk():
  paths=[p for p in folder.rglob('*')if p.is_file()];n=sum(p.stat().st_size for p in paths)
  if n>134217728 or any(p.stat().st_size>33554432 for p in paths):raise ValueError('aggregate-or-file-output-cap')
  st=os.statvfs(folder);free=st.f_bavail*st.f_frsize
  if free<536870912:raise ValueError('disk-reserve')
  return {'bytes':n,'available_bytes':free,'aggregateTransientLimit':'post-child rejection; no filesystem quota'}
 try:
  def stop(*_):raise InterruptedError('stage-interrupted')
  def alarm(*_):raise TimeoutError('child-plus-guards-deadline')
  signal.signal(signal.SIGTERM,stop);signal.signal(signal.SIGINT,stop);signal.signal(signal.SIGALRM,alarm);signal.alarm(max(1,math.ceil(remaining(10))))
  planFile=HERE/'plan.json'
  if sha(planFile)!=a.plan_sha256:raise ValueError('exact-plan-required')
  plan=json.loads(planFile.read_text())
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-subreaper-required')
  if a.action=='browser':
   if not a.assets_manifest or not a.assets_sha256 or sha(a.assets_manifest)!=a.assets_sha256:raise ValueError('actual-assets-required')
   manifest=json.loads(Path(a.assets_manifest).read_text())
   if str(Path(a.assets_manifest).resolve())!=str(Path(plan['assetsManifest']['path']).resolve())or a.assets_sha256!=plan['assetsManifest']['sha256']:raise ValueError('same-sealed-public-artifacts-required')
   if not a.controls_receipt or not a.controls_sha256 or sha(a.controls_receipt)!=a.controls_sha256:raise ValueError('new-negative-controls-required')
   controls=json.loads(Path(a.controls_receipt).read_text())
   if controls.get('status')!='passed'or controls.get('expected_controls')!=5 or controls.get('all_controls_passed')is not True or controls.get('plan_sha256')!=a.plan_sha256 or controls.get('postGuard')is not True or controls.get('cleanup')!={'remaining_owned':[],'group_absent':True}:raise ValueError('actual-passed-current-negative-controls-required')
   r['controlsReceipt']={'path':a.controls_receipt,'sha256':a.controls_sha256}
   if manifest.get('planSha256')!=plan['assetSourcePlanSha256'] or manifest['protocol']!='walkthu-provided-public-flow-worker-assets/v1':raise ValueError('public-profile-manifest')
  baselineMemory=snapshot();r['initialCgroup']=baselineMemory
  if a.action=='browser':r['resourceAdmission']=admit(baselineMemory)
  else:
   no_new_oom(baselineMemory,baselineMemory)
   if accounted(baselineMemory)+384*1024**2>ANON_LIMIT:raise ValueError('controls-memory-projection')
   r['resourceAdmission']={'nodeHeapMiB':384,'projectedBytes':384*1024**2,'accountedBytes':accounted(baselineMemory),'limitBytes':ANON_LIMIT,'scope':'shared cgroup; no isolated reservation'}
  verify();r['initialDisk']=disk();r['preGuard']=True
  no_new_oom(baselineMemory,snapshot())
  save()
  node=plan['runtime']['node']['path']
  command=[node,'--max-old-space-size=256',str(HERE/('materialize.cjs'if a.action=='assets'else'browser.cjs'))]
  if a.action=='controls':command=[node,'--max-old-space-size=384','--test','--test-reporter=tap','--test-concurrency=1',*[str(HERE/n)for n in ['pulse.test.cjs','selection.test.cjs']]]
  elif a.action=='assets':command +=[str(folder/'assets'),str(planFile)]
  else:command +=[str(Path(a.assets_manifest).parent),str(folder/'browser'),str(planFile)]
  def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(33554432,33554432));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
  r['command']=command;r['child_status']='launch-attempted';save();before=time.monotonic()
  try:
   with(folder/'stdout.txt').open('xb')as out:
    child=subprocess.Popen(command,cwd=HERE,stdout=out,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'})
    if a.action in ['controls','browser']:
     def watch():
      cpu=time.thread_time()
      try:
       while not watchStop.wait(.5):
        value=snapshot();watchResult['samples']+=1;watchResult['maximumAccountedBytes']=max(watchResult['maximumAccountedBytes'],sum(value['memory.stat'][k]for k in ['anon','shmem','kernel']));watch_guard(baselineMemory,value)
      except BaseException as e:
       watchResult['failure']=type(e).__name__+':'+str(e)[:160]
       try:os.killpg(child.pid,signal.SIGTERM)
       except ProcessLookupError:pass
      finally:watchResult['threadCpu_s']=time.thread_time()-cpu
     watchThread=threading.Thread(target=watch,daemon=True);watchThread.start()
    r['exit_code']=child.wait(timeout=min(remaining(10),90 if a.action=='browser'else remaining(10)))
   r['child_status']='exited';r['status']='passed'if r['exit_code']==0 else'failed'
  finally:r['child_wall_s']=time.monotonic()-before
  r['afterChildDisk']=disk()
  if a.action=='controls':
   text=(folder/'stdout.txt').read_text();r['expected_controls']=5;r['all_controls_passed']=all(x in text for x in ['# tests 5\n','# pass 5\n','# fail 0\n'])
   if not r['all_controls_passed']:raise ValueError('all5-control-denominators')
 except BaseException as e:r.update(status='failed',reason=type(e).__name__+':'+str(e)[:250])
 finally:
  signal.alarm(0)
  try:
   watchStop.set()
   if watchThread:watchThread.join(timeout=2);r['resourceWatch']=watchResult
   r['cleanup']=cleanup(child)
   if watchThread and(watchThread.is_alive()or watchResult['failure']):raise ValueError('resource-watch-failed')
   if r['cleanup']['remaining_owned']or child is not None and r['cleanup']['group_absent']is not True:raise ValueError('strict-owned-cleanup')
   signal.alarm(max(1,math.ceil(remaining())))
   if plan is None:raise ValueError('no-verified-plan')
   verify();r['postGuard']=True
   if baselineMemory:
    r['finalCgroup']=snapshot();r['noNewSharedOOM']=no_new_oom(baselineMemory,r['finalCgroup'])
   if a.action=='assets'and r['status']=='passed':
    p=folder/'assets/manifest.json';r['assetManifest']={'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}
   if(folder/'browser/browser.json').is_file():r['browser']=json.loads((folder/'browser/browser.json').read_text())
   r['finalDisk']=disk();r['retainedFiles']=[{'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}for p in folder.rglob('*')if p.is_file()and p.name!='receipt.json']
  except BaseException as e:r.update(status='failed',final_reason=type(e).__name__+':'+str(e)[:250])
  signal.alarm(0);r['wall_s']=time.monotonic()-started
  if r['wall_s']>=cap:r['status']='failed';r['capExceeded']=True
  save();terminal=time.monotonic()-started
  if terminal>=cap:r.update(status='failed',capExceeded=True);save()
 print(json.dumps({'status':r['status'],'output':str(folder),'post_write_observed_wall_s':terminal}));return 0 if r['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
