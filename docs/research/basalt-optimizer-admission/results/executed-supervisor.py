import ctypes,hashlib,json,os,signal,subprocess,time,uuid
from pathlib import Path
ROOT=Path('/workspace/scratch/indoor-basalt-optimizer-admission');HERE=ROOT/'experiments/basalt-optimizer-admission';PLAN=HERE/'plan.json';EXPECTED='4bd8cf15947820feedf596f76fde6783f7651f51915d0827641dac1e8807ab5a'
OUT=Path('/tmp/walkthu-basalt-optimizer-admission')/uuid.uuid4().hex;OUT.mkdir(parents=True);START=time.monotonic();groups=[]
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
r={'protocol':'walkthu-basalt-optimizer-admission-execution/v1','status':'pending','plan_sha256':EXPECTED,'whole_cap_s':90,'cpu':0,'stages':[],'memory':[],'GTRead':False,'estimatorRerun':False,'saved_metadata_parsed':False,'raw_coordinates_exported':False,'contention':'JS compiler CPU2 and Mono NodeCPU3 active; shared cgroup, no performance/reservation claim','supervisor_sha256':sha(__file__)}
def save():(OUT/'receipt.json').write_text(json.dumps(r,indent=2,allow_nan=False)+'\n')
def pin(p):
 p=Path(p)
 if p.is_symlink()or not p.is_file()or p.stat().st_size>32*1024**2:raise ValueError('regular bounded input')
 return {'bytes':p.stat().st_size,'sha256':sha(p)}
def guard():
 if sha(PLAN)!=EXPECTED:raise ValueError('plan changed')
 for p in plan['sources']+[plan['receipt'],plan['sourceManifest']]+[x['rows']for x in plan['cases'].values()]:
  if pin(p['path'])!={k:p[k]for k in['bytes','sha256']}:raise ValueError('source or input changed:'+p['path'])
 st=Path(plan['python']['path']).stat();expected=plan['python']['stat']
 if st.st_size!=expected['bytes']or st.st_mtime_ns!=expected['mtime_ns']or st.st_ino!=expected['inode']:raise ValueError('tool stat changed')
def mem():
 c=Path('/sys/fs/cgroup');s=dict((k,int(v))for k,v in map(str.split,(c/'memory.stat').read_text().splitlines()));e=dict((k,int(v))for k,v in map(str.split,(c/'memory.events').read_text().splitlines()));return {'current':int((c/'memory.current').read_text()),'conservative':sum(s.get(k,0)for k in['anon','shmem','kernel','file_dirty','file_writeback']),'events':e,'tmp_free':os.statvfs('/tmp').f_bavail*os.statvfs('/tmp').f_frsize}
def watch():
 m=mem();r['memory'].append(m)
 if m['conservative']>=15*1024**3 or m['tmp_free']<512*1024**2 or any(m['events'][k]!=0 for k in['oom','oom_kill']):raise RuntimeError('resource refusal')
 if time.monotonic()-START>70:raise TimeoutError('70s execution reserve')
def scan():
 a=[]
 for p in Path('/proc').iterdir():
  if not p.name.isdecimal():continue
  try:f=(p/'stat').read_text().rsplit(') ',1)[1].split();pid=int(p.name);ppid=int(f[1]);pg=int(f[2])
  except(OSError,ValueError,IndexError):continue
  if pg in groups or ppid==os.getpid():a.append({'pid':pid,'ppid':ppid,'pgid':pg,'state':f[0]})
 return a
def interrupt(*_):raise InterruptedError('controlled interrupt')
for sig in[signal.SIGTERM,signal.SIGINT]:signal.signal(sig,interrupt)
save()
try:
 if ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0):raise RuntimeError('subreaper required')
 plan=json.loads(PLAN.read_text());guard();watch();r['source_commit']=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True,timeout=3).strip();r['source_and_inputs_before']=plan['sources']+[plan['receipt'],plan['sourceManifest']]+[x['rows']for x in plan['cases'].values()];save()
 jobs=[('controls',[plan['python']['path'],'-m','unittest','discover','-s','experiments/basalt-optimizer-admission','-p','test_*.py','-v'],40),('sealed-metadata',[plan['python']['path'],str(HERE/'analyze.py'),'--plan',str(PLAN),'--sha256',EXPECTED,'--output',str(OUT/'aggregate.json')],30)]
 for name,args,cap in jobs:
  guard();watch();stage={'label':name,'argv':args,'state':'pending','cap_s':cap};r['stages'].append(stage);save();beg=time.monotonic();child=None;log=OUT/(name+'.log')
  try:
   if name=='sealed-metadata':r['saved_metadata_parsed']=True;save()
   with log.open('xb')as h:
    child=subprocess.Popen(['taskset','-c','0',*args],cwd=ROOT,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'},stdout=h,stderr=subprocess.STDOUT,start_new_session=True);groups.append(child.pid);stage['pid']=child.pid;save()
    while child.poll()is None:
     watch()
     if time.monotonic()-beg>cap:raise TimeoutError(name)
     time.sleep(.5)
   if child.returncode:raise RuntimeError('child failed:'+name)
   stage['state']='passed'
  finally:
   stage.update(exit_code=child.poll()if child else None,wall_s=time.monotonic()-beg,log_sha256=sha(log)if log.exists()else None)
   if stage['state']=='pending':stage['state']='failed-or-interrupted'
   save()
 guard();r['status']='completed'
except BaseException as e:r.update(status='failed',error={'type':type(e).__name__,'reason':str(e)[:400]})
finally:
 for sig in[signal.SIGTERM,signal.SIGINT]:signal.signal(sig,signal.SIG_IGN)
 r['execution_elapsed_s']=time.monotonic()-START;beg=time.monotonic();r['original_residue']=scan()
 for group in groups:
  try:os.killpg(group,signal.SIGTERM)
  except ProcessLookupError:pass
 end=beg+1
 while time.monotonic()<end:
  try:
   while os.waitpid(-1,os.WNOHANG)[0]:pass
  except ChildProcessError:pass
  if not scan():break
  time.sleep(.03)
 for row in scan():
  try:os.kill(row['pid'],signal.SIGKILL)
  except ProcessLookupError:pass
 end=beg+8
 while time.monotonic()<end:
  try:
   while os.waitpid(-1,os.WNOHANG)[0]:pass
  except ChildProcessError:pass
  if not scan():break
  time.sleep(.03)
 r['final_owned']=scan();r['cleanup_elapsed_s']=time.monotonic()-beg;post=time.monotonic()
 try:guard();r['source_and_inputs_unchanged']=True
 except Exception as e:r.update(source_and_inputs_unchanged=False,post_error=str(e)[:300])
 r['memory'].append(mem());r['output_hashes']={p.name:pin(p)for p in OUT.iterdir()if p.is_file()and p.name!='receipt.json'};r['post_elapsed_s']=time.monotonic()-post;r['whole_wall_s']=time.monotonic()-START
 if r['final_owned']or not r.get('source_and_inputs_unchanged')or r['whole_wall_s']>90:r['status']='failed'
 save();print(json.dumps({'receipt':str(OUT/'receipt.json'),'status':r['status'],'wall_s':r['whole_wall_s'],'final_owned':r['final_owned']}))
raise SystemExit(0 if r['status']=='completed'else 1)
