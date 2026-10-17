# SPDX-License-Identifier: MIT
# Child-free source/byte preflight and one explicitly authorized metadata rebind.
# No target imports, browser, compiler, module invocation or app/source mutation.
from pathlib import Path
import argparse,hashlib,json,resource,signal,sys,time,uuid

HERE=Path(__file__).resolve().parent;WORK=Path('/workspace/scratch/native-worker-assets-external')
PRIOR_SHA='0e69ff3b7221c7dd73a971238339b901667ffa2508005ae2039587ab8ca8727d'
TARGET='/workspace/scratch/indoor-runtime/apps/mobile/modules/walkthu-vio-assets/android/build.gradle'
OLD_MANIFEST='8aa768b5270fddc25e926a95da2db590536ffaf17e559b771a8ef5e714f6ad65'
NEW_MANIFEST='26771ae75d52ec49442b5c50a170469a3c840b9e1fc36c934b110105171f9901'
def digest(path):
 h=hashlib.sha256()
 with Path(path).open('rb')as f:
  while True:
   chunk=f.read(1024*1024)
   if not chunk:break
   h.update(chunk)
 return h.hexdigest()
def pin(path):
 p=Path(path).resolve();return {'path':str(p),'bytes':p.stat().st_size,'sha256':digest(p)}
def write(path,value):Path(path).write_text(json.dumps(value,indent=2)+'\n')
def main(a):
 start=time.monotonic();report_path=Path(a.proof_directory)/'all-input-preflight.json'
 report={'schema':'owned-worker-one-registration-pin-preflight/v1','status':'failed','checkedInputCount':0,'originalMapInputCount':1506,'mismatches':[],'targetStarted':False,'kernelOrBrowserExecuted':False,'addressSpaceCapBytes':256*1024**2,'streamChunkBytes':1024*1024}
 def deadline(*unused):raise TimeoutError('metadata28s-source-preflight-cap')
 signal.signal(signal.SIGALRM,deadline);signal.alarm(28)
 resource.setrlimit(resource.RLIMIT_AS,(256*1024**2,256*1024**2))
 try:
  prior=Path(a.prior_plan);assert digest(prior)==PRIOR_SHA;old=json.loads(prior.read_text());assert len(old['inputs'])==1506
  old_blob=Path(a.proof_directory)/'old-2257-build.gradle';new_blob=Path(a.proof_directory)/'current-2d066-build.gradle'
  before=old_blob.read_bytes();after=new_blob.read_bytes();row=next(r for r in old['inputs']if r['path']==TARGET)
  assert len(before)==row['bytes']and hashlib.sha256(before).hexdigest()==row['sha256']
  assert before.count(OLD_MANIFEST.encode())==1 and before.replace(OLD_MANIFEST.encode(),NEW_MANIFEST.encode())==after,'not-exact-single-manifest-literal-change'
  assert Path(TARGET).read_bytes()==after,'current-root-not-validated-2d066-blob'
  expected_new=pin(new_blob);checked=[]
  for source in old['inputs']:
   path=Path(source['path'])
   try:actual={'path':source['path'],'bytes':path.stat().st_size,'sha256':digest(path)}
   except OSError as error:actual={'path':source['path'],'errorType':type(error).__name__}
   checked.append(actual);report['checkedInputCount']+=1
   if actual!=source:report['mismatches'].append({'expected':source,'actual':actual})
  assert report['checkedInputCount']==1506 and len(report['mismatches'])==1,'additional-or-missing-original-input-mismatch'
  mismatch=report['mismatches'][0];assert mismatch['expected']['path']==TARGET and mismatch['actual']['bytes']==expected_new['bytes']and mismatch['actual']['sha256']==expected_new['sha256']
  report.update(status='passed-all1506-with-one-authorized-registration-pin-update',unchangedOriginalInputs=1505,
   validatedCurrentRootCommit='2d066aee',historicalExpectedRootCommit='2257f75b',oldManifestSha256=OLD_MANIFEST,newManifestSha256=NEW_MANIFEST,
   exactOneLiteralChange=True,sourceBytesWrittenToRoot=False,checkedActualMapSha256=hashlib.sha256((json.dumps(checked,sort_keys=True,separators=(',',':'))+'\n').encode()).hexdigest(),
   registrationConsumption='Gradle is not consumed by run.cjs/esbuild RN bridge/actual packaged URLWorker; inherited broad prior150 source registration pin. Retained and updated, never removed.',
   originalAttemptStillFailed=True,elapsedS=time.monotonic()-start)
  write(report_path,report)
  inputs={r['path']:dict(r)for r in old['inputs']};inputs[TARGET]={'path':TARGET,'bytes':expected_new['bytes'],'sha256':expected_new['sha256']}
  failed_receipt=Path(a.failed_receipt)
  failed=json.loads(failed_receipt.read_text());assert failed['status']=='failed'and not failed['remaining_owned']and not failed['remaining_groups']and failed['error']==TARGET and 'pid'not in failed
  for path in [prior,Path(__file__).resolve(),report_path,old_blob,new_blob,failed_receipt]:inputs[str(path.resolve())]=pin(path)
  ident=str(uuid.uuid4());out=WORK/('owned-worker-matched-'+ident);file=WORK/('owned-worker-matched-registration-plan-'+ident+'.json')
  assert not out.exists()
  plan={**old,'schema':'owned-worker-matched-current-registration-plan/v1','status':'prepared-unexecuted-await-root-lease','command':[*old['command'][:-1],str(out/'actual')],
   'inputs':sorted(inputs.values(),key=lambda r:r['path']),'output_directory':str(out),'owned_temp_directory':str(out/'owned-temp'),
   'priorFailedPreflightPlanSha256':PRIOR_SHA,'priorFailedPreflightReceipt':pin(failed_receipt),'authorizedRegistrationPinDelta':report['mismatches'],
   'independentAll1506Preflight':pin(report_path),'source_input_bytes':sum(r['bytes']for r in inputs.values()),
   'sourcePinRebindScope':'exact one unused historical Gradle manifest registration hash updated to actual validated root2d066; all prior validations retained, runtime/math/assets/packets/caps unchanged'}
  assert plan['command'][:-1]==old['command'][:-1]and plan['packages']==old['packages']and plan['seal']==old['seal']and plan['journalJoin']==old['journalJoin']
  assert plan['order']==['oldcopy','receiveowned','receiveowned','oldcopy']and plan['scheduledContexts']==12 and plan['scheduledProcessCalls']==16
  assert plan['whole_s']==180 and plan['execution_s']==170 and plan['maxRpcMs']==900 and plan['maxInitMs']==5000
  for key in ['additional_reservation_bytes','minor_reservation_bytes','output_cap_bytes','owned_temp_cap_bytes','file_cap_bytes','declared_affinity','allowed_task_affinity']:assert plan[key]==old[key]
  write(file,plan);python='/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python'
  location={'plan':str(file),'sha256':digest(file),'output':str(out),'status':plan['status'],'pins':len(plan['inputs']),'command':['timeout','--kill-after=5s','185s','taskset','-c','3,4',python,'-B',str(HERE/'owned-supervise.py'),'--plan',str(file),'--sha256',digest(file),'--output',str(out)]}
  write(HERE/'registration-runtime-pointer.json',location);write(HERE/'registration-runtime-plan.json',plan)
  write(Path('/tmp/walkthu-native-realtime-budget-external/next-owned-worker-matched-registration.json'),location)
  print(json.dumps({'status':report['status'],'checkedOriginalInputs':1506,'unchangedOriginalInputs':1505,'explicitRegistrationDelta':1,'preflightReportSha256':digest(report_path),'elapsedS':time.monotonic()-start,'runtimePlanSha256':location['sha256'],'runtimePins':location['pins'],'runtimeStarted':False}))
 except BaseException as error:
  report.update(status='failed-source-preflight-or-freeze',errorType=type(error).__name__,error=str(error)[:220],elapsedS=time.monotonic()-start);write(report_path,report);raise
 finally:signal.alarm(0)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--prior-plan',required=True);p.add_argument('--proof-directory',required=True);p.add_argument('--failed-receipt',required=True);main(p.parse_args())
