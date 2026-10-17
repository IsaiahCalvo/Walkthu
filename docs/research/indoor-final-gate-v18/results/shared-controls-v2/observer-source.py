import time
START=time.monotonic()
import ctypes,hashlib,json,os,resource,signal,subprocess
from pathlib import Path
M=1024**2
OUT=Path(__file__).resolve().parent; H=Path('/workspace/scratch/indoor-final-gate-v18-current/docs/research/indoor-final-gate-v18');PLAN=H/'shared-controls-plan.json';SHA='9f2181cede14d8845bce48208b25acf1a498867b8df3216a064871d52330f5f9'
resource.setrlimit(resource.RLIMIT_AS,(128*M,128*M));resource.setrlimit(resource.RLIMIT_FSIZE,(8*M,8*M));os.sched_setaffinity(0,{1});assert ctypes.CDLL(None).prctl(36,1,0,0,0)==0
b=PLAN.read_bytes();assert hashlib.sha256(b).hexdigest()==SHA;p=json.loads(b);owned={};groups=set();samples=[]
def sources():
 assert PLAN.read_bytes()==b
 for n,v in p['source_pins'].items():
  data=(H/n).read_bytes();assert len(data)==v['bytes']and hashlib.sha256(data).hexdigest()==v['sha256']
def sample():
 s=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());e=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines());r={'elapsed_s':time.monotonic()-START,'conservative':sum(int(s[k])for k in('anon','shmem','kernel')),'oom':{k:int(e[k])for k in('oom','oom_kill','oom_group_kill')},'free':{x:os.statvfs(x).f_bavail*os.statvfs(x).f_frsize for x in('/tmp','/workspace')}};samples.append(r);assert not any(r['oom'].values())and r['conservative']+512*M<15*1024**3 and r['free']['/tmp']>=512*M and r['free']['/workspace']>=128*M;return r
def table():
 t={}
 for x in Path('/proc').glob('[0-9]*'):
  try:f=(x/'stat').read_text().rsplit(') ',1)[1].split();t[int(x.name)]={'start_ticks':f[19],'parent':int(f[1]),'group':int(f[2]),'state':f[0]}
  except FileNotFoundError:pass
 return t
def scan():
 t=table();ids={i for i,v in t.items()if v['parent']==os.getpid()or i in owned and v['start_ticks']==owned[i]['start_ticks']};changed=True
 while changed:
  more={i for i,v in t.items()if v['parent']in ids};changed=bool(more-ids);ids|=more
 for i in ids:owned[i]=t[i];groups.add(t[i]['group'])
 return {i:t[i]for i in ids}
def absent(g):
 try:os.killpg(g,0);return False
 except ProcessLookupError:return True
 except OSError:return 'UNKNOWN'
sources();sample();args=['/usr/bin/timeout','--signal=TERM','--kill-after=2s','28s','/bin/bash','-c','time -p "$@"','artifact-controls','taskset','-c','1','/usr/bin/python3','-B',str(H/'shared_controls.py')];env={k:v for k,v in os.environ.items()if k not in('PYTHONPATH','PYTHONHOME','PYTHONSTARTUP','LD_PRELOAD','LD_LIBRARY_PATH')};env['PYTHONDONTWRITEBYTECODE']='1';failure=None
with(OUT/'stdout.txt').open('xb')as log,(OUT/'stderr-time.txt').open('xb')as err:
 child=subprocess.Popen(args,cwd=H,env=env,stdout=log,stderr=err,start_new_session=True);scan()
 try:
  while child.poll()is None:scan();sample();assert time.monotonic()-START<28;time.sleep(.05)
  code=child.wait()
 except BaseException as e:
  failure=repr(e)
  for sig in(signal.SIGTERM,signal.SIGKILL):
   for g in{v['group']for v in scan().values()}:
    try:os.killpg(g,sig)
    except ProcessLookupError:pass
   try:child.wait(timeout=.5)
   except subprocess.TimeoutExpired:pass
  code=child.poll()
scan()
try:
 while os.waitpid(-1,os.WNOHANG)[0]>0:pass
except ChildProcessError:pass
sources();final=sample();now=table();gone={str(i):not(i in now and now[i]['start_ticks']==v['start_ticks'])for i,v in owned.items()};ga={str(g):absent(g)for g in groups};whole=time.monotonic()-START
result={'schema':'walkthu-authored-control-independent-tool/v1','actual_tool_exit':code,'actual_whole_s':whole,'whole_clock_scope':'caller module entry before admission through source/cleanup/final resource observation; output publication tail requires real external exit0','failure':failure,'plan_sha256':SHA,'source_pre_post_held':True,'known_PID_start_identities':owned,'old_PIDs_absent':gone,'groups_absent':ga,'samples':samples,'argv':args,'control_stdout':(OUT/'stdout.txt').read_text(),'Bash_time':(OUT/'stderr-time.txt').read_text(),'own_observer_source_sha256':hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),'output':str(OUT)}
(OUT/'tool.json').write_text(json.dumps(result,indent=2)+'\n');sample();assert code==0 and failure is None and all(gone.values())and all(v is True for v in ga.values())and time.monotonic()-START<30
print(json.dumps({'actual_tool_exit':code,'actual_whole_before_stdout_s':time.monotonic()-START,'output':str(OUT),'groups_absent':ga}),flush=True)
