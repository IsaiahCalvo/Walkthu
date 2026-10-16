# SPDX-License-Identifier: MIT
from pathlib import Path
import ctypes,hashlib,importlib.util,json,math,os,resource,signal,subprocess,sys,time,uuid
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
def main():
 start=time.monotonic();os.sched_setaffinity(0,{2});sys.dont_write_bytecode=True
 expected=sys.argv[1];folder=Path('/tmp/walkthu-basalt-frontend-pipeline-external')/('native-api-'+str(uuid.uuid4()));folder.mkdir()
 r={'status':'pending','whole_cap_s':300,'api':'actual cached Android36+Expo classes, no framework API stubs','generatedConfig':'own Gradle BuildConfig field mirror only','variants':{v:{'status':'not-executed'}for v in ['absent','injected']},'parser':{'status':'not-executed','expected':24},'nativeQualified':False,'output':str(folder)}
 save=lambda:(folder/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');save();runner=None;child=None;plan=None
 def remaining():
  t=300-(time.monotonic()-start)
  if t<=0:raise TimeoutError('whole-api-cap')
  return t
 def sha(p):
  h=hashlib.sha256()
  with Path(p).open('rb')as f:
   for b in iter(lambda:f.read(65536),b''):remaining();h.update(b)
  return h.hexdigest()
 def verify():
  for p in plan['inputs']:
   if Path(p['path']).stat().st_size!=p['bytes']or sha(p['path'])!=p['sha256']:raise ValueError('actual-api-input-changed')
 def command(argv,cap,name):
  nonlocal child
  record={'label':name,'argv':argv,'status':'not-spawned','cap_s':cap};r.setdefault('commands',[]).append(record);save()
  if cap<=0 or remaining()<=30:raise TimeoutError('no-remaining-api-child-budget')
  before=time.monotonic();child=None
  def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(33554432,33554432));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
  try:
   with(folder/(name+'.txt')).open('xb')as log:
    record['status']='launch-or-exit-unknown';save();child=subprocess.Popen(argv,cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits);record['pid']=child.pid;save()
    record['exit_code']=child.wait(timeout=min(cap,remaining()-30));record['status']='exited'
  except BaseException as error:record['error_type']=type(error).__name__;raise
  finally:
   record['wall_s']=time.monotonic()-before
   record['remaining_owned']=runner.clean(child)
   if child:
    try:os.killpg(child.pid,0);record['group_absent']=False
    except ProcessLookupError:record['group_absent']=True
   save()
  if record['exit_code']or record['remaining_owned']or not record.get('group_absent'):raise RuntimeError('api-child-failed:'+name)
  return record

 try:
  if sha(HERE/'plan.json')!=expected:raise ValueError('api-plan-sha')
  plan=json.loads((HERE/'plan.json').read_text());sys.path.insert(0,str(HERE.parents[1]));spec=importlib.util.spec_from_file_location('owned_cleanup',HERE.parents[1]/'run.py');runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner)
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or runner.children():raise ValueError('fresh-api-subreaper')
  signal.signal(signal.SIGALRM,lambda *_:(_ for _ in()).throw(TimeoutError('inclusive-api-cap')));signal.alarm(max(1,math.ceil(remaining()-25)))
  verify();r['pre_guard_passed']=True;save();compileStart=time.monotonic()
  for variant in ['absent','injected']:
   out=folder/variant;out.mkdir();config=out/'BuildConfig.kt';front=''if variant=='absent'else plan['expectedManifestSha256'];legacy=''if variant=='absent'else'e5cd3a83e7da0d49cc0ed6cf3d4d0a3679c1b7fa014f2ce9a8ceb065bf9629ae'
   config.write_text('package expo.modules.walkthuvioassets\nobject BuildConfig {const val WALKTHU_ORIGINAL_FLOW_ASSET_MANIFEST_SHA256="'+front+'";const val WALKTHU_VIO_ASSET_MANIFEST_SHA256="'+legacy+'"}\n')
   r['variants'][variant]={'status':'started','ownGeneratedConfigSha256':sha(config)};save();r['variants'][variant].update(command(plan['argvPrefix']+['-d',str(out/'classes'),*plan['sources'],str(config)],240-(time.monotonic()-compileStart),variant));r['variants'][variant]['status']='passed';save()
  prefix=plan['argvPrefix'];stdlib=next(p for p in prefix[prefix.index('-classpath')+1].split(':')if '/kotlin-stdlib/'in p)
  r['parser']['status']='started';save();r['parser'].update(command([prefix[0],'-cp',str(folder/'injected/classes')+':'+stdlib,'expo.modules.walkthuvioassets.OriginalFlowHttpSelfTestKt'],10,'parser'))
  report=(folder/'parser.txt').read_text();parsed=json.loads(report);r['parser'].update(parsed)
  if parsed.get('checks')!=24 or parsed.get('status')!='passed':raise ValueError('all-parser-denominators')
  r['status']='passed'
 except BaseException as error:r.update(status='failed',error_type=type(error).__name__,reason=str(error)[:512])
 finally:
  signal.alarm(0)
  try:
   if runner:r['remaining_owned']=runner.clean(child)
   if child:
    try:os.killpg(child.pid,0);r['final_group_absent']=False
    except ProcessLookupError:r['final_group_absent']=True
   if plan:signal.alarm(max(1,math.ceil(remaining())));verify();r['post_guard_passed']=True
   if r.get('remaining_owned')or not r.get('final_group_absent'):r['status']='failed'
   n=sum(p.stat().st_size for p in folder.rglob('*')if p.is_file());r['disk_bytes']=n
   if n>134217728 or os.statvfs(folder).f_bavail*os.statvfs(folder).f_frsize<536870912:raise ValueError('api-disk-cap')
  except BaseException as error:r.update(status='failed',final_reason=str(error)[:512])
  signal.alarm(0);r['whole_s']=time.monotonic()-start
  if r['whole_s']>300:r['status']='failed';r['whole_cap_exceeded']=True
  save();print(json.dumps({'status':r['status'],'output':str(folder),'whole_s':r['whole_s']}))
 return 0 if r['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
