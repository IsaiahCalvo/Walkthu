#!/usr/bin/env python3
"""MIT. New bounded source/post runner; no numerical work without separate frozen admission."""
from pathlib import Path
import argparse,ctypes,hashlib,json,os,resource,signal,subprocess,sys,time,threading,uuid,math,re
H=Path(__file__).resolve().parent;sys.dont_write_bytecode=True
BASE=H.parents[3]/'original-flow-packaged-replay';sys.path.insert(0,str(BASE))
from stage import cleanup,children
from resources import snapshot,accounted,no_new_oom,watch_guard,ANON_LIMIT
from process_scope import census,groups,groups_safe

def main():
 started=time.monotonic();c=argparse.ArgumentParser();c.add_argument('action',choices=['controls','prepare','analyze']);c.add_argument('--plan-sha256',required=True);c.add_argument('--cpu',type=int,required=True);c.add_argument('--minor-reserve-bytes',type=int,required=True);c.add_argument('--analysis-admission');c.add_argument('--analysis-admission-sha256');a=c.parse_args();cap={'controls':120,'prepare':60,'analyze':180}[a.action];deadline=started+cap
 os.sched_setaffinity(0,{a.cpu});out=Path('/tmp/walkthu-native-high-detail-profile-external')/('longer-v2-'+a.action+'-'+str(uuid.uuid4()));out.mkdir();r={'schema':'longer-v2-bounded-stage/v1','status':'pending','action':a.action,'output':str(out),'cpu':a.cpu,'planSha256':a.plan_sha256,'wholeCapSeconds':cap,'GTRead':False,'WasmOrEstimatorExecution':False,'sealedRowsRead':a.action=='analyze','stages':[],'remainingOwned':None};plan=None;admission=None;child=None;baseline=None;stop=threading.Event();thread=None;watch={'samples':0,'peakSharedConservativeBytes':0,'peakSummedOwnedRssBytes':0,'failure':None}
 def save():(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
 def remaining():
  v=deadline-time.monotonic()
  if v<=0:raise TimeoutError('inclusive-whole-stage-cap')
  return v
 def sha(p):
  h=hashlib.sha256()
  with Path(p).open('rb')as f:
   for b in iter(lambda:f.read(65536),b''):remaining();h.update(b)
  return h.hexdigest()
 def check(x):
  p=Path(x['path'])
  if not p.is_file()or p.stat().st_size!=x['bytes']or str(p.resolve())!=x.get('realpath',str(p.resolve()))or sha(p)!=x['sha256']:raise ValueError('frozen-byte-identity:'+str(p))
 def pins():
  if sha(H/'plan.json')!=a.plan_sha256 or str(H)!=plan['executionRoot']:raise ValueError('source-plan-or-executing-tree')
  for x in plan['pins']:check(x)
  if a.action=='analyze':
   for x in plan['dataPins']:check(x)
   if sha(a.analysis_admission)!=a.analysis_admission_sha256:raise ValueError('frozen-analysis-admission')
   for x in admission['pins']:check(x)
 def disk():
  free={p:os.statvfs(p).f_bavail*os.statvfs(p).f_frsize for p in ['/tmp','/workspace']};size=sum(p.stat().st_size for p in out.rglob('*')if p.is_file())
  if free['/tmp']<536870912 or free['/workspace']<134217728 or size>67108864:raise ValueError('sampled-disk-or-output64MiB-guard')
  return{'freeBytes':free,'ownedOutputBytes':size,'aggregateSamplingIsNotHardQuota':True}
 known_owned={};launched_groups=[]
 def interrupt(*_):raise InterruptedError('owned-stage-interrupted')
 def alarm(*_):raise TimeoutError('inclusive-whole-stage-deadline')
 def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(67108864,67108864));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
 def command(name,argv,childCap):
  nonlocal child
  pins();disk();stage={'name':name,'argv':argv,'status':'launch-attempted'};r['stages'].append(stage);save();began=time.monotonic();log=out/(name+'.txt')
  with log.open('xb')as f:
   child=subprocess.Popen(argv,cwd=H,stdout=f,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**os.environ,'NODE_OPTIONS':'--max-old-space-size=384','LONGER_V2_SOURCE_ROOT':str(H),'PYTHONDONTWRITEBYTECODE':'1'})
   launched_groups.append(child.pid);stage['ownedPG']=child.pid;save();until=min(deadline-10,began+childCap)
   while True:
    pid,status,use=os.wait4(child.pid,os.WNOHANG)
    if pid:
     child.returncode=os.waitstatus_to_exitcode(status);stage['exitCode']=child.returncode;stage['wait4']={'maxRssLinuxKiB':use.ru_maxrss,'userSeconds':use.ru_utime,'systemSeconds':use.ru_stime,'notAggregateTreePeak':True};break
    if time.monotonic()>=until:raise TimeoutError('finite-owned-phase:'+name)
    if a.action=='controls'and time.monotonic()-started>=100:raise TimeoutError('controls-whole-work100')
    time.sleep(.025)
  stage['seconds']=time.monotonic()-began;stage['logSha256']=sha(log);disk()
  if stage['exitCode']!=0:raise ValueError('owned-command-nonzero:'+name)
  stage['cleanup']=cleanup(child)
  stage['allLaunchedGroups']=groups(launched_groups)
  if stage['cleanup']['remaining_owned']or stage['cleanup']['group_absent']is not True or not groups_safe(stage['allLaunchedGroups']):raise ValueError('phase-owned-cleanup')
  child=None;stage['status']='passed';save()
 save()
 try:
  signal.signal(signal.SIGTERM,interrupt);signal.signal(signal.SIGINT,interrupt);signal.signal(signal.SIGALRM,alarm);signal.alarm(max(1,math.ceil(remaining()-10)))
  if sha(H/'plan.json')!=a.plan_sha256:raise ValueError('explicit-plan-sha')
  plan=json.loads((H/'plan.json').read_text())
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-subreaper-and-no-inherited-children')
  if a.action=='analyze':
   if not a.analysis_admission or not a.analysis_admission_sha256 or sha(a.analysis_admission)!=a.analysis_admission_sha256:raise ValueError('separate-frozen-analysis-admission-required')
   admission=json.loads(Path(a.analysis_admission).read_text());assert admission['sourcePlanSha256']==a.plan_sha256 and admission['requiresRootResourceLease']is True
   for k in ['controlsReceipt','prepareReceipt']:
    check(admission[k]);v=json.loads(Path(admission[k]['path']).read_text());assert v['status']=='passed'and v['planSha256']==a.plan_sha256 and v['remainingOwned']==[]
  pins();r['sourcePreGuard']=True;r['initialDisk']=disk();baseline=snapshot();no_new_oom(baseline,baseline);r['initialCgroup']=baseline
  if any(baseline['memory.events'].get(k)!=0 for k in ['oom','oom_kill','oom_group_kill']):raise ValueError('fresh-OOM0-required')
  own=1342177280 if a.action=='analyze'else 536870912;forecast=accounted(baseline)+own+a.minor_reserve_bytes;r['forecast']={'sharedConservativeBytes':accounted(baseline),'ownEngineeringEstimateBytes':own,'minorReserveBytes':a.minor_reserve_bytes,'forecastBytes':forecast,'limitBytes':ANON_LIMIT,'notQuotaOrReservation':True}
  if a.minor_reserve_bytes<536870912 or forecast>=ANON_LIMIT:raise ValueError('fresh-shared15GiB-resource-admission')
  r['initialOwnedCensus']=census(os.getpid(),known_owned)
  def watching():
   cpu=time.thread_time()
   try:
    while not stop.wait(.5):
     now=snapshot();watch_guard(baseline,now);disk();scope=census(os.getpid(),known_owned);owned=scope['bytes'];watch['lastOwnedCensus']=scope;watch['peakSummedOwnedRssBytes']=max(watch['peakSummedOwnedRssBytes'],owned)
     if owned>own:raise ValueError('sampled-owned-RSS-budget')
     watch['samples']+=1;watch['peakSharedConservativeBytes']=max(watch['peakSharedConservativeBytes'],accounted(now))
   except BaseException as e:
    watch['failure']=type(e).__name__+':'+str(e)
    if child:
     try:os.killpg(child.pid,signal.SIGKILL)
     except ProcessLookupError:pass
   finally:watch['cpuSeconds']=time.thread_time()-cpu
  thread=threading.Thread(target=watching,daemon=True);thread.start();node=[plan['tools']['node']['path'],'--max-old-space-size=384'];esbuild=plan['tools']['esbuild']['path'];types=[*node,plan['tools']['tsc']['path'],'--noEmit','--strict','--skipLibCheck','--module','ESNext','--moduleResolution','Bundler','--lib','ES2022,DOM','--typeRoots',plan['nodeTypeRoots'],'--types','node']
  if a.action=='controls':
   command('ownership-controls',[plan['tools']['python']['path'],'-B',str(H/'process_scope_test.py'),'-v'],10)
   text=(out/'ownership-controls.txt').read_text()
   if not re.search(r'Ran 8 tests\b',text)or not text.rstrip().endswith('OK'):raise ValueError('exact8-ownership-controls')
   r['ownershipAuthoredCounts']={'tests':8,'pass':8,'fail':0}
   command('bundle-controls',[esbuild,str(H/'controls.ts'),'--bundle','--platform=node','--format=cjs','--target=node22','--log-level=warning','--outfile='+str(out/'controls.cjs')],20)
   command('authored-controls',[*node,str(out/'controls.cjs')],30)
   text=(out/'authored-controls.txt').read_text();counts={k:int(re.search(r'(?:#|ℹ)\s+'+k+r'\s+(\d+)',text).group(1))for k in ['tests','pass','fail']};r['authoredCounts']=counts
   if counts!={'tests':16,'pass':16,'fail':0}:raise ValueError('exact16-authored-controls')
   command('binding-ES2017-types',[*types,'--target','ES2017',str(H/'controls.ts')],35)
   command('node-replay-types',[*types,'--target','ES2022',str(H/'replay.ts')],35)
  elif a.action=='prepare':
   command('bundle-analysis-source',[esbuild,str(H/'replay.ts'),'--bundle','--platform=node','--format=cjs','--target=node22','--log-level=warning','--metafile='+str(out/'metafile.json'),'--outfile='+str(out/'analysis.cjs')],40)
   meta=json.loads((out/'metafile.json').read_text());known={x['path']:x for x in plan['pins']}
   for file in meta['inputs']:
    p=str((H/file).resolve())if not Path(file).is_absolute()else str(Path(file).resolve())
    if p not in known:raise ValueError('unfrozen-bundle-source:'+p)
   r['analysisBundle']={'path':str(out/'analysis.cjs'),'realpath':str((out/'analysis.cjs').resolve()),'bytes':(out/'analysis.cjs').stat().st_size,'sha256':sha(out/'analysis.cjs')}
  else:
   bundle=admission['analysisBundle'];check(bundle);command('sealed-analysis',[*node,bundle['path'],str(H/'plan.json'),a.plan_sha256,str(out/'aggregate.json')],150)
   if json.loads((out/'aggregate.json').read_text())['status']!='COMPLETED-POST-ONLY-NO-APP-PROMOTION':raise ValueError('all-denominators-status')
  r['status']='passed'
 except BaseException as e:r.update(status='failed',reason=type(e).__name__+':'+str(e)[:512])
 finally:
  signal.alarm(0);stop.set()
  if thread:thread.join(2)
  try:
   signal.signal(signal.SIGALRM,alarm);signal.alarm(max(1,math.ceil(remaining())))
   r['cleanup']=cleanup(child);r['remainingOwned']=r['cleanup']['remaining_owned'];r['resourceWatch']=watch;r['finalAllLaunchedGroups']=groups(launched_groups);r['finalOwnedCensus']=census(os.getpid(),known_owned)
   if r['remainingOwned']or r['finalOwnedCensus']['ownedProcessCount']!=1 or not groups_safe(r['finalAllLaunchedGroups'])or thread and thread.is_alive()or watch['failure']:raise ValueError('final-owned-or-watch-failure')
   pins();r['sourcePostGuard']=True;r['finalDisk']=disk();r['finalCgroup']=snapshot();r['noNewOOM']=no_new_oom(baseline,r['finalCgroup']);r['retainedFiles']=[{'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}for p in sorted(out.rglob('*'))if p.is_file()and p.name!='receipt.json']
  except BaseException as e:r.update(status='failed',finalReason=type(e).__name__+':'+str(e)[:512])
  signal.alarm(0);r['wholeSeconds']=time.monotonic()-started
  if r['wholeSeconds']>=cap:r.update(status='failed',capExceeded=True)
  save()
  try:disk()
  except BaseException as e:r.update(status='failed',publicationDiskFailure=str(e));save()
  r['postWriteObservationSeconds']=time.monotonic()-started
  if r['postWriteObservationSeconds']>=cap:r.update(status='failed',capExceeded=True)
  save();terminal=time.monotonic()-started
  if terminal>=cap:r.update(status='failed',capExceeded=True);save()
 print(json.dumps({'status':r['status'],'output':str(out),'wholeSeconds':r['wholeSeconds'],'terminalObservedLowerBoundSeconds':terminal,'remainingOwned':r['remainingOwned'],'outerCallerDurationAlsoRequired':True}));return 0 if r['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
