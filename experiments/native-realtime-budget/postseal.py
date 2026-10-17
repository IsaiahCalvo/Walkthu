# SPDX-License-Identifier: MIT
# Sealed metadata-only chronology; no GT, pixels/poses emitted, estimator or source rerun.
import pathlib,json,hashlib,sys,os,time
root=pathlib.Path(__file__).resolve().parents[2]
base=pathlib.Path('/tmp/walkthu-native-realtime-budget-external/run-393be034-6c2b-4740-a2e8-6880abdb5dca')
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
receipt=json.loads((base/'receipt.json').read_text());assert receipt['exit_code']==1 and receipt['source_unchanged']and not receipt['remaining_owned']and not receipt['remaining_groups']
try:os.killpg(receipt['pid'],0)
except ProcessLookupError:pass
else:raise AssertionError('owned-runner-still-live')
result=json.loads((base/'actual/result.json').read_text());output=[]
for case in result['cases']:
 raw=base/'actual'/(case['id']+'-authored-raw.jsonl');assert sha(raw)==case['rawSha256'];rows=[json.loads(line)for line in raw.read_text().splitlines()]
 indexed=list(enumerate(rows));batches=[(i,r['payload'])for i,r in indexed if r['kind']=='imu-published'];states=[(i,r['snapshot'])for i,r in indexed if r['kind']=='actual-flow-state'];ready=[i for i,s in states if s['phase']=='ready'];retiring=[i for i,s in states if s['phase']=='retiring'];assert ready and retiring
 ready_i,retire_i=ready[0],retiring[0];startup=case['flowBeforeFinalClose']['startupImuRecordsUnknown'];prefix=[];used=0
 for i,b in batches:
  if used==startup:break
  used+=len(b['samples']);prefix.append((i,b))
 assert used==startup
 attempted=batches[len(prefix):];assert len(attempted)==1 and case['sourceErrors']==[{'channel':'imu','reason':'native-imu-loss-reset-required'}]
 fail_i,fail=attempted[0];assert ready_i<retire_i and fail_i<retire_i
 consumed=sum(1 for r in rows if r['kind']=='actual-precall-worker-input');assert consumed==0 and case['completedWorkerFrames']==0
 def gaps(samples):
  last={};values=[]
  for sample in samples:
   kind=sample['kind'];n=int(sample['timestampNs'])
   if kind in last:values.append(n-last[kind])
   last[kind]=n
  return {'maximumNs':str(max(values))if values else None,'over20ms':sum(x>20000000 for x in values),'nonpositive':sum(x<=0 for x in values)}
 generated=[r['sample']for r in rows if r['kind']=='sensor-callback'];startup_samples=[s for _,b in prefix for s in b['samples']];failure_samples=fail['samples'];drops=[(i,r)for i,r in indexed if r['kind']=='imu-unpublished-drop'];origin=int(case['producer']['originNs'])
 def batch_meta(batch):
  samples=batch['samples'];return {'records':len(samples),'droppedSamples':batch['droppedSamples'],'droppedBatchesForUnacknowledgedImu':batch['droppedBatchesForUnacknowledgedImu'],'firstSensorOrdinal':samples[0]['observationOrdinal'],'lastSensorOrdinal':samples[-1]['observationOrdinal'],'sourceOffsetFirstMs':(int(samples[0]['timestampNs'])-origin)/1e6,'sourceOffsetLastMs':(int(samples[-1]['timestampNs'])-origin)/1e6,'withinBatchPerKindGaps':gaps(samples)}
 all_ord=[s['observationOrdinal']for s in generated];assert all(b>a for a,b in zip(all_ord,all_ord[1:]))
 p=case['producer'];assert p['rawRecordsGenerated']==p['rawRecordsPublished']+p['droppedSamples']+p['retiredUnpublishedSamples'];assert p['scheduledCameraOpportunities']==p['observedCameraOpportunities']+p['missedCameraSchedulerSlots']+p['remainingScheduledAfterLastObservedSlot'];assert p['observedCameraOpportunities']==p['framesPublished']+p['cameraDroppedForPendingAck']+p['cameraCadenceSkipped']
 first_nonzero=next((j for j,(_,b)in enumerate(batches)if int(b['droppedSamples'])or int(b['droppedBatchesForUnacknowledgedImu'])),None)
 last_startup=prefix[-1][1]
 output.append({'id':case['id'],'operationalStatus':case['status'],'productionMs':case['productionMs'],'backendFrameTransactions':consumed,'actualOwnedWorkerCreateRecords':sum(r['kind']=='actual-owned-worker-created'for r in rows),'startupFramesNotAdmitted':case['flowBeforeFinalClose']['startupFramesNotAdmitted'],'startupImuRecordsUnknown':startup,'startupBatches':len(prefix),'attemptedAfterReadyBatches':len(attempted),'firstNonzeroLossBatchZeroBased':first_nonzero,'firstNonzeroLossWasStartupBatch':first_nonzero<len(prefix),'dropAttemptsDeliveredInRecordOrderBeforeReady':sum(i<ready_i for i,_ in drops),'dropAttemptsDeliveredInRecordOrderAfterReadyBeforeFailure':sum(ready_i<i<retire_i for i,_ in drops),'dropAttemptCount':len(drops),'droppedSampleCount':p['droppedSamples'],'lastDropOffsetMs':(int(drops[-1][1]['sourceReceiptNs'])-origin)/1e6 if drops else None,'lastStartupBatch':batch_meta(last_startup),'firstAttemptedReadyBatch':batch_meta(fail),'lossCountersChangedBetweenLastStartupAndFailedBatch':any(fail[k]!=last_startup[k]for k in ['droppedSamples','droppedBatchesForUnacknowledgedImu']),'generatedPerKindGaps':gaps(generated),'startupPublishedPerKindGaps':gaps(startup_samples),'attemptedFreshBatchPerKindGaps':gaps(failure_samples),'rawOrdinalStrictlyIncreasing':True,'rawSampleConservation':True,'cameraDenominatorConservation':True,'sourceErrors':case['sourceErrors'],'heldOnce':case['heldOnce'],'retired':case['retired'],'withdrawn':case['withdrawn'],'strictCleanup':case['strictCleanup'],'producer':{k:p[k]for k in ['scheduledCameraOpportunities','observedCameraOpportunities','missedCameraSchedulerSlots','remainingScheduledAfterLastObservedSlot','framesPublished','frameAcks','cameraDroppedForPendingAck','cameraCadenceSkipped','rawRecordsGenerated','rawRecordsPublished','imuBatchesPublished','imuAcks','droppedSamples','droppedBatchesForUnacknowledgedImu','retiredUnpublishedSamples','retiredPendingImu','maximumPublishedCameraGapNs','observedSensorTiming']},'rawFile':{'path':str(raw),'bytes':raw.stat().st_size,'sha256':sha(raw)}})
report={'schema':'sealed-native-realtime-budget-chronology/v1','wholeStatus':receipt['status'],'wholeSeconds':receipt['elapsed_s'],'appSourceUnchanged':True,'sourceInputs':365,'cases':output,'clockInterpretation':'authored shared JS monotonic only; state/drop relation is parent record delivery order, not an Android acquisition or independently mapped cross-realm clock','knownMeasurementGap':'Exact IMU-ACK receipt times were not recorded; counters/window state and observed callback/drop order are retained. No causal ACK-latency or exact ready-source-time inference.','noEarlierFrameAbiOrRetainedImuWindow':True,'startupBaselineAuthorization':False,'internalOrPostAdmissionLossRemainsFatal':True,'runtimeRerun':False,'nativeQualified':False,'metricPose':None}
target=base/'postseal-chronology.json';target.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'report':str(target),'sha256':sha(target),'cases':[{'id':c['id'],'firstNonzeroStartup':c['firstNonzeroLossWasStartupBatch'],'dropsBeforeReady':c['dropAttemptsDeliveredInRecordOrderBeforeReady'],'dropsAfterReadyBeforeFailure':c['dropAttemptsDeliveredInRecordOrderAfterReadyBeforeFailure'],'counterDeltaLastStartupToFailure':c['lossCountersChangedBetweenLastStartupAndFailedBatch'],'failedBatchGaps':c['attemptedFreshBatchPerKindGaps']}for c in output]}))
