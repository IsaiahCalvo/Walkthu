#!/usr/bin/env python3
"""Prepared real-API compile. Requires explicit extraction/compiler CPU lease."""
import datetime,hashlib,json,os,pathlib,resource,shutil,signal,subprocess,sys,time,uuid,zipfile
sys.dont_write_bytecode=True

HERE=pathlib.Path(__file__).resolve().parent
BASE=pathlib.Path('/workspace/scratch/walkthu-android-stage-b')
A1=BASE/'acquisition/c57bd4dd-d6e7-4c8b-9c15-af93292b2545/receipt.json'
A1_SHA='74d915a13f264e8288d8d3aaa9256f41d3230480b7a6db55e6396875f9b5854f'
REUSE=BASE/'runs/03ea7db6-8133-4028-9fe9-a11940f3fe76/receipt.json'
REUSE_SHA='81d31f3798ff88f5a5d3f2c50e03671fa3a3e4c7f43da585c1e375d94c1032d8'
CONTINUATION=BASE/'runs/492f7fc1-96a7-427a-bcb4-12b369104260/receipt.json'
CONTINUATION_SHA='bd6bf9547d13704f5c2d6dd4102a678500f9ed831bed9a1d6522fdbef651d5c8'
MAVEN_PRIOR_BYTES=483881600
MAVEN_REMAINING_BYTES=589860224
harness=BASE/'runs/ada1184b-5c1e-4d4e-8607-66ab97799523/harness'
run=BASE/'runs'/str(uuid.uuid4());run.mkdir(parents=True)
started=time.monotonic();deadline=started+600;groups=[];children=[];proxy=None;owned_births={}
receipt={'state':'pending','scope':'actual unchanged module+ExpoCore Java/Kotlin API compilation; C++/JNI/APK/hardware excluded','execution_cap_s':600,'cleanup_cap_s':20,'postcheck_cap_s':40,'total_planned_cap_s':660,'outer_watchdog_term_s':675,'outer_watchdog_kill_after_s':5,'commands':[],'extraction':[],'transport_scope':'Configured Java/Gradle repository TLS only; not OS-enforced egress. Any discovered unproxied downloader disqualifies transfer-total claim.','disk_scope':'Monitored stop thresholds, not filesystem quotas; actual post-run overshoot retained.','process_groups':groups,'started_utc':datetime.datetime.now(datetime.timezone.utc).isoformat()}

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
 if tree_bytes(harness)>1073741824:raise RuntimeError('generated disk cap')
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
 from transport import Transport
 from cache_admission import verify as verify_cache,capture as capture_cache,inventory as inventory_cache,admit_sdk_metadata
 continuation_raw=CONTINUATION.read_bytes()
 if hashlib.sha256(continuation_raw).hexdigest()!=CONTINUATION_SHA:raise RuntimeError('continuation prior receipt identity')
 continuation=json.loads(continuation_raw)
 if continuation.get('remaining_owned_members') or any(continuation.get(key) is not True for key in ['source_unchanged','jdk_unchanged','gradle_unchanged','immutable_sources_after_unchanged','immutable_harness_inputs_unchanged']):raise RuntimeError('continuation prior incomplete')
 manifest_raw=(HERE/'continuation-inputs.json').read_bytes();manifest=json.loads(manifest_raw)
 if manifest['prior_receipt_sha256']!=CONTINUATION_SHA or manifest['remaining_maven_tls_bytes']!=MAVEN_REMAINING_BYTES or manifest['harness']['root']!=str(harness) or manifest['gradle_home']['root']!=str(BASE/'gradle-home'):raise RuntimeError('continuation admission context')
 for name in ['harness','gradle_home']:
  admitted=verify_cache(manifest[name],remaining)
  receipt.setdefault('cache_admission',{})[name]={'root':admitted['root'],'entry_count':admitted['entry_count'],'file_bytes':admitted['file_bytes']}
 receipt['continuation_manifest_sha256']=hashlib.sha256(manifest_raw).hexdigest();receipt['continuation_prior_receipt_sha256']=CONTINUATION_SHA
 receipt['cumulative_maven_prior_tls_bytes']=MAVEN_PRIOR_BYTES;receipt['remaining_maven_tls_budget']=MAVEN_REMAINING_BYTES;receipt['reused_harness']=str(harness)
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
 disk_check()
 reuse_raw=REUSE.read_bytes()
 if hashlib.sha256(reuse_raw).hexdigest()!=REUSE_SHA:raise RuntimeError('cached tool receipt identity')
 prior=json.loads(reuse_raw)
 if prior.get('remaining_owned_members') or not prior.get('sdk_unchanged') or not prior.get('immutable_sources_after_unchanged'):raise RuntimeError('cached tool prior incomplete')
 gradle=pathlib.Path(prior['tool_paths']['gradle']);jdk=pathlib.Path(prior['tool_paths']['jdk']);sdk=pathlib.Path(prior['tool_paths']['sdk'])
 receipt['cached_tool_receipt_sha256']=REUSE_SHA
 receipt['jdk_inputs']=snapshot(jdk)
 if receipt['jdk_inputs']!=prior['jdk_inputs']:raise RuntimeError('cached JDK changed')
 receipt['sdk_before']=snapshot(sdk)
 approved_metadata=manifest['approved_sdk_resolver_metadata']
 receipt['sdk_resolver_metadata_admission']=admit_sdk_metadata(prior['sdk_after'],continuation['sdk_after'],receipt['sdk_before'],approved_metadata)
 receipt['sdk_resolver_metadata_admission'].update(original_receipt_sha256=REUSE_SHA,approved_records=approved_metadata,source='exact sixth-attempt added records; no changed/removed original SDK file')
 # Reconcile the COMPLETE unchanged Gradle distribution with its digest-pinned official ZIP.
 gradle_archive=next(item for item in acquired['artifacts'] if item['name']=='gradle-9.0.0-bin.zip')
 archive=pathlib.Path(gradle_archive['path'])
 if hashlib.sha256(archive.read_bytes()).hexdigest()!=gradle_archive['observed_sha256']:raise RuntimeError('Gradle ZIP identity')
 expected_files={};expected_dirs=set();root_name='gradle-9.0.0'
 with zipfile.ZipFile(archive) as zipped:
  entries=zipped.infolist()
  if len(entries)>1000:raise RuntimeError('Gradle member cap')
  for item in entries:
   remaining();parts=pathlib.PurePosixPath(item.filename).parts
   if not parts or parts[0]!=root_name or '..' in parts or (item.external_attr>>16)&0o170000==0o120000:raise RuntimeError('Gradle archive path/type')
   relative=pathlib.PurePosixPath(*parts[1:]);name=str(relative)
   if name=='.':continue
   parent=relative.parent
   while str(parent)!='.':expected_dirs.add(str(parent));parent=parent.parent
   if item.is_dir():expected_dirs.add(name);continue
   if item.file_size>536870912 or name in expected_files:raise RuntimeError('Gradle member size/duplicate')
   digest=hashlib.sha256();count=0
   with zipped.open(item) as stream:
    while True:
     remaining();chunk=stream.read(65536)
     if not chunk:break
     count+=len(chunk)
     if count>item.file_size:raise RuntimeError('Gradle member overflow')
     digest.update(chunk)
   if count!=item.file_size:raise RuntimeError('Gradle member short')
   expected_files[name]={'path':name,'bytes':count,'sha256':digest.hexdigest()}
 actual=bounded_inventory(gradle,max_files=1000,max_bytes=536870912)
 if {row['path']:row for row in actual['files']}!=expected_files:raise RuntimeError('Gradle files differ from official ZIP')
 actual_dirs={str(path.relative_to(gradle)) for path in gradle.rglob('*') if path.is_dir() and not path.is_symlink()}
 if actual_dirs!=expected_dirs:raise RuntimeError('Gradle directory set differs from official ZIP')
 receipt['gradle_inputs']=actual;receipt['gradle_full_zip_reconciled']=True
 receipt['gradle_archive_sha256']=gradle_archive['observed_sha256']
 receipt['license_acceptance']={**prior['license_acceptance'],'reused_without_new_acceptance':True,'prior_receipt_sha256':REUSE_SHA}
 receipt['tool_paths']={'gradle':str(gradle),'jdk':str(jdk),'sdk':str(sdk)}
 truststore=pathlib.Path('/etc/ssl/certs/java/cacerts')
 if not truststore.is_file():raise RuntimeError('existing system Java CA store required')
 receipt['existing_java_truststore']={'path':str(truststore),'sha256':hashlib.sha256(truststore.read_bytes()).hexdigest(),'scope':'existing managed system trust; no CA added or verification disabled'}
 save()
 environment=os.environ.copy();environment.update(JAVA_HOME=str(jdk),ANDROID_HOME=str(sdk),ANDROID_SDK_ROOT=str(sdk),GRADLE_USER_HOME=str(BASE/'gradle-home'))
 if environment['GRADLE_USER_HOME']!=manifest['gradle_home']['root']:raise RuntimeError('actual Gradle cache root mismatch')
 receipt['prepare_reused']={'prior_receipt_sha256':CONTINUATION_SHA,'new_prepare_executed':False}
 proxy=Transport(MAVEN_REMAINING_BYTES);port=proxy.start();receipt['proxy_port']=port
 gradle_home=BASE/'gradle-home';gradle_home.mkdir(exist_ok=True)
 # These user-home properties also apply to composite plugin builds.
 (gradle_home/'gradle.properties').write_text('org.gradle.java.installations.auto-download=false\nandroid.builder.sdkDownload=false\norg.gradle.java.installations.paths='+str(jdk)+'\nkotlin.compiler.execution.strategy=in-process\n')
 environment['JAVA_TOOL_OPTIONS']='-Djavax.net.ssl.trustStore='+str(truststore)+' -Dhttps.proxyHost=127.0.0.1 -Dhttps.proxyPort='+str(port)+' -Dhttp.proxyHost=127.0.0.1 -Dhttp.proxyPort='+str(port)+' -Dhttp.nonProxyHosts=localhost|127.* -Dorg.gradle.java.installations.auto-download=false'
 argv=[str(gradle/'bin/gradle'),'--project-dir',str(harness),'--no-daemon','--max-workers=1','--info','--console=plain','--init-script',str(HERE/'select-build-tools.gradle'),
  '-Djavax.net.ssl.trustStore='+str(truststore),'-Dhttps.proxyHost=127.0.0.1','-Dhttps.proxyPort='+str(port),'-Dhttp.proxyHost=127.0.0.1','-Dhttp.proxyPort='+str(port),
  '-Dhttp.nonProxyHosts=localhost|127.*','-Dorg.gradle.java.installations.auto-download=false',
  '-Pandroid.builder.sdkDownload=false','-Pandroid.useAndroidX=true',':walkthu-indoor-capture:compileDebugKotlin',':walkthu-indoor-capture:compileDebugJavaWithJavac']
 command(argv,'gradle-api-compile',environment)
 outputs=harness/'outputs'
 required={'walkthu-indoor-capture':['IndoorCaptureView.class','WalkthuIndoorCaptureModule.class','CaptureContractsKt.class'],'expo-modules-core':['ExpoView.class','ModuleRegistryAdapter.class']}
 receipt['required_classes']={}
 for project,names in required.items():
  for name in names:
   paths=sorted((outputs/project).rglob(name));rows=[]
   for path in paths:
    remaining()
    if path.is_symlink() or path.stat().st_size>16777216:raise RuntimeError('compiled class path/size')
    rows.append({'path':str(path),'logical_path_in_harness':str(path.relative_to(harness)),'bytes':path.stat().st_size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
   receipt['required_classes'][project+'/'+name]=rows
   if not rows:raise RuntimeError('actual module/Core class missing: '+project+'/'+name)
 receipt['resolved_maven_artifacts']=bounded_inventory(gradle_home/'caches/modules-2/files-2.1')
 if receipt['resolved_maven_artifacts']['file_count']==0:raise RuntimeError('resolved artifact inventory empty')
 receipt['harness_after']=capture_cache(harness,remaining,manifest['harness']['allowed_links'])
 receipt['resolved_cache_after']=capture_cache(gradle_home,remaining,manifest['gradle_home']['allowed_links'])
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
  signal.signal(signal.SIGALRM,interrupted);signal.setitimer(signal.ITIMER_REAL,40)
  deadline=time.monotonic()+40
  receipt['post_terminal_outputs']={'state':'pending','compiled_artifacts':[],'compiled_bytes':0}
  receipt['post_terminal_outputs']['harness_metadata']=inventory_cache(harness,remaining)
  for item in receipt['post_terminal_outputs']['harness_metadata']['entries']:
   remaining();path=harness/item['path']
   if item['kind']!='file' or path.suffix not in ['.class','.jar']:continue
   output=receipt['post_terminal_outputs'];size=path.stat().st_size
   if len(output['compiled_artifacts'])>=10000 or output['compiled_bytes']+size>134217728:raise RuntimeError('partial output inventory bound')
   output['compiled_bytes']+=size;output['compiled_artifacts'].append({'path':str(path.relative_to(harness)),'bytes':size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
  receipt['post_terminal_outputs']['cache_metadata']=inventory_cache(BASE/'gradle-home',remaining)
  receipt['post_terminal_outputs']['state']='complete'
  receipt['source_after']=snapshot(HERE.parent)
  receipt['source_unchanged']=receipt.get('source_before')==receipt['source_after']
  if 'sdk_before' in receipt:
   receipt['sdk_after']=snapshot(pathlib.Path(receipt['tool_paths']['sdk']));receipt['sdk_unchanged']=receipt['sdk_before']==receipt['sdk_after']
   receipt['jdk_after']=snapshot(pathlib.Path(receipt['tool_paths']['jdk']));receipt['jdk_unchanged']=receipt['jdk_inputs']==receipt['jdk_after']
   receipt['gradle_after']=bounded_inventory(pathlib.Path(receipt['tool_paths']['gradle']),max_files=1000,max_bytes=536870912);receipt['gradle_unchanged']=receipt['gradle_inputs']==receipt['gradle_after']
   if not receipt['jdk_unchanged'] or not receipt['gradle_unchanged']:raise RuntimeError('cached JDK/Gradle modified')
  if 'manifest' in locals():
   for item in manifest['immutable_harness_inputs']:
    path=harness/item['path'];remaining()
    if item['kind']=='file' and (not path.is_file() or path.is_symlink() or hashlib.sha256(path.read_bytes()).hexdigest()!=item['sha256']):raise RuntimeError('harness source/config mutated')
    if item['kind']=='link' and (not path.is_symlink() or os.readlink(path)!=item['target']):raise RuntimeError('harness source link mutated')
   receipt['immutable_harness_inputs_unchanged']=True
  receipt['immutable_sources_after_unchanged']=all(hashlib.sha256(pathlib.Path(item['path']).read_bytes()).hexdigest()==item['sha256'] for item in frozen['inputs']) if 'frozen' in locals() else None
  if receipt['immutable_sources_after_unchanged'] is not True:raise RuntimeError('immutable source changed/unknown')
  receipt['base_disk_bytes']=tree_bytes(BASE);receipt['generated_disk_bytes']=tree_bytes(harness)
  if receipt['base_disk_bytes']>4294967296 or receipt['generated_disk_bytes']>1073741824:raise RuntimeError('postcheck disk cap')
  if not receipt['source_unchanged'] or ('sdk_before' in receipt and not receipt['sdk_unchanged']):raise RuntimeError('source/SDK modified')
 except BaseException as error:
  receipt.update(state='failed',exit_code=1,postcheck_error=type(error).__name__+':'+str(error))
  if receipt.get('post_terminal_outputs',{}).get('state')=='pending':receipt['post_terminal_outputs']['state']='failed-unknown-partial-inventory'
 finally:signal.setitimer(signal.ITIMER_REAL,0)
 receipt['postcheck_elapsed_s']=time.monotonic()-post;receipt['total_elapsed_s']=time.monotonic()-started
 transport=receipt.get('transport',{})
 receipt['cumulative_maven_preflight_tls_bytes']=MAVEN_PRIOR_BYTES+transport.get('tls_bytes_read_both_directions',0)
 receipt['remaining_aggregate_maven_tls_bytes']=1073741824-receipt['cumulative_maven_preflight_tls_bytes']
 receipt['cumulative_stage_b_accounted_bytes']=457359786+914852+12994+receipt['cumulative_maven_preflight_tls_bytes']
 receipt['cumulative_a1_b_tool_metadata_plus_b_tls_accounted_bytes']=receipt['cumulative_stage_b_accounted_bytes']+64199567+16129
 receipt['accounting_scope']='archive/metadata body bytes plus bidirectional application TLS; not exact wire bytes, excludes CONNECT/lower-layer overhead'
 if receipt['cumulative_maven_preflight_tls_bytes']>1073741824 or receipt['cumulative_a1_b_tool_metadata_plus_b_tls_accounted_bytes']>1610612736:receipt.update(state='failed',exit_code=1,cumulative_transfer_cap_failed=True)
 if receipt['execution_elapsed_s']>600 or receipt['cleanup_elapsed_s']>20 or receipt['postcheck_elapsed_s']>40 or members or receipt.get('cleanup_error') or receipt.get('transport_cleanup_error') or transport.get('admitted_handlers',0) or transport.get('active_connections',0) or transport.get('pending_handlers',0) or transport.get('pending_accepted_connections',0) or transport.get('accept_thread_alive',False) or transport.get('budget_exhausted'):
  receipt.update(state='failed',exit_code=1,bounds_or_cleanup_failed=True)
 if receipt['state']=='execution-complete':receipt['state']='passed'
 save()
print(run/'receipt.json')
raise SystemExit(receipt['exit_code'])
