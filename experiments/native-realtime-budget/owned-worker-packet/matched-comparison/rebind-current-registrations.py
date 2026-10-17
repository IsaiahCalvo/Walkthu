# SPDX-License-Identifier: MIT
# Child-free full-map preflight. Exactly three parent-approved unused registration
# pins may change; actual replay/packages/inputs/numerics/caps cannot change.
from pathlib import Path
import argparse,hashlib,json,resource,signal,time,uuid

HERE=Path(__file__).resolve().parent;WORK=Path('/workspace/scratch/native-worker-assets-external')
PRIOR_SHA='0e69ff3b7221c7dd73a971238339b901667ffa2508005ae2039587ab8ca8727d'
ROOT='/workspace/scratch/indoor-runtime/'
APPROVED={
 ROOT+'apps/mobile/modules/walkthu-vio-assets/android/build.gradle':('old-2257-build.gradle','current-2d066-build.gradle','2257f75b','2d066aee'),
 ROOT+'apps/mobile/src/features/capture/NativeTrackingProvider.tsx':('old-ff232-NativeTrackingProvider.tsx','current-b1cc-NativeTrackingProvider.tsx','ff232f81','b1cc7dbf'),
 ROOT+'apps/mobile/src/features/capture/NativeTrackingProvider.test.ts':('old-ff232-NativeTrackingProvider.test.ts','current-b1cc-NativeTrackingProvider.test.ts','ff232f81','b1cc7dbf')}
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
 start=time.monotonic();proof=Path(a.proof_directory);report_path=proof/'all-input-preflight.json'
 report={'schema':'owned-worker-three-approved-registration-preflight/v1','status':'failed','checkedInputCount':0,'originalMapInputCount':1506,'mismatches':[],'targetStarted':False,'kernelOrBrowserExecuted':False,'addressSpaceCapBytes':256*1024**2,'streamChunkBytes':1024*1024}
 def deadline(*unused):raise TimeoutError('metadata28s-source-preflight-cap')
 signal.signal(signal.SIGALRM,deadline);signal.alarm(28);resource.setrlimit(resource.RLIMIT_AS,(256*1024**2,256*1024**2))
 try:
  prior=Path(a.prior_plan);assert digest(prior)==PRIOR_SHA;old=json.loads(prior.read_text());assert len(old['inputs'])==1506;old_map={r['path']:r for r in old['inputs']}
  current={};provenance=[];blob_paths=[]
  for path,(before_name,after_name,before_commit,after_commit)in APPROVED.items():
   before_path=proof/before_name;after_path=proof/after_name;before=before_path.read_bytes();after=after_path.read_bytes()
   assert len(before)==old_map[path]['bytes']and hashlib.sha256(before).hexdigest()==old_map[path]['sha256']
   assert Path(path).read_bytes()==after,'current-root-not-validated-approved-blob'
   if path.endswith('build.gradle'):assert before.count(OLD_MANIFEST.encode())==1 and before.replace(OLD_MANIFEST.encode(),NEW_MANIFEST.encode())==after
   current[path]={'path':path,'bytes':len(after),'sha256':hashlib.sha256(after).hexdigest()};blob_paths.extend([before_path,after_path])
   provenance.append({'path':path,'historicalRootCommit':before_commit,'validatedCurrentRootCommit':after_commit,'before':old_map[path],'after':current[path]})
  checked=[]
  for source in old['inputs']:
   path=Path(source['path'])
   try:actual={'path':source['path'],'bytes':path.stat().st_size,'sha256':digest(path)}
   except OSError as error:actual={'path':source['path'],'errorType':type(error).__name__}
   checked.append(actual);report['checkedInputCount']+=1
   if actual!=source:report['mismatches'].append({'expected':source,'actual':actual})
  assert report['checkedInputCount']==1506 and len(report['mismatches'])==3 and {r['expected']['path']for r in report['mismatches']}==set(APPROVED),'additional-or-missing-input-mismatch'
  assert all(r['actual']==current[r['expected']['path']]for r in report['mismatches'])
  report.update(status='passed-all1506-with-three-authorized-registration-updates',unchangedOriginalInputs=1503,approvedCurrentRootProvenance=provenance,
   allOtherOriginalRowsRetained=True,rootProductionWritten=False,checkedActualMapSha256=hashlib.sha256((json.dumps(checked,sort_keys=True,separators=(',',':'))+'\n').encode()).hexdigest(),
   registrationConsumption='Gradle and NativeTrackingProvider TSX/test are not imported by matched run.cjs, actual RN bridge bundle or immutable actual packaged URLWorker; inherited broad prior150 mobile registration guards are retained and refreshed, not removed.',
   separateSourceReviewBasis='Parent approved root2d066 +rootb1cc7; Physical ACK0a999d9b/root468e1136 and51controls/dualtypes apply to separate V2 app route, not claimed as ABBA qualification.',
   originalZeroCallAttemptStillFailed=True,originalOneRowPreflightStillFailed=True,elapsedS=time.monotonic()-start)
  write(report_path,report)
  inputs={r['path']:dict(r)for r in old['inputs']};inputs.update(current)
  failure_receipt=Path(a.failed_receipt);failed=json.loads(failure_receipt.read_text());assert failed['status']=='failed'and not failed['remaining_owned']and not failed['remaining_groups']and 'pid'not in failed
  one_row_report=Path(a.one_row_preflight);one=json.loads(one_row_report.read_text());assert one['status']=='failed-source-preflight-or-freeze'and one['checkedInputCount']==1506 and len(one['mismatches'])==3
  for path in [prior,Path(__file__).resolve(),report_path,failure_receipt,one_row_report]+blob_paths:inputs[str(path.resolve())]=pin(path)
  ident=str(uuid.uuid4());out=WORK/('owned-worker-matched-'+ident);file=WORK/('owned-worker-matched-current-registration-plan-'+ident+'.json');assert not out.exists()
  plan={**old,'schema':'owned-worker-matched-current-three-registration-plan/v1','status':'prepared-unexecuted-await-root-lease','command':[*old['command'][:-1],str(out/'actual')],'inputs':sorted(inputs.values(),key=lambda r:r['path']),'output_directory':str(out),'owned_temp_directory':str(out/'owned-temp'),
   'priorFailedPreflightPlanSha256':PRIOR_SHA,'priorFailedPreflightReceipt':pin(failure_receipt),'priorFailedOneRowPreflight':pin(one_row_report),'authorizedCurrentRootPinDeltas':provenance,'independentAll1506Preflight':pin(report_path),'source_input_bytes':sum(r['bytes']for r in inputs.values()),
   'sourcePinRebindScope':'exact3 inherited unused registration rows: Gradle2677/root2d066 +NativeTrackingProvider TSX/test rootb1cc7; all remaining1503 byte identities and all validation remain'}
  assert plan['command'][:-1]==old['command'][:-1]and plan['packages']==old['packages']and plan['seal']==old['seal']and plan['journalJoin']==old['journalJoin']
  for key in ['order','scheduledContexts','scheduledProcessCalls','whole_s','execution_s','maxRpcMs','maxInitMs','additional_reservation_bytes','minor_reservation_bytes','output_cap_bytes','owned_temp_cap_bytes','file_cap_bytes','declared_affinity','allowed_task_affinity']:assert plan[key]==old[key]
  write(file,plan);python='/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python'
  pointer={'plan':str(file),'sha256':digest(file),'output':str(out),'status':plan['status'],'pins':len(plan['inputs']),'command':['timeout','--kill-after=5s','185s','taskset','-c','3,4',python,'-B',str(HERE/'owned-supervise.py'),'--plan',str(file),'--sha256',digest(file),'--output',str(out)]}
  write(HERE/'current-registration-runtime-pointer.json',pointer);write(HERE/'current-registration-runtime-plan.json',plan);write(Path('/tmp/walkthu-native-realtime-budget-external/next-owned-worker-matched-current-registration.json'),pointer)
  print(json.dumps({'status':report['status'],'checkedOriginalInputs':1506,'unchangedOriginalInputs':1503,'explicitMetadataDeltas':3,'preflightReportSha256':digest(report_path),'elapsedS':time.monotonic()-start,'runtimePlanSha256':pointer['sha256'],'runtimePins':pointer['pins'],'runtimeStarted':False}))
 except BaseException as error:
  report.update(status='failed-source-preflight-or-freeze',errorType=type(error).__name__,error=str(error)[:220],elapsedS=time.monotonic()-start);write(report_path,report);raise
 finally:signal.alarm(0)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--prior-plan',required=True);p.add_argument('--proof-directory',required=True);p.add_argument('--failed-receipt',required=True);p.add_argument('--one-row-preflight',required=True);main(p.parse_args())
