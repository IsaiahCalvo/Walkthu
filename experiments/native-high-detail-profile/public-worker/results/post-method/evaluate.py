"""MIT. Postsealed pure fixed-engine analysis only; no module/GT/estimator execution."""
from pathlib import Path
import ctypes,hashlib,json,os,resource,signal,subprocess,sys,time
started=time.monotonic();deadline=started+60;os.sched_setaffinity(0,{2});H=Path(__file__).resolve().parents[2];R=H.parents[2];sys.dont_write_bytecode=True;sys.path.insert(0,str(R/'experiments/original-flow-packaged-replay'))
from stage import cleanup,children
from resources import snapshot,accounted,no_new_oom,watch_guard,ANON_LIMIT
folder=Path(sys.argv[1]);manifest=Path(sys.argv[2]);out=folder/'post';out.mkdir();seal=folder/'post-seal.json';plan=H/'plan.json';m=json.loads(manifest.read_text());s=json.loads(seal.read_text());p=json.loads(plan.read_text());r={'status':'pending','GTRead':False,'estimatorRerun':False,'moduleExecution':False,'expectedSchedules':4,'expectedRateCases':4,'expectedScheduleResults':16,'sourceWholeStatus':s['sourceWholeStatus']};child=None
sha=lambda q:hashlib.sha256(Path(q).read_bytes()).hexdigest()
inputs=[s['sourceReceipt'],s['summary'],s['sourcePlan'],{'path':str(manifest.parent/'post.mjs'),**m['files']['post.mjs']},p['tools']['node']]+[v['rows']for v in s['cases'].values()if v['rows']]
for q in [Path(__file__),seal,manifest]:inputs.append({'path':str(q),'bytes':q.stat().st_size,'sha256':sha(q)})
(out/'input-seal.json').write_text(json.dumps({'inputs':inputs,'schedules':p['fixSchedules'],'method':'entire acknowledged nominal201+prefix101 at both rates; fixed4schedules; no reference/source rewrite'},indent=2)+'\n')
def save():(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
def guard():
 for item in inputs:
  q=Path(item['path'])
  if time.monotonic()>=deadline:raise TimeoutError('inclusive-post60')
  if q.stat().st_size!=item['bytes']or sha(q)!=item['sha256']:raise ValueError('sealed-input-identity')
def disk():
 for location,reserve in [('/tmp',536870912),('/workspace',134217728)]:
  st=os.statvfs(location)
  if st.f_bavail*st.f_frsize<reserve:raise ValueError('disk-reserve')
try:
 signal.signal(signal.SIGALRM,lambda *_:(_ for _ in ()).throw(TimeoutError('post60')));signal.alarm(50)
 if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-subreaper')
 guard();disk();before=snapshot();no_new_oom(before,before);r['forecastBytes']=accounted(before)+1342177280+134217728
 if r['forecastBytes']>ANON_LIMIT:raise ValueError('fresh-shared15GiB')
 r['preGuard']=True;cmd=[p['tools']['node']['path'],'--max-old-space-size=256',str(manifest.parent/'post.mjs'),str(plan),str(seal),str(out/'aggregate.json')];r['argv']=cmd
 with(out/'stdout.txt').open('xb')as log:
  child=subprocess.Popen(cmd,stdout=log,stderr=subprocess.STDOUT,start_new_session=True);r['ownedPG']=child.pid;save()
  while True:
   pid,status,usage=os.wait4(child.pid,os.WNOHANG)
   if pid:child.returncode=os.waitstatus_to_exitcode(status);r['exitCode']=child.returncode;r['maxRssLinuxKiB']=usage.ru_maxrss;break
   watch_guard(before,snapshot());disk()
   if time.monotonic()-started>45:raise TimeoutError('post-child45')
   time.sleep(.5)
 if child.returncode!=0:raise ValueError('post-child-failed')
 a=json.loads((out/'aggregate.json').read_text());r['actualScheduleResults']=sum(len(c['schedules'])for c in a['results'].values());assert r['actualScheduleResults']==16;r['status']='passed'
except BaseException as e:r.update(status='failed',error=type(e).__name__+':'+str(e))
finally:
 signal.alarm(0)
 try:r['cleanup']=cleanup(child);guard();disk();r['noNewOOM']=no_new_oom(before,snapshot());r['postGuard']=True;assert not r['cleanup']['remaining_owned']and(child is None or r['cleanup']['group_absent']is True)
 except BaseException as e:r.update(status='failed',finalError=type(e).__name__+':'+str(e))
 r['wholeSeconds']=time.monotonic()-started
 if r['wholeSeconds']>=60:r.update(status='failed',capExceeded=True)
 save();print(json.dumps({'status':r['status'],'output':str(out),'wholeSeconds':r['wholeSeconds'],'cleanup':r.get('cleanup')}))
raise SystemExit(0 if r['status']=='passed'else 1)
