"""MIT. Fresh bounded source/artifact guarded software integration, never phone qualification."""
from pathlib import Path
import argparse,ctypes,hashlib,importlib.util,json,math,os,resource,signal,subprocess,sys,time,uuid
HERE=Path(__file__).resolve().parent
BASE=HERE.parent

def main():
 started=time.monotonic();sys.dont_write_bytecode=True;os.sched_setaffinity(0,{2})
 cli=argparse.ArgumentParser();cli.add_argument('action',choices=['controls','assets','browser']);cli.add_argument('--plan-sha256',required=True);cli.add_argument('--assets-manifest');cli.add_argument('--assets-sha256');args=cli.parse_args()
 cap=120 if args.action=='controls'else 60 if args.action=='assets'else 180
 folder=Path('/tmp/walkthu-basalt-frontend-pipeline-external')/('worker-'+args.action+'-'+str(uuid.uuid4()));folder.mkdir()
 r={'status':'pending','action':args.action,'id':folder.name,'output':str(folder),'whole_cap_s':cap,'plan_sha256':args.plan_sha256,'nativeQualified':False,'numericalParity':'failed','liveLatencyQualified':False,'expectedTransactions':4 if args.action=='browser'else 0,'cases':{k:{'status':'not-executed','expected':v}for k,v in {'authored160x120':2,'authored240square':2}.items()}}
 save=lambda:(folder/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
 save();plan=None;child=None;runner=None;manifest=None
 def remaining():
  value=cap-(time.monotonic()-started)
  if value<=0:raise TimeoutError('whole-stage-deadline')
  return value
 def sha(p):
  d=hashlib.sha256()
  with Path(p).open('rb')as f:
   for chunk in iter(lambda:f.read(65536),b''):remaining();d.update(chunk)
  return d.hexdigest()
 def disk():
  n=sum(p.stat().st_size for p in folder.rglob('*')if p.is_file())
  if n>128*1024**2 or os.statvfs(folder).f_bavail*os.statvfs(folder).f_frsize<512*1024**2:raise ValueError('output-disk-or-reserve-cap')
  return n
 def verify():
  for p in plan['inputs']:
   path=Path(p['path'])
   if path.stat().st_size!=p['bytes']or sha(path)!=p['sha256']:raise ValueError('frozen-source-or-runtime-changed:'+str(path))
  if manifest:
   for name,p in manifest['files'].items():
    path=Path(args.assets_manifest).parent/name
    if path.stat().st_size!=p['bytes']or sha(path)!=p['sha256']:raise ValueError('asset-input-or-output-changed')
   if sha(args.assets_manifest)!=args.assets_sha256:raise ValueError('asset-manifest-changed')
 try:
  def interrupt(*_):raise InterruptedError('stage-interrupted')
  def alarm(*_):raise TimeoutError('inclusive-stage-deadline')
  signal.signal(signal.SIGTERM,interrupt);signal.signal(signal.SIGINT,interrupt);signal.signal(signal.SIGALRM,alarm);signal.alarm(max(1,math.ceil(cap-10-(time.monotonic()-started))))
  planFile=HERE/'mobile-plan.json'
  if sha(planFile)!=args.plan_sha256:raise ValueError('plan-sha')
  plan=json.loads(planFile.read_text())
  if str(HERE.parent.parent.parent)!=plan['executionTree']:raise ValueError('isolated-executing-tree')
  sys.path.insert(0,str(BASE));spec=importlib.util.spec_from_file_location('cleanup_runner',BASE/'run.py');runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner)
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or runner.children():raise ValueError('fresh-subreaper')
  if args.action=='browser':
   if not args.assets_manifest or not args.assets_sha256 or sha(args.assets_manifest)!=args.assets_sha256:raise ValueError('exact-assets-required')
   manifest=json.loads(Path(args.assets_manifest).read_text())
   if manifest['protocol']!='walkthu-original-flow-native-worker-assets/v1':raise ValueError('separate-experimental-artifact-authority')
  verify();disk();r['pre_guard_passed']=True;save()
  command=[plan['runtime']['node']['path'],str(HERE/('mobile-materialize.cjs'if args.action=='assets'else'mobile-browser.cjs'))]
  if args.action=='controls':command=[plan['runtime']['node']['path'],'--test','--test-reporter=tap','--test-concurrency=1',*[str(HERE/name)for name in ['owner.test.mjs','webview-host.test.mjs','bridge-factory.test.mjs','client.test.mjs','runtime.test.mjs','telemetry.test.mjs']]]
  if args.action=='assets':command +=[str(folder/'assets')]
  elif args.action=='browser':command +=[str(Path(args.assets_manifest).parent),str(folder/'browser'),str(planFile),args.assets_sha256]
  r['command']=command;r['child_status']='started';save();before=time.monotonic()
  def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(33554432,33554432));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
  with(folder/'stdout.txt').open('xb')as log:
   child=subprocess.Popen(command,cwd=HERE,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'})
   try:r['exit_code']=child.wait(timeout=remaining()-10)
   finally:r['child_wall_s']=time.monotonic()-before
  r['child_status']='exited';r['status']='passed'if r['exit_code']==0 else'failed'
  if args.action=='controls':
   report=(folder/'stdout.txt').read_text();r['expected_controls']=26;r['all26_mobile_controls_passed']=('# tests 26\n'in report and '# pass 26\n'in report and '# fail 0\n'in report)
   if not r['all26_mobile_controls_passed']:raise ValueError('all-control-denominators-required')
 except BaseException as error:r.update(status='failed',error_type=type(error).__name__,reason=str(error)[:300])
 finally:
  signal.alarm(0)
  try:
   if runner:r['remaining_owned']=runner.clean(child)
   if child:
    try:os.killpg(child.pid,0);r['group_absent']=False
    except ProcessLookupError:r['group_absent']=True
   if not runner or plan is None:raise ValueError('no-verified-plan')
   signal.alarm(max(1,math.ceil(remaining())));verify();r['post_guard_passed']=True
   if r.get('remaining_owned')or not r.get('group_absent'):raise ValueError('strict-owned-cleanup')
   inner=folder/'browser/browser.json'
   if inner.exists():r['browser']=json.loads(inner.read_text())
   if args.action=='assets'and r['status']=='passed':
    target=folder/'assets/apk-assets/walkthu-original-flow-assets/manifest.json';r['assetManifest']={'path':str(target),'bytes':target.stat().st_size,'sha256':sha(target)};r['apkAssetsDir']=str(target.parent.parent)
   r['disk_bytes']=disk()
   log=folder/'stdout.txt'
   if log.exists():r['stdout_sha256']=sha(log)
  except BaseException as error:r.update(status='failed',final_error=type(error).__name__,final_reason=str(error)[:300])
  signal.alarm(0);r['elapsed_s']=time.monotonic()-started
  if r['elapsed_s']>cap:r['status']='failed';r['whole_cap_exceeded']=True
  save();terminal=time.monotonic()-started
  if terminal>cap:r.update(status='failed',whole_cap_exceeded=True);save()
 print(json.dumps({'status':r['status'],'output':str(folder),'post_receipt_wall_s':terminal}));return 0 if r['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
