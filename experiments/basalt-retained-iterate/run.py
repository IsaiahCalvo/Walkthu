"""Original MIT. Bounded saved-row evaluation; no estimator, pixels, reference, browser or native execution."""
import ctypes, hashlib, json, os, resource, signal, subprocess, sys, time, uuid
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]; HERE=Path(__file__).resolve().parent
OUT=Path('/tmp/walkthu-basalt-retained-iterate')/uuid.uuid4().hex; OUT.mkdir(parents=True)
START=time.monotonic(); groups=[]; children=[]; interrupted=False
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
freeze=json.loads((HERE/'freeze.json').read_text())
receipt={'protocol':'walkthu-basalt-retained-iterate-receipt/v1','status':'pending','freeze_sha256':sha(HERE/'freeze.json'),'source_commit':None,'stages':[],
 'execution_cap_s':150,'cleanup_cap_s':10,'post_cap_s':20,'whole_cap_s':180,'cpu':3,'node_old_space_mib':384,
 'node_heap_is_not_os_rss_quota':True,'GTRead':False,'estimatorRerun':False,'actual_rows_read':False,'memory':[],
 'contention':'shared host; concurrent assigned compiler/Node/guest lanes may run; no quiet-host latency or physical qualification'}
def save():
 tmp=OUT/'receipt.tmp';tmp.write_text(json.dumps(receipt,indent=2,allow_nan=False)+'\n');tmp.replace(OUT/'receipt.json')
def check_sources():
 for p,pin in freeze['sources'].items():
  q=ROOT/p
  if q.is_symlink() or not q.is_file() or q.stat().st_size!=pin['bytes'] or sha(q)!=pin['sha256']:raise RuntimeError('source-pin-mismatch:'+p)
 for p,pin in freeze['tools'].items():
  st=Path(p).stat()
  if any(getattr(st,k)!=pin[k]for k in['st_size','st_mtime_ns','st_ino']):raise RuntimeError('tool-stat-identity-changed')
def memory():
 c=Path('/sys/fs/cgroup');s=dict((k,int(v))for k,v in(map(str.split,(c/'memory.stat').read_text().splitlines())));e=dict((k,int(v))for k,v in(map(str.split,(c/'memory.events').read_text().splitlines())))
 return {'current':int((c/'memory.current').read_text()),'conservative_anon_shmem_kernel_dirty_writeback':sum(s.get(k,0)for k in['anon','shmem','kernel','file_dirty','file_writeback']),'events':e,'tmp_free_bytes':os.statvfs('/tmp').f_bavail*os.statvfs('/tmp').f_frsize,'overlay_free_bytes':os.statvfs('/workspace').f_bavail*os.statvfs('/workspace').f_frsize}
def scan():
 result=[]
 for p in Path('/proc').iterdir():
  if not p.name.isdecimal():continue
  try:f=(p/'stat').read_text().rsplit(') ',1)[1].split();pid=int(p.name);ppid=int(f[1]);pg=int(f[2])
  except(OSError,ValueError,IndexError):continue
  if pg in groups or ppid==os.getpid():result.append({'pid':pid,'ppid':ppid,'pgid':pg,'state':f[0]})
 return result
def stop(_sig,_frame):
 global interrupted
 interrupted=True;raise InterruptedError('controlled-signal-interruption')
def watch():
 now=memory();receipt['memory'].append(now)
 output_bytes=sum(p.stat().st_size for p in OUT.iterdir()if p.is_file());receipt['output_peak_bytes']=max(receipt.get('output_peak_bytes',0),output_bytes)
 if output_bytes>128*1024**2:raise RuntimeError('monitored-aggregate-output128MiB-threshold')
 if now['conservative_anon_shmem_kernel_dirty_writeback']>15*1024**3 or now['tmp_free_bytes']<512*1024**2 or now['overlay_free_bytes']<128*1024**2 or any(now['events'].get(k,0)>baseline['events'].get(k,0)for k in['oom','oom_kill']):raise RuntimeError('resource-stop-threshold')
 if time.monotonic()-START>150:raise TimeoutError('execution-cap150s')
def command(label,args):
 check_sources();watch();stage={'name':label,'argv':args,'state':'pending'};receipt['stages'].append(stage);save();beg=time.monotonic();log=OUT/(label+'.log');child=None
 def limit():resource.setrlimit(resource.RLIMIT_FSIZE,(16*1024**2,16*1024**2))
 try:
  with log.open('xb')as handle:
   child=subprocess.Popen(['taskset','-c','3',*args],cwd=ROOT,env={**os.environ,'NODE_OPTIONS':'--max-old-space-size=384','PYTHONDONTWRITEBYTECODE':'1'},stdout=handle,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limit)
   groups.append(child.pid);children.append(child);stage['pid']=child.pid;save()
   while child.poll()is None:watch();time.sleep(.5)
  if child.returncode:raise RuntimeError('child-failed:'+label)
  stage['state']='passed'
 finally:
  stage.update(wall_s=time.monotonic()-beg,exit_code=child.poll()if child else None,log_sha256=sha(log)if log.exists()else None)
  if stage['state']=='pending':stage['state']='failed-or-interrupted'
  save()
for sig in[signal.SIGTERM,signal.SIGINT]:signal.signal(sig,stop)
save();print(json.dumps({'started':str(OUT),'supervisor_pid':os.getpid(),'cpu':3}),flush=True);baseline=memory();receipt['memory'].append(baseline)
try:
 if ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0):raise RuntimeError('subreaper-required')
 check_sources();watch()
 if baseline['conservative_anon_shmem_kernel_dirty_writeback']+384*1024**2>=15*1024**3 or any(baseline['events'].get(k,0)for k in['oom','oom_kill']):raise RuntimeError('fresh-reserve-or-prior-oom-admission')
 receipt['source_commit']=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True,timeout=3).strip();save()
 node=freeze['node'];esbuild=freeze['esbuild'];folder='experiments/basalt-retained-iterate/'
 common=['--bundle','--platform=node','--format=cjs','--target=node22','--log-level=warning']
 command('reverse-source-control',[freeze['python'],'-B','-m','unittest','discover','-s','experiments/basalt-retained-iterate','-p','test_reverse.py','-v'])
 command('bundle-controls',[esbuild,folder+'checks.ts',*common,'--outfile='+str(OUT/'controls.cjs')])
 command('authored-controls',[node,'--max-old-space-size=384','--test',str(OUT/'controls.cjs')])
 command('isolated-types',[node,freeze['tsc'],'--noEmit','--strict','--skipLibCheck','--target','ES2022','--module','ESNext','--moduleResolution','Bundler','--types','node',folder+'checks.ts',folder+'cli.ts'])
 command('bundle-evaluator',[esbuild,folder+'cli.ts',*common,'--outfile='+str(OUT/'evaluate.cjs')])
 receipt['actual_rows_read']=True;save()
 command('sealed-availability',[node,'--max-old-space-size=384',str(OUT/'evaluate.cjs'),str(HERE/'plan.json'),freeze['plan_sha256'],str(OUT/'aggregate.json')])
 check_sources();receipt['status']='completed'
except BaseException as error:receipt.update(status='failed',error={'type':type(error).__name__,'reason':str(error)[:400]})
finally:
 receipt['execution_elapsed_s']=time.monotonic()-START
 for sig in[signal.SIGTERM,signal.SIGINT]:signal.signal(sig,signal.SIG_IGN)
 beg=time.monotonic();receipt['original_residue']=scan()
 for group in groups:
  try:os.killpg(group,signal.SIGTERM)
  except ProcessLookupError:pass
 end=time.monotonic()+1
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
 receipt['final_owned']=scan();receipt['cleanup_elapsed_s']=time.monotonic()-beg
 post=time.monotonic()
 try:check_sources();receipt['source_unchanged']=True
 except Exception as error:receipt.update(source_unchanged=False,post_error=str(error))
 receipt['memory'].append(memory());receipt['outputs']={p.name:{'bytes':p.stat().st_size,'sha256':sha(p)}for p in OUT.iterdir()if p.is_file()and p.name not in['receipt.json','receipt.tmp']}
 receipt['post_elapsed_s']=time.monotonic()-post;receipt['whole_wall_s']=time.monotonic()-START
 if interrupted or receipt['final_owned'] or not receipt.get('source_unchanged') or receipt['execution_elapsed_s']>150 or receipt['cleanup_elapsed_s']>10 or receipt['post_elapsed_s']>20 or receipt['whole_wall_s']>180:receipt['status']='failed'
 save();print(json.dumps({'receipt':str(OUT/'receipt.json'),'status':receipt['status'],'wall_s':receipt['whole_wall_s'],'final_owned':receipt['final_owned']}))
raise SystemExit(0 if receipt['status']=='completed'else 1)
