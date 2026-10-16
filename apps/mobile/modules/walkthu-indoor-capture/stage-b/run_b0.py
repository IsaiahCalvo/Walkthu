#!/usr/bin/env python3
"""Prepared real-API compile. Requires explicit extraction/compiler CPU lease."""
import datetime,hashlib,json,os,pathlib,resource,shutil,signal,subprocess,sys,time,uuid,xml.etree.ElementTree as ET
sys.dont_write_bytecode=True

HERE=pathlib.Path(__file__).resolve().parent
BASE=pathlib.Path('/workspace/scratch/walkthu-android-stage-b')
A1=BASE/'acquisition/c57bd4dd-d6e7-4c8b-9c15-af93292b2545/receipt.json'
A1_SHA='74d915a13f264e8288d8d3aaa9256f41d3230480b7a6db55e6396875f9b5854f'
run=BASE/'runs'/str(uuid.uuid4());run.mkdir(parents=True)
started=time.monotonic();deadline=started+600;groups=[];children=[];proxy=None;owned_births={}
receipt={'state':'pending','scope':'actual unchanged module+ExpoCore Java/Kotlin API compilation; C++/JNI/APK/hardware excluded','execution_cap_s':600,'cleanup_cap_s':20,'postcheck_cap_s':20,'commands':[],'extraction':[],'transport_scope':'Configured Java/Gradle repository TLS only; not OS-enforced egress. Any discovered unproxied downloader disqualifies transfer-total claim.','disk_scope':'Monitored stop thresholds, not filesystem quotas; actual post-run overshoot retained.','process_groups':groups,'started_utc':datetime.datetime.now(datetime.timezone.utc).isoformat()}

def save():
 p=run/'receipt.tmp';p.write_text(json.dumps(receipt,indent=2)+'\n');os.replace(p,run/'receipt.json')
def remaining():
 left=deadline-time.monotonic()
 if left<=0:raise TimeoutError('execution deadline')
 return left
def interrupted(signum,frame):
 if signum==signal.SIGALRM:raise TimeoutError('phase deadline')
 raise InterruptedError(f'signal{signum}')
def tree_bytes(root):
 return sum(p.lstat().st_size for p in root.rglob('*') if p.is_file() and not p.is_symlink()) if root.exists() else 0
def snapshot(root):
 rows=[]
 for p in sorted(root.rglob('*')):
  remaining()
  if p.is_symlink():rows.append({'path':str(p.relative_to(root)),'link':os.readlink(p)})
  elif p.is_file():rows.append({'path':str(p.relative_to(root)),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()})
 return rows
def bounded_inventory(root,max_files=20000,max_bytes=1073741824):
 rows=[];total=0
 for path in sorted(root.rglob('*')):
  remaining()
  if path.is_symlink():raise RuntimeError('inventory symlink requires review')
  if not path.is_file():continue
  size=path.stat().st_size;total+=size
  if len(rows)>=max_files or total>max_bytes:raise RuntimeError('artifact inventory bound')
  rows.append({'path':str(path.relative_to(root)),'bytes':size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
 return {'root':str(root),'files':rows,'file_count':len(rows),'total_bytes':total}
def disk_check():
 remaining()
 if tree_bytes(BASE)>4294967296:raise RuntimeError('tools/Maven disk cap')
 if tree_bytes(run/'harness')>1073741824:raise RuntimeError('generated disk cap')
 if os.statvfs(BASE).f_bavail*os.statvfs(BASE).f_frsize<8589934592:raise RuntimeError('free reserve8GiB')
def expected_root(staging):
 roots=list(staging.iterdir())
 if len(roots)!=1 or not roots[0].is_dir() or roots[0].is_symlink():raise RuntimeError('unexpected archive roots')
 return roots[0]
def process_table():
 rows={}
 for entry in pathlib.Path('/proc').iterdir():
  if entry.name.isdigit():
   try:
    text=(entry/'stat').read_text();fields=text[text.rfind(')')+2:].split()
    rows[int(entry.name)]={'pid':int(entry.name),'state':fields[0],'ppid':int(fields[1]),'group':int(fields[2]),'birth':fields[19]}
   except (OSError,ValueError,IndexError):pass
 return rows
def owned_members():
 rows=process_table();parents={os.getpid()};found={}
 for pid,birth in list(owned_births.items()):
  if pid in rows and rows[pid]['birth']==birth:found[pid]=rows[pid];parents.add(pid)
 while True:
  added={pid:row for pid,row in rows.items() if pid!=os.getpid() and row['ppid'] in parents and pid not in found}
  if not added:break
  found.update(added);parents.update(added)
 for pid,row in found.items():owned_births[pid]=row['birth']
 return list(found.values())
def source_properties(path):
 return dict(line.strip().split('=',1) for line in path.read_text().splitlines() if '=' in line and not line.lstrip().startswith('#'))
def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(1073741824,1073741824))
def command(argv,label,environment):
 remaining();entry={'argv':argv,'state':'pending','label':label};receipt['commands'].append(entry);save();before=time.monotonic();log=run/(label+'.log')
 with log.open('wb') as sink:
  child=subprocess.Popen(argv,cwd=run,env=environment,stdin=subprocess.DEVNULL,stdout=sink,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits)
  groups.append(child.pid);children.append(child);entry['pid']=child.pid;entry['log']=str(log)
  last_disk=0
  while child.poll() is None:
   remaining()
   if proxy and proxy.meter.snapshot()['budget_exhausted']:raise RuntimeError('Maven TLS budget exhausted')
   if time.monotonic()-last_disk>2:
    disk_check();last_disk=time.monotonic()
    if len(owned_members())>64:raise RuntimeError('owned process cap')
   time.sleep(0.2)
  code=child.wait()
 entry.update(state='completed',exit_code=code,elapsed_s=time.monotonic()-before,log=str(log),log_sha256=hashlib.sha256(log.read_bytes()).hexdigest());save()
 if code!=0:raise RuntimeError(label+' nonzero')
 disk_check()

signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted);signal.signal(signal.SIGALRM,interrupted);signal.setitimer(signal.ITIMER_REAL,600);save()
try:
 expected=sys.argv[1] if len(sys.argv)==2 else None
 frozen_raw=(HERE/'source-freeze-b0.json').read_bytes()
 if expected is None or hashlib.sha256(frozen_raw).hexdigest()!=expected:raise RuntimeError('caller-pinned source freeze required')
 frozen=json.loads(frozen_raw);receipt['caller_source_freeze_sha256']=expected
 for item in frozen['inputs']:
  path=pathlib.Path(item['path']);remaining()
  if hashlib.sha256(path.read_bytes()).hexdigest()!=item['sha256']:raise RuntimeError('immutable source input mismatch')
 receipt['immutable_input_count']=len(frozen['inputs'])
 from safe_extract import extract
 from transport import Transport
 import ctypes
 if ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0)!=0:raise RuntimeError('subreaper unavailable')
 receipt['subreaper_enabled']=True
 raw=A1.read_bytes()
 if hashlib.sha256(raw).hexdigest()!=A1_SHA:raise RuntimeError('B1 receipt identity')
 acquired=json.loads(raw)
 if acquired['state']!='passed' or len(acquired['artifacts'])!=4:raise RuntimeError('B1 incomplete')
 receipt['b1_receipt_sha256']=A1_SHA
 metadata=json.loads((HERE/'tool-artifacts.json').read_text())
 receipt['source_before']=snapshot(HERE.parent)
 disk_check();tools=run/'tools'
 if tools.exists():raise RuntimeError('preserve prior tool extraction; new admission required')
 tools.mkdir();expanded=0;selected={}
 for item in acquired['artifacts']:
  remaining();archive=pathlib.Path(item['path'])
  if hashlib.sha256(archive.read_bytes()).hexdigest()!=item['observed_sha256']:raise RuntimeError('archive identity')
  staging=tools/('unpack-'+item['name'].split('.')[0]);outcome=extract(archive,staging,2147483648-expanded);expanded+=outcome['expanded_bytes']
  root=expected_root(staging);selected[item['name']]=root
  receipt['extraction'].append({'name':item['name'],'root':str(root),**outcome});disk_check();save()
 gradle=selected['gradle-9.0.0-bin.zip']
 jdk=next(root for name,root in selected.items() if name.startswith('OpenJDK17U-'))
 if not (jdk/'bin/java').is_file() or not (jdk/'bin/javac').is_file():raise RuntimeError('complete JDK required')
 sdk=tools/'sdk';(sdk/'platforms').mkdir(parents=True);(sdk/'build-tools').mkdir()
 platform=selected['platform-36_r02.zip'];buildtools=selected['build-tools_r36_linux.zip']
 if source_properties(platform/'source.properties').get('AndroidVersion.ApiLevel')!='36':raise RuntimeError('platform version')
 if source_properties(buildtools/'source.properties').get('Pkg.Revision')!='36.0.0':raise RuntimeError('build tools version')
 shutil.move(str(platform),sdk/'platforms/android-36');shutil.move(str(buildtools),sdk/'build-tools/36.0.0')
 xml=ET.fromstring(pathlib.Path('/tmp/walkthu-android-capture-stage-b/android-repository.xml').read_text())
 license_node=next(e for e in xml if e.tag.rsplit('}',1)[-1]=='license' and e.attrib.get('id')=='android-sdk-license')
 license_text=''.join(license_node.itertext());license_sha256=hashlib.sha256(license_text.encode()).hexdigest()
 if license_sha256!=metadata['android_license_text_sha256']:raise RuntimeError('SDK license identity')
 (sdk/'licenses').mkdir();license_hash=hashlib.sha1(license_text.strip().encode()).hexdigest();(sdk/'licenses/android-sdk-license').write_text(license_hash+'\n')
 receipt['license_acceptance']={'license':'android-sdk-license','text_sha256':license_sha256,'local_acceptance_hash_sha1':license_hash,'authority':'parent explicitly authorized routine free Android build license acceptance','scope':'local Android API compile; no paid account/service','accepted':True}
 (run/'android-sdk-license.txt').write_text(license_text)
 receipt['tool_paths']={'gradle':str(gradle),'jdk':str(jdk),'sdk':str(sdk)}
 receipt['jdk_inputs']=snapshot(jdk);receipt['sdk_before']=snapshot(sdk)
 truststore=pathlib.Path('/etc/ssl/certs/java/cacerts')
 if not truststore.is_file():raise RuntimeError('existing system Java CA store required')
 receipt['existing_java_truststore']={'path':str(truststore),'sha256':hashlib.sha256(truststore.read_bytes()).hexdigest(),'scope':'existing managed system trust; no CA added or verification disabled'}
 receipt['gradle_inputs']=bounded_inventory(gradle,max_files=1000,max_bytes=536870912);save()
 environment=os.environ.copy();environment.update(JAVA_HOME=str(jdk),ANDROID_HOME=str(sdk),ANDROID_SDK_ROOT=str(sdk),GRADLE_USER_HOME=str(BASE/'gradle-home'))
 command([sys.executable,str(HERE/'prepare.py'),str(run/'harness')],'prepare',environment)
 proxy=Transport();port=proxy.start();receipt['proxy_port']=port
 gradle_home=BASE/'gradle-home';gradle_home.mkdir(exist_ok=True)
 # These user-home properties also apply to composite plugin builds.
 (gradle_home/'gradle.properties').write_text('org.gradle.java.installations.auto-download=false\nandroid.builder.sdkDownload=false\norg.gradle.java.installations.paths='+str(jdk)+'\nkotlin.compiler.execution.strategy=in-process\n')
 environment['JAVA_TOOL_OPTIONS']='-Djavax.net.ssl.trustStore='+str(truststore)+' -Dhttps.proxyHost=127.0.0.1 -Dhttps.proxyPort='+str(port)+' -Dhttp.proxyHost=127.0.0.1 -Dhttp.proxyPort='+str(port)+' -Dhttp.nonProxyHosts=localhost|127.* -Dorg.gradle.java.installations.auto-download=false'
 argv=[str(gradle/'bin/gradle'),'--project-dir',str(run/'harness'),'--no-daemon','--max-workers=1',
  '-Djavax.net.ssl.trustStore='+str(truststore),'-Dhttps.proxyHost=127.0.0.1','-Dhttps.proxyPort='+str(port),'-Dhttp.proxyHost=127.0.0.1','-Dhttp.proxyPort='+str(port),
  '-Dhttp.nonProxyHosts=localhost|127.*','-Dorg.gradle.java.installations.auto-download=false',
  '-Pandroid.builder.sdkDownload=false',':walkthu-indoor-capture:compileDebugKotlin',':walkthu-indoor-capture:compileDebugJavaWithJavac']
 command(argv,'gradle-api-compile',environment)
 outputs=run/'harness/outputs'
 required={'walkthu-indoor-capture':['IndoorCaptureView.class','WalkthuIndoorCaptureModule.class','CaptureContractsKt.class'],'expo-modules-core':['ExpoView.class','ModuleRegistryAdapter.class']}
 receipt['required_classes']={}
 for project,names in required.items():
  for name in names:
   paths=sorted((outputs/project).rglob(name));rows=[]
   for path in paths:
    remaining()
    if path.is_symlink() or path.stat().st_size>16777216:raise RuntimeError('compiled class path/size')
    rows.append({'path':str(path.relative_to(run)),'bytes':path.stat().st_size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
   receipt['required_classes'][project+'/'+name]=rows
   if not rows:raise RuntimeError('actual module/Core class missing: '+project+'/'+name)
 receipt['resolved_maven_artifacts']=bounded_inventory(gradle_home/'caches/modules-2/files-2.1')
 if receipt['resolved_maven_artifacts']['file_count']==0:raise RuntimeError('resolved artifact inventory empty')
 receipt.update(state='execution-complete',exit_code=0)
except BaseException as error:
 receipt.update(state='failed',exit_code=124 if isinstance(error,TimeoutError) else 130 if isinstance(error,InterruptedError) else 1,error_class=type(error).__name__,error=str(error))
finally:
 receipt['execution_elapsed_s']=time.monotonic()-started;signal.setitimer(signal.ITIMER_REAL,0)
 signal.signal(signal.SIGTERM,signal.SIG_IGN);signal.signal(signal.SIGINT,signal.SIG_IGN)
 cleanup=time.monotonic()
 if proxy:
  try:receipt['transport']=proxy.close()
  except Exception as error:receipt['transport_cleanup_error']=type(error).__name__
 receipt['original_cleanup_members']=owned_members()
 receipt['cleanup_signals']=[]
 while time.monotonic()-cleanup<19:
  for child in children:child.poll()
  # Reap adopted descendants only after Popen has collected its own leader status.
  while True:
   try:
    adopted,_=os.waitpid(-1,os.WNOHANG)
    if adopted==0:break
   except ChildProcessError:break
  members=owned_members()
  if not members:break
  chosen=signal.SIGTERM if time.monotonic()-cleanup<3 else signal.SIGKILL
  for member in members:
   if member['state']=='Z':continue
   try:
    os.kill(member['pid'],chosen)
    if len(receipt['cleanup_signals'])<128:receipt['cleanup_signals'].append({'pid':member['pid'],'signal':int(chosen)})
   except ProcessLookupError:pass
  time.sleep(0.1)
 members=owned_members()
 for entry in receipt['commands']:
  if entry['state']=='pending':
   match=next((child for child in children if child.pid==entry.get('pid')),None)
   entry.update(state='interrupted-or-failed',exit_code=match.returncode if match is not None else None,completion_unknown=match is None or match.returncode is None)
   if 'log' in entry:
    log=pathlib.Path(entry['log'])
    if log.exists():entry['log_sha256']=hashlib.sha256(log.read_bytes()).hexdigest()
 receipt['remaining_owned_members']=members;receipt['cleanup_elapsed_s']=time.monotonic()-cleanup
 post=time.monotonic()
 try:
  # Postchecks get their own bounded alarm, not a fabricated extension of execution.
  signal.signal(signal.SIGALRM,interrupted);signal.setitimer(signal.ITIMER_REAL,20)
  deadline=time.monotonic()+20
  receipt['source_after']=snapshot(HERE.parent)
  receipt['source_unchanged']=receipt.get('source_before')==receipt['source_after']
  if 'sdk_before' in receipt:
   receipt['sdk_after']=snapshot(pathlib.Path(receipt['tool_paths']['sdk']));receipt['sdk_unchanged']=receipt['sdk_before']==receipt['sdk_after']
  receipt['immutable_sources_after_unchanged']=all(hashlib.sha256(pathlib.Path(item['path']).read_bytes()).hexdigest()==item['sha256'] for item in frozen['inputs']) if 'frozen' in locals() else None
  if receipt['immutable_sources_after_unchanged'] is not True:raise RuntimeError('immutable source changed/unknown')
  receipt['base_disk_bytes']=tree_bytes(BASE);receipt['generated_disk_bytes']=tree_bytes(run/'harness')
  if receipt['base_disk_bytes']>4294967296 or receipt['generated_disk_bytes']>1073741824:raise RuntimeError('postcheck disk cap')
  if not receipt['source_unchanged'] or ('sdk_before' in receipt and not receipt['sdk_unchanged']):raise RuntimeError('source/SDK modified')
 except BaseException as error:receipt.update(state='failed',exit_code=1,postcheck_error=type(error).__name__+':'+str(error))
 finally:signal.setitimer(signal.ITIMER_REAL,0)
 receipt['postcheck_elapsed_s']=time.monotonic()-post;receipt['total_elapsed_s']=time.monotonic()-started
 transport=receipt.get('transport',{})
 if receipt['execution_elapsed_s']>600 or receipt['cleanup_elapsed_s']>20 or receipt['postcheck_elapsed_s']>20 or members or receipt.get('cleanup_error') or receipt.get('transport_cleanup_error') or transport.get('admitted_handlers',0) or transport.get('active_connections',0) or transport.get('pending_handlers',0) or transport.get('pending_accepted_connections',0) or transport.get('accept_thread_alive',False) or transport.get('budget_exhausted'):
  receipt.update(state='failed',exit_code=1,bounds_or_cleanup_failed=True)
 if receipt['state']=='execution-complete':receipt['state']='passed'
 save()
print(run/'receipt.json')
raise SystemExit(receipt['exit_code'])
