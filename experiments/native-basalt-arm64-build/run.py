"""Original MIT. Fresh NDK full build and static inspection only; no ELF load/estimator/data/GT execution."""
from pathlib import Path
import ctypes,hashlib,json,os,resource,signal,subprocess,sys,time,uuid
HERE=Path(__file__).resolve().parent;START=time.monotonic();planPath=HERE/'plan.json';expected=sys.argv[1];assert len(sys.argv)==2;planBytes=planPath.read_bytes();assert hashlib.sha256(planBytes).hexdigest()==expected;plan=json.loads(planBytes);assert plan.get('released') is True;assert str(Path(sys.executable).resolve())==plan['python'];resource.setrlimit(resource.RLIMIT_AS,(plan['outer_AS_bytes'],8*1024**3));runid=uuid.uuid4().hex
outputBase=Path('/workspace/scratch/native-basalt-arm64-build-external');assert all(not p.is_symlink()for p in [outputBase,*outputBase.parents]);OUT=outputBase/runid;OUT.mkdir(parents=True);binding=OUT/'binding.json';analysis=OUT/'analysis'
r={'schema':'walkthu-native-basalt-NDK-outer-execution/v1','status':'pending','plan_sha256':expected,'uuid':runid,'stages':[],'memory':[],'phase_caps_s':plan['phase_caps_s'],'whole_cap_s':1800,'outer_python':str(Path(sys.executable).resolve()),'outer_python_version':sys.version,'raw_rows_parsed_by_outer':False,'GT_read':False,'sealed_rows_read':False,'controls_only':False,'compile_only':True,'estimator_execution':False,'source_unchanged':False,'terminal_required':True,'completion_contract':'exit0 plus exact final receipt plus matching passed terminal and stdout terminal marker; absent terminal is incomplete','contention':'Shared host; source-only preparation and separately granted checks may run. No runtime-performance qualification.'};groups=[];children=[];baseline=None;work_open=True;last_hash_sample=0.0
def sha(path):
 global last_hash_sample
 digest=hashlib.sha256()
 with Path(path).open('rb')as stream:
  for block in iter(lambda:stream.read(1024**2),b''):
   digest.update(block)
   if baseline is not None and time.monotonic()-last_hash_sample>=.5:
    last_hash_sample=time.monotonic();watch(work=work_open)
 return digest.hexdigest()
baseBytes=Path(plan['baseline_plan']['path']).read_bytes()
assert hashlib.sha256(baseBytes).hexdigest()==plan['baseline_plan']['sha256']
basePlan=json.loads(baseBytes)
admitted={}
for section in ['source','candidate_source_tool_platform_closure']:
 for path,pin in basePlan[section].items():
  if path in plan['inherit_exact_paths'] or any(path.startswith(prefix)for prefix in plan['inherit_path_prefixes']):
   if path in admitted and admitted[path]!=pin:raise ValueError('conflicting-original-map-entry')
   admitted[path]=pin
admitted.update(plan['extra_admitted_inputs'])
def save():
 p=OUT/'receipt.tmp';p.write_text(json.dumps(r,indent=2)+'\n');p.replace(OUT/'receipt.json')
def pins():
 if sha(planPath)!=expected:raise ValueError('outer-plan-drift')
 if sha(plan['baseline_plan']['path'])!=plan['baseline_plan']['sha256']:raise ValueError('baseline-plan-drift')
 for pin in plan['pins']:
  p=Path(pin['path'])
  if p.is_symlink()or not p.is_file()or p.stat().st_size!=pin['bytes']or sha(p)!=pin['sha256']:raise ValueError('frozen-source-or-metadata-drift:'+str(p))
 for path,pin in admitted.items():
  p=Path(path)
  if not p.is_file()or str(p.resolve())!=pin['realpath']or p.stat().st_size!=pin['bytes']or sha(p)!=pin['sha256']:raise ValueError('NDK-admitted-source-tool-alias-drift:'+path)
 for path,st in plan['tool_stat'].items():
  now=Path(path).stat()
  if any(getattr(now,k)!=v for k,v in st.items()):raise ValueError('tool-stat-drift')
def mem():
 c=Path('/sys/fs/cgroup');s=dict((k,int(v))for k,v in map(str.split,(c/'memory.stat').read_text().splitlines()));e=dict((k,int(v))for k,v in map(str.split,(c/'memory.events').read_text().splitlines()))
 return{'at_s':time.monotonic()-START,'conservative_bytes':sum(s.get(k,0)for k in ['anon','shmem','kernel','file_dirty','file_writeback']),'memory_current_bytes':int((c/'memory.current').read_text()),'oom':e.get('oom',0),'oom_kill':e.get('oom_kill',0),'tmp_free_bytes':os.statvfs('/tmp').f_bavail*os.statvfs('/tmp').f_frsize,'overlay_free_bytes':os.statvfs('/workspace').f_bavail*os.statvfs('/workspace').f_frsize}
def output_size():
 total=0
 for root in [OUT]:
  if root.exists():
   for p in root.rglob('*'):
    if p.is_symlink():raise ValueError('output-symlink')
    if p.is_file():total+=p.stat().st_size
 return total
def watch(work=True):
 m=mem();r['memory'].append(m);r['peak_output_bytes']=max(r.get('peak_output_bytes',0),output_size())
 if m['conservative_bytes']>=15*1024**3 or m['oom']or m['oom_kill']or m['tmp_free_bytes']<512*1024**2 or m['overlay_free_bytes']<128*1024**2:raise RuntimeError('sampled-memory-oom-disk-stop')
 if r['peak_output_bytes']>192*1024**2:raise RuntimeError('sampled-output192MiB-stop')
 owned_rss=0
 for v in [*members(),{'pid':os.getpid()}]:
  try:
   fields=(Path('/proc')/str(v['pid'])/'status').read_text().splitlines();owned_rss+=sum(int(x.split()[1])*1024 for x in fields if x.startswith('VmRSS:'))
  except FileNotFoundError:pass
 m['owned_rss_sum_bytes']=owned_rss
 if owned_rss>4*1024**3:raise RuntimeError('sampled-summed-owned-RSS-over4GiB')
 if work and time.monotonic()-START>1740:raise TimeoutError('shared-work-cap1740')
 return m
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
  env={k:os.environ[k]for k in ['HOME','USER','LOGNAME']if k in os.environ};env.update(PATH='/usr/bin:/bin',LANG='C.UTF-8',LC_ALL='C.UTF-8',PYTHONDONTWRITEBYTECODE='1',OMP_NUM_THREADS='1',CMAKE_BUILD_PARALLEL_LEVEL='1',TMPDIR=str(OUT/'tmp'));r['environment']='fixed-allowlist-no-inherited-compiler-Java-loader-flags'
  with log.open('xb')as f:p=subprocess.Popen(argv,cwd=plan['consumer_root'],env=env,stdout=f,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits)
  groups.append(p.pid);children.append(p);stage['pid']=p.pid;save()
  while p.poll()is None:
   watch()
   if time.monotonic()-at>cap:stage['timed_out']=True;raise TimeoutError('phase-cap:'+name)
   time.sleep(.5)
  stage['exit_code']=p.returncode
  if time.monotonic()-at>cap:stage['timed_out']=True;raise TimeoutError('actual-phase-cap:'+name)
  if p.returncode:raise RuntimeError('child-failed:'+name)
  stage['status']='passed'
 finally:
  stage.update(wall_s=time.monotonic()-at,exit_code=p.poll()if p else None,log_sha256=sha(log)if log.exists()else None)
  if stage['status']=='pending':stage['status']='failed-or-interrupted'
  save()
def interrupted(sig,frame):raise InterruptedError('controlled-signal')
for sig in [signal.SIGTERM,signal.SIGINT]:signal.signal(sig,interrupted)
save();print(json.dumps({'started':str(OUT),'pid':os.getpid()}),flush=True)
try:
 os.sched_setaffinity(0,{0});r['actual_affinity']=sorted(os.sched_getaffinity(0))
 if ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0):raise RuntimeError('subreaper-required')
 baseline=mem();r['memory'].append(baseline);forecast=baseline['conservative_bytes']+plan['analysis_additional_forecast_bytes']+plan['concurrent_forecast_bytes'];r['admission']={'analysis_forecast_bytes':plan['analysis_additional_forecast_bytes'],'concurrent_forecast_bytes':plan['concurrent_forecast_bytes'],'conservative_plus_forecast_bytes':forecast,'forecast_is_not_quota':True};watch()
 if forecast>=15*1024**3:raise RuntimeError('fresh-analysis-plus-concurrent-forecast-over15GiB')
 pins()
 if time.monotonic()-START>180:raise TimeoutError('preflight180')
 (OUT/'tmp').mkdir()
 for item in plan['commands']:
  argv=[arg.replace('{output}',str(OUT)).replace('{plan}',expected) for arg in item['argv']]
  command(item['name'],argv,item['cap_s'],item['AS_bytes'])
 evidencePath=OUT/'build/build-evidence.json';evidence=json.loads(evidencePath.read_bytes())
 if evidence['status']!='passed-NDK-arm64-v2-build-and-static-ELF-inspection-only'or len(evidence['actual_compiler_depfiles'])!=22 or evidence['all14_math_compiled_by_NDK']is not True:raise ValueError('mandatory22TUs14math-actual-build-evidence')
 r['build_evidence']={'path':str(evidencePath),'bytes':evidencePath.stat().st_size,'sha256':sha(evidencePath)}
 r['actual_manifest']=evidence['artifact_manifest'];r['actual_ELF']=evidence['ELF'];r['actual_TLS_lowering']=evidence['inspection']['reply_TLS_lowering'];r['all22TUs_and14math_compiled_by_NDK']=True
 r['status']='completed'
except BaseException as error:r.update(status='failed',error={'type':type(error).__name__,'reason':str(error)[:400]})
finally:
 work_open=False
 r['work_elapsed_s']=time.monotonic()-START
 for sig in [signal.SIGTERM,signal.SIGINT]:signal.signal(sig,signal.SIG_IGN)
 at=time.monotonic();r['original_residue']=members()
 for row in members():send(row,signal.SIGTERM)
 for pg in groups:
  try:os.killpg(pg,signal.SIGTERM)
  except ProcessLookupError:pass
 while time.monotonic()-at<18:
  try:
   while os.waitpid(-1,os.WNOHANG)[0]:pass
  except ChildProcessError:pass
  rows=members()
  if not rows:break
  if time.monotonic()-at>=1:
   for row in rows:send(row,signal.SIGKILL)
  time.sleep(.04)
 r['final_owned']=members();r['cleanup_elapsed_s']=time.monotonic()-at;post=time.monotonic()
 try:
  pins();r['source_unchanged']=True;watch(work=False)
  r['outputs']={p.name:{'bytes':p.stat().st_size,'sha256':sha(p)}for p in OUT.iterdir()if p.is_file()and p.name not in ['receipt.json','receipt.tmp']}

 except BaseException as error:r.update(status='failed',post_error=str(error)[:400])
 def final_checks():
  sample=watch(work=False);owned=members()
  if r['status']=='completed':
   if sha(r['build_evidence']['path'])!=r['build_evidence']['sha256']or sha(r['actual_ELF']['realpath'])!=r['actual_ELF']['sha256']or sha(r['actual_manifest']['realpath'])!=r['actual_manifest']['sha256']:raise ValueError('postwrite-build-evidence-or-ELF-drift')
  elapsed={'post_elapsed_s':time.monotonic()-post,'whole_elapsed_s':time.monotonic()-START}
  if owned or not r['source_unchanged'] or r['work_elapsed_s']>1740 or r['cleanup_elapsed_s']>20 or elapsed['post_elapsed_s']>40 or elapsed['whole_elapsed_s']>1800:raise RuntimeError('terminal-resource-owned-or-duration-gate')
  if r['status']=='completed'and(len(r['stages'])!=len(plan['commands']) or any(s['status']!='passed'or s['exit_code']!=0 or s['wall_s']>s['cap_s']for s in r['stages'])):raise RuntimeError('exact-all-control-stages-exit0-required')
  return {'sample':sample,'owned':owned,**elapsed}
 terminalPath=OUT/'terminal.json'
 def publish_terminal(value):
  temporary=OUT/'terminal.tmp';temporary.write_text(json.dumps(value,indent=2)+'\n');temporary.replace(terminalPath)
 exit_code=1
 try:
  prewrite=final_checks();r.update(post_elapsed_s=prewrite['post_elapsed_s'],whole_elapsed_s=prewrite['whole_elapsed_s'],receipt_timing_point='before receipt publication; terminal includes checked postpublication samples')
  save();receipt_sha=sha(OUT/'receipt.json');post_receipt=final_checks()
  terminal={'protocol':'walkthu-native-basalt-NDK-terminal/v1','status':'passed'if r['status']=='completed'else'failed','receipt_path':str(OUT/'receipt.json'),'receipt_sha256':receipt_sha,'after_receipt_publication':post_receipt,'terminal_file_required':True,'exit0_required':True,'stdout_matching_terminal_hash_required':True}
  publish_terminal(terminal);post_terminal=final_checks()
  if sha(OUT/'receipt.json')!=receipt_sha:raise RuntimeError('postwrite-receipt-drift')
  terminal_sha=sha(terminalPath)
  print(json.dumps({'protocol':terminal['protocol'],'receipt':str(OUT/'receipt.json'),'receipt_sha256':receipt_sha,'terminal':str(terminalPath),'terminal_sha256':terminal_sha,'status':terminal['status'],'after_terminal_publication':post_terminal}),flush=True)
  final_checks() # Includes any blocked stdout/publication delay; exit0 is still mandatory.
  exit_code=0 if terminal['status']=='passed'else 1
 except BaseException as error:
  r.update(status='failed',terminal_error={'type':type(error).__name__,'reason':str(error)[:400]})
  try:
   r.update(post_elapsed_s=time.monotonic()-post,whole_elapsed_s=time.monotonic()-START);save()
   publish_terminal({'protocol':'walkthu-native-basalt-NDK-terminal/v1','status':'failed','receipt_path':str(OUT/'receipt.json'),'receipt_sha256':sha(OUT/'receipt.json'),'error':r['terminal_error'],'post_elapsed_s':time.monotonic()-post,'whole_elapsed_s':time.monotonic()-START,'final_owned':members()})
  except BaseException:pass # Nonzero exit plus absent/mismatched terminal is incomplete, never pass.
  print(json.dumps({'protocol':'walkthu-native-basalt-NDK-terminal/v1','status':'failed','receipt':str(OUT/'receipt.json'),'terminal':str(terminalPath),'error':r['terminal_error']}),flush=True)
raise SystemExit(exit_code)
