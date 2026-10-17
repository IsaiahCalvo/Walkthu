"""Independent actual full-gate caller; no invocation without exact frozen released plan."""
import time
START=time.monotonic()
import argparse,ctypes,hashlib,json,os,signal,subprocess
from pathlib import Path
M=1024**2
q=argparse.ArgumentParser();q.add_argument('--plan',required=True);q.add_argument('--sha256',required=True);q.add_argument('--source-commit',required=True);q.add_argument('--output-directory',required=True);q.add_argument('--other-future-growth-bytes',required=True,type=int);a=q.parse_args();assert a.other_future_growth_bytes>=256*M;BASE=Path(a.output_directory);assert BASE.is_absolute()and str(BASE).startswith('/workspace/scratch/walkthu-full-gate-current-observer-')and not BASE.exists();BASE.mkdir(mode=0o700);(BASE/'owned-temp').mkdir(mode=0o700);data=Path(a.plan).read_bytes();assert hashlib.sha256(data).hexdigest()==a.sha256;p=json.loads(data);assert p['source_commit']==a.source_commit and p['release']is True and p['projected_extra_bytes']==3*1024**3 and p['workers']==1 and p['node_options']=='--max-old-space-size=2048'
os.sched_setaffinity(0,{1,2,3,4});assert ctypes.CDLL(None).prctl(36,1,0,0,0)==0
known={};groups=set();samples=[];failure=None;child=None;code=None

def sample(stage):
 s=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());e=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines());r={'elapsed_s':time.monotonic()-START,'stage':stage,'conservative':sum(int(s[k])for k in('anon','shmem','kernel')),'oom':{k:int(e[k])for k in('oom','oom_kill','oom_group_kill')},'free':{f:os.statvfs(f).f_bavail*os.statvfs(f).f_frsize for f in('/tmp','/workspace')}};samples.append(r)
 assert len(samples)<=8000 and not any(r['oom'].values())and r['conservative']<15*1024**3 and r['free']['/tmp']>=512*M and r['free']['/workspace']>=128*M
 return r

def table():
 result={}
 for d in Path('/proc').glob('[0-9]*'):
  try:f=(d/'stat').read_text().rsplit(') ',1)[1].split();result[int(d.name)]={'start_ticks':f[19],'parent':int(f[1]),'group':int(f[2]),'state':f[0]}
  except FileNotFoundError:pass
 return result

def owned():
 t=table();selected={i for i,v in t.items()if v['parent']==os.getpid()or i in known and v['start_ticks']==known[i]['start_ticks']};changed=True
 while changed:
  more={i for i,v in t.items()if v['parent']in selected};changed=bool(more-selected);selected|=more
 for i in selected:known[i]=t[i];groups.add(t[i]['group'])
 return {i:t[i]for i in selected}

def absent(g):
 try:os.killpg(g,0);return False
 except ProcessLookupError:return True
 except OSError:return 'UNKNOWN'

def sha(f):
 with Path(f).open('rb')as stream:return hashlib.file_digest(stream,'sha256').hexdigest()

def source_tools():
 assert Path(a.plan).read_bytes()==data
 for pin in p['tools'].values():assert sha(pin['path'])==pin['sha256']

first=sample('fresh-admission');assert first['conservative']+3*1024**3+a.other_future_growth_bytes<15*1024**3 and first['free']['/workspace']>=419430400
source_tools();args=['/usr/bin/timeout','--signal=TERM','--kill-after=2s','3738s','/bin/bash','-c','time -p "$@"','full-gate',p['tools']['python']['path'],'-B',p['tools']['wrapper']['path'],'--plan',a.plan,'--plan-sha256',a.sha256]
env={k:v for k,v in os.environ.items()if k not in('PYTHONPATH','PYTHONHOME','PYTHONSTARTUP','LD_PRELOAD','LD_LIBRARY_PATH','NODE_OPTIONS','NODE_PATH','TMPDIR','TMP','TEMP','NODE_COMPILE_CACHE')};temp=str(BASE/'owned-temp');env.update(TMPDIR=temp,TMP=temp,TEMP=temp,NODE_COMPILE_CACHE=str(BASE/'owned-temp/node-compile-cache'),PYTHONDONTWRITEBYTECODE='1')
with(BASE/'stdout.txt').open('xb')as stdout,(BASE/'stderr-time.txt').open('xb')as stderr:
 try:
  child=subprocess.Popen(args,cwd=p['root'],env=env,stdout=stdout,stderr=stderr,start_new_session=True);owned();print(json.dumps({'actual_started':True,'child_pid':child.pid,'known':known,'plan_sha256':a.sha256,'source_commit':a.source_commit}),flush=True)
  while child.poll()is None:owned();sample('actual-wrapper');assert time.monotonic()-START<3708;time.sleep(.5)
  code=child.wait()
 except BaseException as e:failure=repr(e)
 finally:
  for sig in(signal.SIGTERM,signal.SIGKILL):
   current=owned()
   if current:
    for g in{v['group']for v in current.values()}:
     try:os.killpg(g,sig)
     except ProcessLookupError:pass
    end=time.monotonic()+(20 if sig==signal.SIGTERM else 2)
    while time.monotonic()<end and owned():
     if child:child.poll()
     try:
      while True:
       reaped,status=os.waitpid(-1,os.WNOHANG)
       if not reaped:break
       if child is not None and reaped==child.pid:child.returncode=os.waitstatus_to_exitcode(status)
     except ChildProcessError:pass
     if not samples or time.monotonic()-START-samples[-1]['elapsed_s']>=.5:
      try:sample('owned-cleanup')
      except BaseException as e:failure=failure or repr(e)
     time.sleep(.05)
  if child and code is None:code=child.poll()
remaining=owned();current=table();pid_absence={str(i):not(i in current and current[i]['start_ticks']==v['start_ticks'])for i,v in known.items()};group_absence={str(g):absent(g)for g in groups}
result={'schema':'walkthu-full-gate-current-independent-terminal/v1','status':'failed','actual_tool_exit':code,'failure':failure,'source_commit':a.source_commit,'plan_sha256':a.sha256,'initial_joint_forecast_bytes':3*1024**3+a.other_future_growth_bytes,'runtime_guard':'actual conservative15GiB; initial explicit other growth is a forecast, not a quota; any additional job requires parent re-admission','known_PID_start_identities':known,'old_PIDs_absent':pid_absence,'groups_absent':group_absence,'remaining_owned':remaining,'argv':args,'observer_source_sha256':sha(__file__),'output':str(BASE)}
try:
 source_tools();sample('post-source-and-cleanup');result['source_tool_pre_post_held']=True
 lines=(BASE/'stdout.txt').read_text().strip().splitlines();terminal=json.loads(lines[-1]);receipt=Path(terminal['receipt']);r=json.loads(receipt.read_bytes());assert sha(receipt)==terminal['receipt_sha256'];assert code==0 and failure is None and not remaining and all(pid_absence.values())and all(v is True for v in group_absence.values())and terminal['status']=='passed'and terminal['within3740']is True and terminal['remaining_owned']==[] and r['status']=='passed'and r['plan_sha256']==a.sha256
 result.update(status='passed',wrapper_terminal=terminal,wrapper_receipt_sha256=sha(receipt),wrapper_receipt=str(receipt))
except BaseException as e:result['post_failure']=repr(e)
result.update(prepublication_scoped_elapsed_s=time.monotonic()-START,scope='caller entry through command return/cleanup/source/resource checks; publication tail separately checked below',samples=samples,Bash_time=(BASE/'stderr-time.txt').read_text());(BASE/'terminal.json').write_text(json.dumps(result,indent=2)+'\n')
try:
 sample('after-terminal-publication');assert time.monotonic()-START<3740;os.set_blocking(1,False);line=(json.dumps({'status':result['status'],'actual_tool_exit':code,'checked_elapsed_s':time.monotonic()-START,'terminal':str(BASE/'terminal.json'),'sha256':sha(BASE/'terminal.json')})+'\n').encode();assert os.write(1,line)==len(line);sample('after-stdout');assert time.monotonic()-START<3740
except BaseException:raise SystemExit(1)
raise SystemExit(0 if result['status']=='passed'else 1)
