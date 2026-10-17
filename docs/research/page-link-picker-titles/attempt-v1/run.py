import time
START=time.monotonic()
import ctypes,hashlib,json,os,resource,signal,subprocess,sys
from pathlib import Path
O=Path(__file__).parent;pb=(O/'plan.json').read_bytes();p=json.loads(pb);M=1024**2
os.sched_setaffinity(0,{p['cpu']});resource.setrlimit(resource.RLIMIT_FSIZE,(8*M,8*M));resource.setrlimit(resource.RLIMIT_CORE,(0,0));assert ctypes.CDLL(None).prctl(36,1,0,0,0)==0
r={'schema':'walkthu-page-link-titles-actual/v1','status':'failed','plan_sha256':hashlib.sha256(pb).hexdigest(),'source_commit':p['source_commit'],'commands':[],'samples':[],'source_pre_held':False,'source_post_held':False,'groups':[],'no_browser_no_fullviewer_no_build':True};child=None;pg=None;base=None

def guard():
 global base
 assert time.monotonic()-START<120,'whole-cap'
 st=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());ev=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines());oom={k:int(ev[k])for k in ('oom','oom_kill','oom_group_kill')};used=sum(int(st[k])for k in ('anon','shmem','kernel'));free={x:os.statvfs(x).f_bavail*os.statvfs(x).f_frsize for x in ('/tmp','/workspace')}
 if base is None:base=oom
 r['samples'].append({'elapsed_s':time.monotonic()-START,'conservative_bytes':used,'oom':oom,'free':free})
 assert not any(oom.values())and oom==base,'OOM-counter'
 assert used+p['other_growth_bytes']+256*M<15*1024**3,'forecast15GiB'
 assert free['/tmp']>=512*M and free['/workspace']>=128*M,'filesystem-reserve'

def sources():
 assert (O/'plan.json').read_bytes()==pb
 for name,pin in p['known_source_pins'].items():
  b=Path(name).read_bytes();assert len(b)==pin['bytes']and hashlib.sha256(b).hexdigest()==pin['sha256'],name

def absent(group):
 try:os.killpg(group,0);return False
 except ProcessLookupError:return True
 except OSError:return 'UNKNOWN'

try:
 guard();sources();r['source_pre_held']=True
 for c in p['commands']:
  guard();at=time.monotonic();cr={'name':c['name'],'argv':c['argv'],'cap_s':c['cap_s'],'exit':None};r['commands'].append(cr)
  env={k:v for k,v in os.environ.items()if k not in ('NODE_OPTIONS','NODE_PATH','LD_PRELOAD','LD_LIBRARY_PATH')};env.update(TMPDIR=str(O),NO_COLOR='1')
  with(O/(c['name']+'.txt')).open('xb')as f:
   child=subprocess.Popen(c['argv'],cwd=p['cwd'],env=env,stdout=f,stderr=subprocess.STDOUT,start_new_session=True);pg=child.pid;r['groups'].append(pg);cr['PID']=pg
   while True:
    try:cr['exit']=child.wait(timeout=.5);break
    except subprocess.TimeoutExpired:
     guard();assert time.monotonic()-at<c['cap_s'],'phase-cap'
  cr['wall_s']=time.monotonic()-at;assert cr['wall_s']<c['cap_s'],'observed-phase-cap';assert cr['exit']==0,'command-failed';guard();assert absent(pg)is True,'group-remains';child=None;pg=None
 sources();r['source_post_held']=True;r['status']='passed'
except BaseException as e:r.update(error_class=type(e).__name__,error=str(e)[:250])
finally:
 if child is not None:
  for sig in (signal.SIGTERM,signal.SIGKILL):
   if child.poll()is None:
    try:os.killpg(pg,sig)
    except ProcessLookupError:pass
    try:child.wait(timeout=1)
    except subprocess.TimeoutExpired:pass
  until=time.monotonic()+2
  while time.monotonic()<until:
   try:
    while os.waitpid(-1,os.WNOHANG)[0]>0:pass
   except ChildProcessError:pass
   if absent(pg)is True:break
   time.sleep(.05)
 r['group_absence']={str(g):absent(g)for g in r['groups']}
 if not all(x is True for x in r['group_absence'].values()):r['status']='failed'
 try:sources();guard()
 except BaseException as e:r.update(status='failed',final_error=type(e).__name__+':'+str(e)[:100])
 r['elapsed_before_receipt_s']=time.monotonic()-START;(O/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
try:
 guard();os.set_blocking(1,False);b=(json.dumps({'status':r['status'],'receipt':str(O/'receipt.json'),'sha256':hashlib.sha256((O/'receipt.json').read_bytes()).hexdigest(),'checked_elapsed_s':time.monotonic()-START})+'\n').encode();assert os.write(1,b)==len(b);guard()
except BaseException:sys.exit(1)
sys.exit(0 if r['status']=='passed'else 1)
