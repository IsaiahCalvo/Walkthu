"""Original MIT. Versioned surviving-host controls + unchanged saved evaluator, no estimator/GT."""
from pathlib import Path
import ctypes,hashlib,json,os,resource,signal,subprocess,sys,time,uuid
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[2];START=time.monotonic();planPath=HERE/'plan.json';expected=sys.argv[1];plan=json.loads(planPath.read_bytes());runid=uuid.uuid4().hex
OUT=Path('/tmp/walkthu-surviving-host-policy')/runid;OUT.mkdir(parents=True);binding=OUT/'binding.json';analysis=OUT/'analysis'
r={'schema':'walkthu-surviving-host-execution-v2','status':'pending','plan_sha256':expected,'uuid':runid,'binding_path':str(binding),'analysis_output':str(analysis),'stages':[],'memory':[],'phase_caps_s':plan['phase_caps_s'],'whole_cap_s':360,'raw_rows_parsed_by_outer':False,'GT_read':False,'estimator_execution':False,'source_unchanged':False,'contention':'Shared host; root typecheck reserves a separate full3GiB forecast; terminated guest must remain absent. No runtime-performance qualification.'};groups=[];children=[];baseline=None
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def save():
 p=OUT/'receipt.tmp';p.write_text(json.dumps(r,indent=2)+'\n');p.replace(OUT/'receipt.json')
def pins():
 if sha(planPath)!=expected:raise ValueError('outer-plan-drift')
 for pin in plan['pins']:
  p=Path(pin['path'])
  if p.is_symlink()or not p.is_file()or p.stat().st_size!=pin['bytes']or sha(p)!=pin['sha256']:raise ValueError('frozen-source-or-metadata-drift:'+str(p))
 for path,st in plan['tool_stat'].items():
  now=Path(path).stat()
  if any(getattr(now,k)!=v for k,v in st.items()):raise ValueError('tool-stat-drift')
def mem():
 c=Path('/sys/fs/cgroup');s=dict((k,int(v))for k,v in map(str.split,(c/'memory.stat').read_text().splitlines()));e=dict((k,int(v))for k,v in map(str.split,(c/'memory.events').read_text().splitlines()))
 return{'at_s':time.monotonic()-START,'conservative_bytes':sum(s.get(k,0)for k in ['anon','shmem','kernel','file_dirty','file_writeback']),'memory_current_bytes':int((c/'memory.current').read_text()),'oom':e.get('oom',0),'oom_kill':e.get('oom_kill',0),'tmp_free_bytes':os.statvfs('/tmp').f_bavail*os.statvfs('/tmp').f_frsize}
def guest():
 p=Path('/proc')/str(plan['guest']['pid'])
 if plan['guest']['state']!='terminal-absent' or p.exists():raise ValueError('terminated-guest-pid-must-remain-absent')
 return 0
def output_size():
 total=0
 for root in [OUT]:
  if root.exists():
   for p in root.rglob('*'):
    if p.is_symlink():raise ValueError('output-symlink')
    if p.is_file():total+=p.stat().st_size
 return total
def watch():
 guest();m=mem();r['memory'].append(m);r['peak_output_bytes']=max(r.get('peak_output_bytes',0),output_size())
 if m['conservative_bytes']>=15*1024**3 or m['oom']or m['oom_kill']or m['tmp_free_bytes']<512*1024**2:raise RuntimeError('sampled-memory-oom-disk-stop')
 if r['peak_output_bytes']>64*1024**2:raise RuntimeError('sampled-sanitized-output64MiB-stop')
 if time.monotonic()-START>330:raise TimeoutError('shared-work-cap330')
def members():
 rows=[]
 for p in Path('/proc').iterdir():
  if not p.name.isdecimal():continue
  try:s=(p/'stat').read_text().rsplit(') ',1)[1].split();pid=int(p.name);ppid=int(s[1]);pg=int(s[2])
  except(OSError,ValueError,IndexError):continue
  if pg in groups or ppid==os.getpid():rows.append({'pid':pid,'ppid':ppid,'pgid':pg,'state':s[0],'start_ticks':int(s[19])})
 return rows
def send(row,sig):
 try:
  s=(Path('/proc')/str(row['pid'])/'stat').read_text().rsplit(') ',1)[1].split()
  if int(s[19])==row['start_ticks']:os.kill(row['pid'],sig)
 except FileNotFoundError:pass
def command(name,argv,cap,as_limit=None):
 pins();watch();stage={'name':name,'argv':argv,'cap_s':cap,'status':'pending'};r['stages'].append(stage);save();at=time.monotonic();log=OUT/(name+'.txt');p=None
 def limits():
  resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_FSIZE,(128*1024**2,128*1024**2))
  if as_limit is not None:resource.setrlimit(resource.RLIMIT_AS,(as_limit,as_limit))
 try:
  env={k:v for k,v in os.environ.items()if k not in ['NODE_OPTIONS','NODE_PATH','LD_PRELOAD']};env['PYTHONDONTWRITEBYTECODE']='1';r['removed_ambient_variable_names']=sorted(set(os.environ)&{'NODE_OPTIONS','NODE_PATH','LD_PRELOAD'})
  with log.open('xb')as f:p=subprocess.Popen(argv,cwd=plan['consumer_root'],env=env,stdout=f,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits)
  groups.append(p.pid);children.append(p);stage['pid']=p.pid;save()
  while p.poll()is None:
   watch()
   if time.monotonic()-at>cap:stage['timed_out']=True;raise TimeoutError('phase-cap:'+name)
   time.sleep(.5)
  stage['exit_code']=p.returncode
  if p.returncode:raise RuntimeError('child-failed:'+name)
  stage['status']='passed'
 finally:
  stage.update(wall_s=time.monotonic()-at,exit_code=p.poll()if p else None,log_sha256=sha(log)if log.exists()else None)
  if stage['status']=='pending':stage['status']='failed-or-interrupted'
  save()
def interrupted(sig,frame):raise InterruptedError('controlled-signal')
for sig in [signal.SIGTERM,signal.SIGINT]:signal.signal(sig,interrupted)
save();print(json.dumps({'started':str(OUT),'pid':os.getpid(),'binding':str(binding),'analysis':str(analysis)}),flush=True)
try:
 os.sched_setaffinity(0,{4});r['actual_affinity']=sorted(os.sched_getaffinity(0))
 if ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0):raise RuntimeError('subreaper-required')
 pins();baseline=mem();r['memory'].append(baseline);rss=guest();remaining=max(0,plan['guest']['target_resident_forecast_bytes']-rss);forecast=baseline['conservative_bytes']+remaining+plan['analysis_additional_forecast_bytes']+plan['root_metadata_forecast_bytes']+plan['root_typecheck_forecast_bytes'];r['admission']={'guest_state':'terminal-absent','root_typecheck_forecast_bytes':plan['root_typecheck_forecast_bytes'],'root_typecheck_RSS_subtracted':False,'observed_guest_rss_bytes':rss,'remaining_guest_forecast_bytes':remaining,'analysis_additional_forecast_bytes':plan['analysis_additional_forecast_bytes'],'root_metadata_forecast_bytes':plan['root_metadata_forecast_bytes'],'conservative_plus_forecast_bytes':forecast,'forecast_is_not_quota':True};watch()
 if forecast>=15*1024**3:raise RuntimeError('fresh-guest-plus-analysis-forecast-over15GiB')
 if time.monotonic()-START>20:raise TimeoutError('preflight20')
 baseline_summary=json.loads((Path(plan['baseline_output'])/'summary.json').read_bytes())
 if baseline_summary['schema']!='walkthu-certified-continuity-actual-consumer-results-v1'or baseline_summary['status']!='passed-leaf-analysis-only'or baseline_summary['queries']!=1202 or baseline_summary['certificate_valid']!=1202 or baseline_summary['prefix_exact']!=202 or any(v['queries']!=601 or v['strict_verdict_parity']!=601 for v in baseline_summary['cases'].values()):raise RuntimeError('entire-sealed-baseline1202-and202-required')
 r['baseline_complete1202_and202_verified']=True;save()
 node=plan['node'];esbuild=plan['esbuild'];common=['--bundle','--platform=node','--log-level=warning']
 os.environ['CERT_BUNDLE']=str(OUT/'consumer-controls.mjs');os.environ['CERT_FIXTURE']=plan['authored_fixture']
 command('bundle-geometry-controls',[esbuild,str(HERE/'controls.test.ts'),*common,'--format=cjs','--target=node22','--outfile='+str(OUT/'geometry-controls.cjs')],20)
 command('geometry-controls',[node,'--max-old-space-size=384',str(OUT/'geometry-controls.cjs')],30)
 command('bundle-consumer-controls',[esbuild,str(HERE/'test-entry.ts'),*common,'--format=esm','--target=node22','--outfile='+str(OUT/'consumer-controls.mjs')],20)
 command('consumer-controls',[node,'--max-old-space-size=384',str(HERE/'consumer-controls.mjs')],30)
 command('isolated-types',[node,'--max-old-space-size=512',plan['tsc'],'--noEmit','--strict','--skipLibCheck','--target','ES2022','--module','ESNext','--moduleResolution','Bundler','--types','node',str(HERE/'controls.test.ts'),str(HERE/'test-entry.ts'),str(HERE/'eval-entry.ts')],60)
 command('bundle-evaluator',[esbuild,str(HERE/'eval-entry.ts'),*common,'--format=esm','--target=es2017','--outfile='+str(OUT/'consumer.mjs')],20)
 old=json.loads(Path(plan['baseline_binding']).read_bytes());old['source_plan_sha256']=expected;old['comparison_policy']='post-surviving-host-full-huber-8-host-3-transitions-v2';old['parent_baseline_binding_sha256']=plan['baseline_binding_sha256'];old['source_pins'].update({p['path']:p['sha256']for p in plan['pins']if p['path'].startswith(str(HERE))});old['source_pins'][str(planPath)]=expected
 binding.write_text(json.dumps(old,indent=2)+'\n');analysis.mkdir();r['binding_sha256']=sha(binding);r['bundle_sha256']=sha(OUT/'consumer.mjs');save()
 command('saved-analysis',[node,'--max-old-space-size=1024',plan['evaluator'],str(OUT/'consumer.mjs'),str(binding),r['binding_sha256'],str(analysis),r['bundle_sha256']],240)
 command('all-verdict-comparison',[plan['python'],'-B',str(HERE/'compare.py'),str(planPath),str(analysis),str(OUT/'comparison.json')],10,256*1024**2)
 summary=json.loads((analysis/'summary.json').read_bytes());r['analysis_summary_sha256']=sha(analysis/'summary.json')
 if summary['status']!='passed-leaf-analysis-only'or summary['queries']!=1202 or summary['certificate_valid']!=1202 or summary['prefix_exact']!=202:raise RuntimeError('complete1202-and202-required')
 r['status']='completed'
except BaseException as error:r.update(status='failed',error={'type':type(error).__name__,'reason':str(error)[:400]})
finally:
 r['work_elapsed_s']=time.monotonic()-START
 for sig in [signal.SIGTERM,signal.SIGINT]:signal.signal(sig,signal.SIG_IGN)
 at=time.monotonic();r['original_residue']=members()
 for row in members():send(row,signal.SIGTERM)
 for pg in groups:
  try:os.killpg(pg,signal.SIGTERM)
  except ProcessLookupError:pass
 while time.monotonic()-at<8:
  try:
   while os.waitpid(-1,os.WNOHANG)[0]:pass
  except ChildProcessError:pass
  rows=members()
  if not rows:break
  if time.monotonic()-at>=1:
   for row in rows:send(row,signal.SIGKILL)
  time.sleep(.04)
 r['final_owned']=members();r['cleanup_elapsed_s']=time.monotonic()-at;post=time.monotonic()
 try:pins();r['source_unchanged']=True
 except Exception as error:r.update(source_unchanged=False,post_error=str(error))
 r['memory'].append(mem());r['outputs']={p.name:{'bytes':p.stat().st_size,'sha256':sha(p)}for p in OUT.iterdir()if p.is_file()and p.name not in ['receipt.json','receipt.tmp']};r['post_elapsed_s']=time.monotonic()-post;r['whole_elapsed_s']=time.monotonic()-START
 if r['final_owned']or not r['source_unchanged']or r['work_elapsed_s']>330 or r['cleanup_elapsed_s']>10 or r['post_elapsed_s']>20 or r['whole_elapsed_s']>360:r['status']='failed'
 save();print(json.dumps({'receipt':str(OUT/'receipt.json'),'status':r['status'],'whole_elapsed_s':r['whole_elapsed_s'],'final_owned':r['final_owned']}))
raise SystemExit(0 if r['status']=='completed'else 1)
