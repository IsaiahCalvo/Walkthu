"""MIT. Separately sealed post-only evaluation; no WASM, images, GT or replay."""
from pathlib import Path
import ctypes,hashlib,json,os,resource,signal,subprocess,sys,threading,time,uuid
H=Path(__file__).resolve().parent;G=H.parents[1];B=G.parent
sys.path[:0]=[str(B),str(G)]
from resources import snapshot,accounted,ANON_LIMIT,no_new_oom,watch_guard
from stage import cleanup,children
started=time.monotonic();deadline=started+60;os.sched_setaffinity(0,{2});out=Path('/tmp/walkthu-original-flow-packaged-replay-external')/('grid32-node-post-'+str(uuid.uuid4()));out.mkdir();r={'status':'pending','wholeCapSeconds':60,'GTRead':False,'estimatorRerun':False,'output':str(out),'commands':[]};child=None;stop=threading.Event();thread=None
save=lambda:(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
def sha(p):
 h=hashlib.sha256()
 with Path(p).open('rb')as f:
  for b in iter(lambda:f.read(65536),b''):
   if time.monotonic()>=deadline:raise TimeoutError('post-whole60')
   h.update(b)
 return h.hexdigest()
def verify():
 for p in pins:
  if Path(p['path']).stat().st_size!=p['bytes']or sha(p['path'])!=p['sha256']:raise ValueError('post-sealed-byte-identity')
def disk():
 sizes=[p.stat().st_size for p in out.rglob('*')if p.is_file()];v=os.statvfs(out)
 if sum(sizes)>134217728 or any(x>33554432 for x in sizes)or v.f_bavail*v.f_frsize<536870912:raise ValueError('post-output-reserve')
def command(argv,name):
 global child
 before=time.monotonic()
 with(out/(name+'.txt')).open('xb')as log:
  child=subprocess.Popen(argv,cwd=H,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,env={**os.environ,'NODE_OPTIONS':'--max-old-space-size=256'})
  record={'argv':argv,'ownedPG':child.pid};r['commands'].append(record);save()
  try:record['exitCode']=child.wait(timeout=max(.01,min(25,deadline-time.monotonic()-5)))
  finally:record['cleanup']=cleanup(child);record['wallSeconds']=time.monotonic()-before;save()
  if record.get('exitCode')!=0 or record['cleanup']!={'remaining_owned':[],'group_absent':True}:raise ValueError('post-command-or-cleanup')
try:
 signal.signal(signal.SIGALRM,lambda *_:(_ for _ in ()).throw(TimeoutError('post-whole60')));signal.alarm(55)
 plan=json.loads((H/'plan.json').read_text());freeze=json.loads((H/'freeze.json').read_text());r['planSha256']=sha(H/'plan.json');pins=freeze['inputs'];verify();r['sourcePreGuard']=True
 if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('post-fresh-subreaper')
 baseline=snapshot();no_new_oom(baseline,baseline);guest=Path('/proc/344932');fields=(guest/'stat').read_text().rsplit(')',1)[1].split()
 if fields[19]!='15888597':raise ValueError('guest-owner-changed')
 rss=int(next(s.split()[1]for s in(guest/'status').read_text().splitlines()if s.startswith('VmRSS:')))*1024;r['admission']={'currentConservative':accounted(baseline),'remainingGuestGrowth':max(0,3758096384-rss),'NodeHelperEstimate':402653184,'root128MiB':134217728};r['admission']['projected']=sum(r['admission'].values())
 if r['admission']['projected']>ANON_LIMIT:raise ValueError('post-admission15GiB')
 disk();save()
 def watch():
  try:
   while not stop.wait(.5):watch_guard(baseline,snapshot());disk()
  except BaseException as e:
   r['watchFailure']=str(e)
   if child:
    try:os.killpg(child.pid,signal.SIGKILL)
    except ProcessLookupError:pass
 thread=threading.Thread(target=watch,daemon=True);thread.start()
 command([plan['esbuild']['path'],str(H/'cli.ts'),'--bundle','--platform=node','--format=cjs','--outfile='+str(out/'evaluator.cjs'),'--metafile='+str(out/'meta.json')],'bundle')
 command([plan['node']['path'],'--max-old-space-size=256',str(out/'evaluator.cjs'),str(H/'plan.json'),str(out/'aggregate.json')],'evaluate')
 r['status']='post-only-completed'
except BaseException as e:r.update(status='failed',error=type(e).__name__+':'+str(e))
finally:
 signal.alarm(0);stop.set()
 if thread:thread.join(2)
 try:
  signal.alarm(max(1,int(deadline-time.monotonic())));r['cleanup']=cleanup(child);verify();r['sourcePostGuard']=True;r['noNewOOM']=no_new_oom(baseline,snapshot());disk()
  if children()or r.get('watchFailure')or r['cleanup']!={'remaining_owned':[],'group_absent':True}:raise ValueError('post-final-owned-or-watch')
 except BaseException as e:r.update(status='failed',finalError=str(e))
 signal.alarm(0);r['wholeSeconds']=time.monotonic()-started
 if r['wholeSeconds']>=60:r['status']='failed';r['capExceeded']=True
 save();print(json.dumps({'status':r['status'],'output':str(out),'wholeSeconds':r['wholeSeconds']}))
sys.exit(0 if r['status']=='post-only-completed'else 1)
