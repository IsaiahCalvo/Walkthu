"""Original MIT. One bounded authored/imported-leaf check, no public sensor replay."""
import ctypes,hashlib,json,os,signal,subprocess,sys,time,uuid,resource
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];BASE=Path(__file__).resolve().parent
OUT=Path('/tmp/walkthu-carry-public-checks')/uuid.uuid4().hex;OUT.mkdir(parents=True);T=time.monotonic()
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
freeze=json.loads((BASE/'freeze.json').read_text());receipt={'state':'pending','freeze_sha256':sha(BASE/'freeze.json'),'source_before':freeze['files'],'whole_cap_s':120,'cpu':2,'node_old_space_mib':384,'node_heap_is_not_aggregate_rss_quota':True,'contention':'Guest CPU0, full verification CPU1/4; shared host, no latency qualification','stages':[],'memory':[]}
def save():(OUT/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
def mem():
 c=Path('/sys/fs/cgroup');s=dict((k,int(v))for k,v in(map(str.split,(c/'memory.stat').read_text().splitlines())));e=dict((k,int(v))for k,v in(map(str.split,(c/'memory.events').read_text().splitlines())))
 return {'current':int((c/'memory.current').read_text()),'max':(c/'memory.max').read_text().strip(),'conservative_anon_shmem_kernel_dirty_writeback':sum(s.get(k,0)for k in['anon','shmem','kernel','file_dirty','file_writeback']),'events':e,'tmp_free_bytes':os.statvfs('/tmp').f_bavail*os.statvfs('/tmp').f_frsize}
def hashes():
 st=Path(freeze['node']['path']).stat()
 return all(sha(ROOT/p)==h for p,h in freeze['files'].items()) and all(getattr(st,k)==freeze['node'][v]for k,v in [('st_size','bytes'),('st_mtime_ns','mtime_ns'),('st_ino','inode')])
def scan(group):
 rows=[]
 for p in Path('/proc').iterdir():
  if not p.name.isdecimal():continue
  try:s=(p/'stat').read_text();f=s[s.rfind(')')+2:].split();pid=int(p.name);ppid=int(f[1]);pg=int(f[2])
  except(OSError,ValueError,IndexError):continue
  if pg==group or ppid==os.getpid():rows.append({'pid':pid,'ppid':ppid,'pgid':pg,'state':f[0]})
 return rows
baseline=mem();receipt['memory'].append(baseline);save()
try:
 if ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0):raise RuntimeError('subreaper-unavailable')
 if not hashes():raise RuntimeError('source-freeze-mismatch')
 if baseline['conservative_anon_shmem_kernel_dirty_writeback']>15*1024**3 or baseline['tmp_free_bytes']<16*1024**2:raise RuntimeError('resource-admission-refused')
 node=freeze['node']['path'];env={**os.environ,'NODE_OPTIONS':'--max-old-space-size=384','PYTHONDONTWRITEBYTECODE':'1'}
 jobs=[('stdlib-controls',[sys.executable,'-m','unittest','discover','-s','experiments/carry-public-qualification','-p','test_*.py','-v'],30),('cached-directory-admission',[sys.executable,str(BASE/'catalog.py'),'--ipin',freeze['cached_archive']['path'],'--output',str(OUT/'public-admission.json')],10),('production-chain',[node,'--max-old-space-size=384','/workspace/scratch/indoor-runtime/node_modules/vitest/vitest.mjs','run','--config','experiments/carry-public-qualification/vitest.config.mts','--maxWorkers=1'],65)]
 for label,argv,cap in jobs:
  if not hashes():raise RuntimeError('source-changed')
  stage={'label':label,'argv':argv,'cwd':str(ROOT),'cap_s':cap,'state':'pending'};receipt['stages'].append(stage);save();beg=time.monotonic()
  def limit():resource.setrlimit(resource.RLIMIT_FSIZE,(16*1024**2,16*1024**2))
  with(OUT/(label+'.log')).open('wb')as log:
   child=subprocess.Popen(['taskset','-c','2',*argv],cwd=ROOT,env=env,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limit);stage['pid']=child.pid;save()
   try:
    while child.poll()is None:
     now=mem();receipt['memory'].append(now)
     if now['conservative_anon_shmem_kernel_dirty_writeback']>15*1024**3 or now['tmp_free_bytes']<16*1024**2 or any(now['events'].get(k,0)>baseline['events'].get(k,0)for k in['oom','oom_kill']):raise RuntimeError('resource-or-oom-limit')
     if time.monotonic()-beg>cap or time.monotonic()-T>110:stage['timed_out']=True;raise TimeoutError(label)
     time.sleep(.5)
   finally:
    if child.poll()is None:
     os.killpg(child.pid,signal.SIGTERM)
     try:child.wait(timeout=1)
     except subprocess.TimeoutExpired:os.killpg(child.pid,signal.SIGKILL);child.wait(timeout=1)
    original=scan(child.pid);stage['original_residue']=original
    if original:
     try:os.killpg(child.pid,signal.SIGKILL)
     except ProcessLookupError:pass
    end=time.monotonic()+2
    while time.monotonic()<end:
     try:
      while os.waitpid(-1,os.WNOHANG)[0]:pass
     except ChildProcessError:pass
     if not scan(child.pid):break
     time.sleep(.05)
    stage.update(exit_code=child.returncode,wall_s=time.monotonic()-beg,final_owned=scan(child.pid),log_sha256=sha(OUT/(label+'.log')))
    stage['state']='passed'if child.returncode==0 and not stage.get('timed_out')and not stage['final_owned']else'failed';save()
  if stage['state']!='passed':raise RuntimeError('stage-failed:'+label)
 receipt['state']='passed'
except Exception as error:receipt.update(state='failed',error=type(error).__name__+':'+str(error))
finally:receipt.update(source_unchanged=hashes(),whole_wall_s=time.monotonic()-T);receipt['memory'].append(mem());save();print(json.dumps({'receipt':str(OUT/'receipt.json'),'state':receipt['state'],'wall_s':receipt['whole_wall_s'],'error':receipt.get('error')}))
raise SystemExit(0 if receipt['state']=='passed'and receipt['source_unchanged']and receipt['whole_wall_s']<=120 else 1)
