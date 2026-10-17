# SPDX-License-Identifier: MIT
# Descriptive sealed-run metadata only. No estimator/GT/selection/clock rewrite.
from pathlib import Path
import hashlib,json,os
ROOT=Path(__file__).resolve().parents[3]
OUT=Path('/tmp/walkthu-native-realtime-budget-external/retained-imu32-realtime-cd306d65-594f-4a1f-96db-c23295329034')
PLAN=OUT.parent/'retained-imu32-realtime-plan-cd306d65-594f-4a1f-96db-c23295329034.json'
EXPECTED='a7514728220e61ebeb08c2add1a8d8bb72d955b78e9798733f7f081a3afdc7d8'
sha=lambda path:hashlib.sha256(path.read_bytes()).hexdigest()
assert sha(PLAN)==EXPECTED
receipt=json.loads((OUT/'receipt.json').read_text());actual=json.loads((OUT/'actual/result.json').read_text());plan=json.loads(PLAN.read_text())
assert receipt['plan_sha256']==EXPECTED and receipt['exit_code']==1 and receipt['status']=='failed'
assert receipt['source_unchanged'] and not receipt['remaining_owned'] and not receipt['remaining_groups']
try:os.killpg(receipt['pid'],0)
except ProcessLookupError:pass
else:raise AssertionError('owned-child-group-still-present')
DOC=ROOT/'docs/research/native-retained-imu32/actual-realtime';DOC.mkdir(parents=True,exist_ok=False)
for source,name in [(PLAN,'plan.json'),(OUT/'receipt.json','receipt.json'),(OUT/'stdout.log','stdout.log')]: (DOC/name).write_bytes(source.read_bytes())
keys=['imuTransportPolicy','pendingImuCapacity','scheduledCameraOpportunities','observedCameraOpportunities','missedCameraSchedulerSlots','cameraDroppedForPendingAck','cameraCadenceSkipped','framesPublished','frameAcks','frameAckRejected','sensorCallbacks','rawRecordsGenerated','rawRecordsPublished','imuBatchesPublished','imuAcks','imuAckRejected','droppedSamples','droppedBatchesForUnacknowledgedImu','retiredUnpublishedSamples','notObservedCameraOpportunities','remainingScheduledAfterLastObservedSlot','ownedRawRecords']
rows=[];inventory=[]
for case in actual['cases']:
 raw=OUT/'actual'/(case['id']+'-authored-raw.jsonl');assert raw.stat().st_size==case['rawBytes'] and sha(raw)==case['rawSha256']
 inventory.append({'path':str(raw),'bytes':raw.stat().st_size,'sha256':sha(raw),'meaning':'external authored raw camera/IMU/context/kernel trace, never Git'})
 kinds={};completions=[]
 for line in raw.open():
  row=json.loads(line);kind=row['kind'];kinds[kind]=kinds.get(kind,0)+1
  if kind=='actual-worker-completion':
   backend=row['backend'];table=backend.get('contributingNativeTransportReports');sources=backend.get('contributingNativeSources',[]);groups=table.get('groups',[]) if table else [];covered=sorted(n for group in groups for n in group['observationOrdinals']);expected=[s['observationOrdinal']for s in sources]
   completions.append({'sequence':row['sequence'],'nativeSourceCount':len(sources),'transportTablePresent':table is not None,'reportGroups':len(groups),'exactDependencyPartition':covered==expected,'allPolicyReportedRetain32':bool(groups) and all(g['imuTransportPolicy']=={'state':'reported','value':'retain-pending-32/v1','reason':'native-reported'} for g in groups),'allCapacityReported32':bool(groups) and all(g['pendingImuCapacity']=={'state':'reported','value':32,'reason':'native-reported'} for g in groups)})
 p=case['producer'];assert p['scheduledCameraOpportunities']==50 and p['rawRecordsGenerated']==p['rawRecordsPublished']+p['droppedSamples']+p['retiredUnpublishedSamples']+p['ownedRawRecords'];assert p['observedCameraOpportunities']+p['notObservedCameraOpportunities']==50
 assert case['strictCleanup'] and case['ownedCleanupVerified'] and case['finalCleanup']['ok']
 rows.append({'id':case['id'],'status':case['status'],'outcome':case['outcome'],'productionMs':case['productionMs'],'rnAdmittedCompletedWorkerFrames':case['completedWorkerFrames'],'rnProcessingMs':case['processingMs'],'workerCompletionsIncludingLate':completions,'processorCallsIncludingUnadmittedStartup':case['processorCalls'],'independentOwnedFrameCopies':case['ownershipCopies'],'candidates':case['candidates'],'heldOnce':case['heldOnce'],'retired':case['retired'],'observedHoldDurationMs':case['holdEndedMs']-case['holdBeganMs'] if case['heldOnce'] else None,'sourceErrorsInRecordedOrder':case['sourceErrors'],'producer':{k:p[k]for k in keys},'maximumPublishedCameraGapMs':int(p['maximumPublishedCameraGapNs'])/1e6,'capture':case['capture'],'finalMailbox':case['finalMailbox'],'strictCleanup':case['strictCleanup'],'ownedCleanupVerified':case['ownedCleanupVerified'],'finalCleanup':case['finalCleanup'],'rowKindCounts':kinds,'rawSha256':case['rawSha256'],'rawBytes':case['rawBytes']})
summary={'schema':'retained-imu32-authored-realtime-actual/v1','status':'failed','actualToolSessionId':28767,'actualToolExitCode':1,'supervisorElapsedS':receipt['elapsed_s'],'planSha256':EXPECTED,'sourcePins':len(plan['inputs']),'sourceHeld':True,'owned':[],'groups':[],'independentlyAbsentChildGroup':receipt['pid'],'processingSha256':plan['processingSha256'],'assetManifestSha256':plan['assets']['manifestSha256'],'actualNode':'v24.19.0 same timing executable as historical failures','cases':rows,'denominators':{'scheduled':150,'observed':sum(r['producer']['observedCameraOpportunities']for r in rows),'notObserved':sum(r['producer']['notObservedCameraOpportunities']for r in rows),'published':sum(r['producer']['framesPublished']for r in rows),'realFrameAcks':sum(r['producer']['frameAcks']for r in rows)},'resource':receipt['resource'],'endpointObservation':receipt['affinity'],'minimumOverlayFreeBytes':receipt['minimum_overlay_free_bytes'],'limits':['Two ordinary cases failed usable-processing verdict; held case is UNKNOWN operational retirement, not sustained throughput or specific camera-gap causation','Actual Worker completions include late results suppressed after source retirement; only admitted completions count','No hardware/native acquisition/calibration/accuracy, measured phone performance or geometric candidate qualification','No source counter, timestamp,128raw/64derived/20ms/250ms/900ms/5s gate relaxation or rescue replay; old packages/failures unchanged']}
(DOC/'summary.json').write_text(json.dumps(summary,indent=2)+'\n');(DOC/'external-inventory.json').write_text(json.dumps(inventory,indent=2)+'\n')
inv={path.relative_to(DOC).as_posix():{'bytes':path.stat().st_size,'sha256':sha(path)}for path in sorted(DOC.iterdir())if path.is_file()};(DOC/'inventory.json').write_text(json.dumps(inv,indent=2)+'\n')
print(json.dumps({'status':'failed-preserved','directory':str(DOC),'inventorySha256':sha(DOC/'inventory.json'),'denominators':summary['denominators'],'owned':[]}))
