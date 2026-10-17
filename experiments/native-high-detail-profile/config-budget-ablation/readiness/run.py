"""MIT. One bounded saved-output postanalysis; no estimator/GT/WASM execution."""
from pathlib import Path
import ctypes,hashlib,json,os,resource,signal,subprocess,sys,time,uuid
START=time.monotonic();H=Path(__file__).resolve().parent;sys.dont_write_bytecode=True
sys.path.insert(0,str(H.parents[2]/'original-flow-packaged-replay'))
from stage import cleanup,children
from resources import snapshot,accounted,no_new_oom,watch_guard,ANON_LIMIT
expected=sys.argv[1];plan=json.loads((H/'plan.json').read_text());OUT=Path('/tmp/walkthu-native-high-detail-profile-external')/('readiness-'+str(uuid.uuid4()));OUT.mkdir();deadline=START+180;groups=[];owned=[];before=None
r={'schema':'high-detail-prospective-readiness-stage/v1','status':'pending','uuid':OUT.name,'planSha256':expected,'wholeCapSeconds':180,'stages':[],'remainingOwned':None,'GTRead':False,'estimatorExecuted':False,'wasmExecuted':False,'sourceRoot':str(H),'output':str(OUT)}
def sha(p):
 h=hashlib.sha256()
 with Path(p).open('rb')as f:
  for b in iter(lambda:f.read(1048576),b''):
   if time.monotonic()>deadline:raise TimeoutError('whole180-source-guard')
   h.update(b)
 return h.hexdigest()
def save():(OUT/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
def guard():
 if sha(H/'plan.json')!=expected or str(H)!=plan['executionRoot']:raise ValueError('exact-plan-and-tree')
 for x in plan['pins']:
  f=Path(x['path'])
  if f.stat().st_size!=x['bytes']or sha(f)!=x['sha256']or str(f.resolve())!=x['realpath']:raise ValueError('frozen-pin:'+str(f))
def disk():
 for name,reserve in [('/tmp',536870912),('/workspace',134217728)]:
  s=os.statvfs(name)
  if s.f_bavail*s.f_frsize<reserve:raise ValueError('disk-reserve:'+name)
 if sum(f.stat().st_size for f in OUT.rglob('*')if f.is_file())>67108864:raise ValueError('sanitized-output64MiB')
def watch():
 now=snapshot();watch_guard(before,now);disk();r['peakConservativeBytes']=max(r.get('peakConservativeBytes',0),accounted(now))
 if time.monotonic()>deadline-15:raise TimeoutError('execution-reserve15')
def command(name,argv,cap):
 guard();watch();at=time.monotonic();stage={'name':name,'argv':argv,'capSeconds':cap,'status':'launch-attempted'};r['stages'].append(stage);save();p=None
 try:
  with(OUT/(name+'.txt')).open('xb')as log:
   def limits():resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_FSIZE,(33554432,33554432))
   p=subprocess.Popen(argv,cwd=H,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**os.environ,'NODE_OPTIONS':'--max-old-space-size=256','PYTHONDONTWRITEBYTECODE':'1'});owned.append(p);groups.append(p.pid);stage['PG']=p.pid;save()
   while True:
    pid,status,usage=os.wait4(p.pid,os.WNOHANG)
    if pid:
     p.returncode=os.waitstatus_to_exitcode(status);stage['exitCode']=p.returncode;stage['rusage']={'maxRssLinuxKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime};break
    watch()
    if time.monotonic()-at>=cap:raise TimeoutError('phase-cap:'+name)
    time.sleep(.5)
  if p.returncode!=0:raise ValueError('child-failed:'+name)
  stage['status']='passed'
 finally:
  stage['wholeSeconds']=time.monotonic()-at;stage['cleanup']=cleanup(p);save()
  if stage['cleanup']['remaining_owned']or p and stage['cleanup']['group_absent']is not True:raise ValueError('strict-phase-cleanup')
save()
try:
 os.sched_setaffinity(0,{2});signal.signal(signal.SIGALRM,lambda *_:(_ for _ in ()).throw(TimeoutError('whole180')));signal.alarm(170)
 if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-subreaper')
 guard();disk();before=snapshot();no_new_oom(before,before);r['forecast']={'sharedBytes':accounted(before),'ownEstimateBytes':536870912,'minorReserveBytes':536870912,'forecastBytes':accounted(before)+1073741824,'limitBytes':ANON_LIMIT,'notHardQuota':True}
 if r['forecast']['forecastBytes']>=ANON_LIMIT:raise ValueError('fresh15GiB-admission')
 r['sourcePreGuard']=True;node=plan['tools']['node']['path'];esbuild=plan['tools']['esbuild']['path'];common=['--bundle','--platform=node','--format=cjs','--target=node22','--log-level=error'];print(json.dumps({'started':str(OUT),'plan':expected}),flush=True)
 command('bundle-controls',[esbuild,str(H/'controls.ts'),*common,'--outfile='+str(OUT/'controls.cjs'),'--metafile='+str(OUT/'controls-meta.json')],20)
 command('controls',[node,'--max-old-space-size=256',str(OUT/'controls.cjs')],30)
 text=(OUT/'controls.txt').read_text();assert '# tests 26\n'in text and '# pass 26\n'in text and '# fail 0\n'in text,'all26-control-denominators'
 command('bundle-evaluator',[esbuild,str(H/'cli.ts'),*common,'--outfile='+str(OUT/'evaluator.cjs'),'--metafile='+str(OUT/'evaluator-meta.json')],20)
 known={str(Path(x['path']).resolve())for x in plan['pins']}
 for file in ['controls-meta.json','evaluator-meta.json']:
  meta=json.loads((OUT/file).read_text())
  for name in meta['inputs']:assert str((H/name).resolve())in known,'actual-bundler-input-closure'
 command('actual-readiness',[node,'--max-old-space-size=256',str(OUT/'evaluator.cjs'),str(H/'plan.json'),expected,str(OUT/'aggregate.json')],60)
 a=json.loads((OUT/'aggregate.json').read_text());assert a['status']=='completed-ideal-user-readiness-software-only'and a['decodedSourceRecords']==1208 and a['engineQueries']==6040 and a['independentPrefixRecordComparisons']==2020
 r['status']='passed'
except BaseException as e:r.update(status='failed',reason=type(e).__name__+':'+str(e)[:600])
finally:
 signal.alarm(0)
 try:
  r['cleanups']=[cleanup(p)for p in owned];r['remainingOwned']=children();assert not r['remainingOwned']and all(c['group_absent']is True and not c['remaining_owned']for c in r['cleanups']);guard();disk();r['sourcePostGuard']=True
  if before:r['noNewOOM']=no_new_oom(before,snapshot())
  r['retainedFiles']=[{'path':str(f),'bytes':f.stat().st_size,'sha256':sha(f)}for f in sorted(OUT.rglob('*'))if f.is_file()and f.name!='receipt.json']
 except BaseException as e:r.update(status='failed',finalReason=type(e).__name__+':'+str(e)[:400])
 r['wholeSeconds']=time.monotonic()-START
 if r['wholeSeconds']>=180:r.update(status='failed',capExceeded=True)
 save();r['postWriteObservedSeconds']=time.monotonic()-START
 if r['postWriteObservedSeconds']>=180:r.update(status='failed',capExceeded=True)
 save();print(json.dumps({'status':r['status'],'output':str(OUT),'wholeSeconds':r['wholeSeconds'],'remainingOwned':r['remainingOwned']}))
raise SystemExit(0 if r['status']=='passed'else 1)
