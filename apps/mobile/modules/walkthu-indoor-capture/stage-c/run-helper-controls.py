#!/usr/bin/env python3
"""Prepared metadata helper controls: no downloads; execute only with parent's separate JVM lease."""
import hashlib,json,os,pathlib,resource,signal,subprocess,time,uuid
ROOT=pathlib.Path('/workspace/scratch/indoor-android-capture');MODULE=ROOT/'apps/mobile/modules/walkthu-indoor-capture';BASE=pathlib.Path('/workspace/scratch/walkthu-android-kotlin-tools')
A1=BASE/'acquisition/9fc68a6b-6bfd-4f0a-9bae-ccfedb0f5f52/receipt.json';A1_SHA='3cbb85b1136cd87ee160078d508283c09113aca05ffd6ae8bcaff0bcb8058ff3'
SOURCES={'android/src/main/java/expo/modules/walkthuindoorcapture/CaptureContracts.kt':'7147076530e75f3adafa1deeab33e7d5cc05455fad80605a201e66cd2c3833a5','android/controls/CaptureContractsControls.kt':'b7e9a5624378248d84dddc935622e2c13345b6ecf231b06fc1ccae66b5f7cba9'}
output=BASE/'metadata-jvm-controls'/str(uuid.uuid4());output.mkdir(parents=True);started=time.monotonic();deadline=started+90;child=None;groups=[]
receipt={'state':'pending','stage':'metadata-JVM-authored-helper-controls-only','execution_cap_s':90,'cleanup_cap_s':5,'download_bytes':0,'android_api_executed':False,'source_hashes':{},'tools':[],'commands':[],'live_owned_children':None}
def save():
 tmp=output/'receipt.tmp';tmp.write_text(json.dumps(receipt,indent=2)+'\n');os.replace(tmp,output/'receipt.json')
def remaining():
 left=deadline-time.monotonic()
 if left<=0:raise TimeoutError('metadata helper execution deadline')
 return left
def stop(signum,frame):raise InterruptedError(f'signal{signum}')
def preexec():resource.setrlimit(resource.RLIMIT_FSIZE,(67108864,67108864))
signal.signal(signal.SIGTERM,stop);signal.signal(signal.SIGINT,stop);save()
try:
 raw=A1.read_bytes()
 if hashlib.sha256(raw).hexdigest()!=A1_SHA:raise RuntimeError('A1 receipt mismatch')
 a1=json.loads(raw)
 if a1['state']!='passed' or len(a1['artifacts'])!=8:raise RuntimeError('A1 incomplete')
 receipt['acquisition_receipt_sha256']=A1_SHA
 receipt['java_runtime_inputs']=[]
 for runtime_path in ['/usr/lib/jvm/java-21-openjdk-amd64/bin/java','/usr/lib/jvm/java-21-openjdk-amd64/release','/usr/lib/jvm/java-21-openjdk-amd64/lib/server/libjvm.so']:
  runtime=pathlib.Path(runtime_path);receipt['java_runtime_inputs'].append({'path':runtime_path,'sha256':hashlib.sha256(runtime.read_bytes()).hexdigest()})
 for name,expected in SOURCES.items():
  actual=hashlib.sha256((MODULE/name).read_bytes()).hexdigest();receipt['source_hashes'][name]=actual
  if actual!=expected:raise RuntimeError('source mismatch')
 jars=[]
 for artifact in a1['artifacts']:
  path=pathlib.Path(artifact['path']);actual=hashlib.sha256(path.read_bytes()).hexdigest()
  if actual!=artifact['observed_sha256']:raise RuntimeError('cached JAR identity mismatch')
  jars.append(path);receipt['tools'].append({'path':str(path),'sha256':actual})
 classes=output/'classes';classes.mkdir();java='/usr/lib/jvm/java-21-openjdk-amd64/bin/java';stdlib=next(p for p in jars if p.name=='kotlin-stdlib-2.1.20.jar')
 commands=[[java,'-Xmx512m','-cp',os.pathsep.join(map(str,jars)),'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler','-no-stdlib','-no-reflect','-classpath',str(stdlib),'-d',str(classes),*[str(MODULE/p) for p in SOURCES]],[java,'-Xmx128m','-cp',os.pathsep.join([str(classes),str(stdlib)]),'expo.modules.walkthuindoorcapture.CaptureContractsControlsKt']]
 for index,command in enumerate(commands):
  log=output/f'command-{index}.log';entry={'argv':command,'state':'pending','log':str(log)};receipt['commands'].append(entry);save();before=time.monotonic()
  with log.open('wb') as sink:
   child=subprocess.Popen(command,cwd=MODULE,stdin=subprocess.DEVNULL,stdout=sink,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=preexec)
   groups.append(child.pid);entry['pid']=child.pid;save()
   try:code=child.wait(timeout=remaining())
   except subprocess.TimeoutExpired:raise TimeoutError('child timeout')
  entry.update(state='completed',exit_code=code,elapsed_s=time.monotonic()-before,log_sha256=hashlib.sha256(log.read_bytes()).hexdigest());save()
  if code!=0:raise RuntimeError('compiler/control nonzero')
  if sum(p.stat().st_size for p in BASE.rglob('*') if p.is_file())>268435456:raise RuntimeError('disk cap')
 raw=(output/'command-1.log').read_text().strip();controls=json.loads(raw)
 if controls.get('failed')!=0 or controls.get('cameraApiExecuted') is not False or not isinstance(controls.get('checks'),int) or controls['checks']!=80:raise RuntimeError('malformed control output')
 receipt.update(state='passed',exit_code=0,controls=controls)
except BaseException as error:
 receipt.update(state='failed',exit_code=124 if isinstance(error,TimeoutError) else 130 if isinstance(error,InterruptedError) else 1,error_class=type(error).__name__,error=str(error))
finally:
 receipt['execution_elapsed_s']=time.monotonic()-started
 signal.signal(signal.SIGTERM,signal.SIG_IGN);signal.signal(signal.SIGINT,signal.SIG_IGN);cleanup=time.monotonic()
 for group in groups:
  try:os.killpg(group,signal.SIGKILL)
  except ProcessLookupError:pass
 if child is not None:
  try:child.wait(timeout=5)
  except subprocess.TimeoutExpired:receipt.update(state='failed',exit_code=1,cleanup_error='child-reap-timeout')
 live=[]
 if child is not None:
  for item in pathlib.Path('/proc').iterdir():
   if item.name.isdigit():
    try:
     raw=(item/'stat').read_text();fields=raw[raw.rfind(')')+2:].split()
     if int(fields[2]) in groups:live.append({'pid':int(item.name),'state':fields[0],'process_group':int(fields[2])})
    except (FileNotFoundError,ProcessLookupError,ValueError,PermissionError):pass
 for entry in receipt['commands']:
  if entry['state']=='pending':
   entry['state']='terminated-or-failed-before-completion'
   entry['exit_code']=child.returncode if child is not None and entry.get('pid')==child.pid else None
   log=pathlib.Path(entry['log'])
   entry['log_sha256']=hashlib.sha256(log.read_bytes()).hexdigest() if log.exists() else None
 try:
  receipt['sources_after_unchanged']=all(hashlib.sha256((MODULE/name).read_bytes()).hexdigest()==expected for name,expected in SOURCES.items())
  if not receipt['sources_after_unchanged']:receipt.update(state='failed',exit_code=1,source_changed=True)
 except Exception as error:receipt.update(state='failed',exit_code=1,post_source_error=type(error).__name__)
 receipt['owned_process_groups']=groups;receipt['remaining_owned_members']=live;receipt['live_owned_children']=[member for member in live if member['state']!='Z'];receipt['cleanup_elapsed_s']=time.monotonic()-cleanup
 receipt['total_elapsed_s']=time.monotonic()-started
 if live or receipt['execution_elapsed_s']>90 or receipt['cleanup_elapsed_s']>5:receipt.update(state='failed',exit_code=124 if receipt['execution_elapsed_s']>90 else 1)
 save()
print(output/'receipt.json')
raise SystemExit(receipt['exit_code'])
