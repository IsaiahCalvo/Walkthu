import argparse,ctypes,hashlib,json,os,resource,signal,subprocess,time
from pathlib import Path
START=time.monotonic();M=1024**2;G=1024**3
q=argparse.ArgumentParser();q.add_argument('--plan',type=Path,required=True);q.add_argument('--sha256',required=True);a=q.parse_args()
raw=a.plan.read_bytes();assert hashlib.sha256(raw).hexdigest()==a.sha256;p=json.loads(raw)
out=Path(p['output']);assert out.is_dir();os.sched_setaffinity(0,{0});resource.setrlimit(resource.RLIMIT_FSIZE,(4*M,4*M))
assert ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0)==0
known={};groups=set();samples=[];child=None;code=None;failure=None;compiled=[];pre=False;post=False;cleaning=False;interruptions=[]
def table():
 result={}
 for d in Path('/proc').glob('[0-9]*'):
  try:
   f=(d/'stat').read_text().rsplit(') ',1)[1].split();result[int(d.name)]={'parent':int(f[1]),'group':int(f[2]),'start_ticks':f[19],'rss':int(f[21])*os.sysconf('SC_PAGE_SIZE'),'state':f[0]}
  except (FileNotFoundError,ProcessLookupError):pass
 return result
def owned():
 t=table();selected={i for i,v in t.items()if v['parent']==os.getpid()or i in known and v['start_ticks']==known[i]['start_ticks']}
 while True:
  more={i for i,v in t.items()if v['parent']in selected}
  if more<=selected:break
  selected|=more
 for i in selected:known[i]=t[i];groups.add(t[i]['group'])
 return {i:t[i]for i in selected}
def sample(stage):
 s={k:int(v)for k,v in(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())};e={k:int(v)for k,v in(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())};t=table()
 r={'stage':stage,'elapsed_s':time.monotonic()-START,'memory_current':int(Path('/sys/fs/cgroup/memory.current').read_text()),'memory_stat':s,'events':e,'conservative':sum(s[k]for k in ['anon','shmem','kernel','file_dirty','file_writeback','unevictable']),'own_rss':sum(v['rss']for v in owned().values())+t[os.getpid()]['rss']};samples.append(r)
 assert not any(e[k]for k in ['oom','oom_kill','oom_group_kill']);assert r['own_rss']<128*M;assert r['conservative']+768*M+G<15*G
 assert sum(x.stat().st_size for x in out.rglob('*')if x.is_file())<4*M
 return r
def guard():
 assert a.plan.read_bytes()==raw
 for pin in p['pins']:
  with Path(pin['path']).open('rb')as f:assert hashlib.file_digest(f,'sha256').hexdigest()==pin['sha256'],pin['path']
def interrupted(number,_frame):
 interruptions.append(number)
 if not cleaning:raise InterruptedError(number)
signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted)
def publish(value):
 with (out/'receipt.pending').open('w')as f:json.dump(value,f,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
 os.replace(out/'receipt.pending',out/'receipt.json')
launch_table=table();launcher=int(os.environ['WALKTHU_LAUNCHER_PID']);outer={};cursor=os.getpid()
while cursor in launch_table:
 outer[cursor]=launch_table[cursor]
 if cursor==launcher:break
 cursor=launch_table[cursor]['parent']
assert launcher in outer
(out/'launch-epochs.json').write_text(json.dumps({'launcher_pid':launcher,'outer_epochs':outer},indent=2)+'\n')
publish({'status':'pending','plan_sha256':a.sha256})
try:
 first=sample('admission');assert first['conservative']+128*M+768*M+G<15*G
 guard();pre=True
 for pin in p['sources']:
  compile(Path(pin).read_text(),pin,'exec');compiled.append(pin)
 env=os.environ.copy();env.update(PYTHONDONTWRITEBYTECODE='1',TMPDIR=str(out/'temp'));(out/'temp').mkdir()
 with(out/'controls.log').open('xb')as log:
  child=subprocess.Popen([p['python'],'-B',p['check'],'-v'],env=env,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
  own=table()[os.getpid()];print(json.dumps({'started':True,'pid':os.getpid(),'epoch':own,'child_pid':child.pid,'plan_sha256':a.sha256}),flush=True)
  while child.poll()is None:
   sample('eleven-authored-resource-qualification-controls');assert time.monotonic()-START<7;time.sleep(.05)
  code=child.wait()
except BaseException as error:failure=repr(error)
finally:
 cleaning=True;cleanup_start=time.monotonic()
 for sig in [signal.SIGTERM,signal.SIGKILL]:
  current=owned()
  for group in {v['group']for v in current.values()}:
   try:os.killpg(group,sig)
   except ProcessLookupError:pass
  until=min(cleanup_start+3,time.monotonic()+1)
  while current and time.monotonic()<until:
   if child:child.poll()
   try:
    while os.waitpid(-1,os.WNOHANG)[0]:pass
   except ChildProcessError:pass
   current=owned();time.sleep(.01)
 cleanup_elapsed=time.monotonic()-cleanup_start
try:guard();post=True;sample('postguard')
except BaseException as error:failure=failure or repr(error)
t=table();absent={str(i):not(i in t and t[i]['start_ticks']==v['start_ticks'])for i,v in known.items()};group_absent={str(g):not any(v['group']==g for v in t.values())for g in groups};remaining=owned()
passed=code==0 and not failure and pre and post and len(compiled)==2 and not interruptions and not remaining and all(absent.values())and all(group_absent.values())and time.monotonic()-START<8
result={'schema':'walkthu-resource-qualification-controls/v1','status':'passed'if passed else'failed','plan_sha256':a.sha256,'actual_exit':code,'failure':failure,'source_pre_post_held':pre and post,'syntax_compiled':compiled,'controls_expected':11,'known_pid_epochs':known,'known_pid_absence':absent,'known_group_absence':group_absent,'remaining_owned':remaining,'cleanup_elapsed_s':cleanup_elapsed,'interruptions':interruptions,'samples':samples,'elapsed_s':time.monotonic()-START,'evidence_limits':['Actual AST-extracted read-only duplicate qualification helpers only; no real candidate source reads/hashes, unlink, materialization, build or estimator proof.','Resource and process ownership checks are sampled; host loss/SIGKILL can leave pending evidence.']}
publish(result)
print(json.dumps({'status':result['status'],'elapsed_s':time.monotonic()-START,'receipt':str(out/'receipt.json'),'receipt_sha256':hashlib.sha256((out/'receipt.json').read_bytes()).hexdigest(),'remaining_owned':owned()}),flush=True)
raise SystemExit(0 if passed and time.monotonic()-START<9 else 1)
