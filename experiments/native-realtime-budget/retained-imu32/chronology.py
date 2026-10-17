# SPDX-License-Identifier: MIT
# Descriptive source-clock/trace-order accounting of one already-sealed failure.
# Never reruns producer, controller, interpolation, kernel, estimator or GT.
from pathlib import Path
import json,hashlib
ROOT=Path(__file__).resolve().parents[3];OUT=Path('/tmp/walkthu-native-realtime-budget-external/retained-imu32-realtime-cd306d65-594f-4a1f-96db-c23295329034')
PLAN=OUT.parent/'retained-imu32-realtime-plan-cd306d65-594f-4a1f-96db-c23295329034.json';EXPECTED='a7514728220e61ebeb08c2add1a8d8bb72d955b78e9798733f7f081a3afdc7d8';sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();assert sha(PLAN)==EXPECTED
plan=json.loads(PLAN.read_text());receipt=json.loads((OUT/'receipt.json').read_text());result=json.loads((OUT/'actual/result.json').read_text());assert receipt['status']=='failed'and receipt['source_unchanged']and not receipt['remaining_owned']and not receipt['remaining_groups']
answer=[]
for case in result['cases']:
 file=OUT/'actual'/(case['id']+'-authored-raw.jsonl');assert sha(file)==case['rawSha256'];rows=[json.loads(line)for line in file.open()]
 pubs=[(i,row['payload'])for i,row in enumerate(rows)if row['kind']=='imu-published'];acks={row['token']for row in rows if row['kind']=='imu-transport-ack'};unacked=[(i,p)for i,p in pubs if p['token']not in acks];assert len(unacked)==1 and unacked[0]==pubs[-1];failureIndex,failed=unacked[0];assert case['capture']['imuBatchesReceived']==len(pubs)and case['capture']['imuBatchesProcessed']==len(acks)
 pre=[(i,row['packet'])for i,row in enumerate(rows)if row['kind']=='actual-precall-worker-input'and i<failureIndex];packetIndex,packet=pre[-1];submitted={b['token']for b in packet['rawImuBatches']};lastPub=max(i for i,p in pubs if p['token']in submitted);queued=[p for i,p in pubs if lastPub<i<failureIndex];assert all(p['token']in acks for p in queued)
 generated={};previousGenerated={};generatedPairs={}
 for row in rows:
  if row['kind']=='sensor-callback':
   sample=row['sample'];kind=sample['kind'];ordinal=sample['observationOrdinal'];generated[ordinal]=sample
   if kind in previousGenerated:generatedPairs[ordinal]=(previousGenerated[kind]['observationOrdinal'],int(sample['timestampNs'])-int(previousGenerated[kind]['timestampNs']))
   previousGenerated[kind]=sample
 assert all(sample==generated[sample['observationOrdinal']]for sample in failed['samples'])
 cursor={};lastOrdinal=0;lastReceipt=None;violations=[];maximumGap=0;receiptRollback=0;duplicates=0;rollback=0;ordinalRollback=0
 for sample in failed['samples']:
  kind=sample['kind'];t=int(sample['timestampNs']);ordinal=sample['observationOrdinal'];rr=int(sample['receiptElapsedRealtimeNs']);ordinalRollback+=ordinal<=lastOrdinal;receiptRollback+=lastReceipt is not None and rr<lastReceipt;assert rr>=t;lastOrdinal=ordinal;lastReceipt=rr
  if kind in cursor:
   prior=cursor[kind];gap=t-int(prior['timestampNs']);duplicates+=gap==0;rollback+=gap<0;maximumGap=max(maximumGap,gap)
   if gap>20_000_000:
    sameGeneratedPair=generatedPairs[ordinal]==(prior['observationOrdinal'],gap);assert sameGeneratedPair;violations.append({'kind':kind,'generatedAndPublishedSameConsecutivePair':sameGeneratedPair,'gapMs':gap/1e6})
  cursor[kind]=sample
 retirementIndex=min(i for i,row in enumerate(rows)if row['kind']=='actual-flow-state'and row['snapshot']['phase']=='retiring');completions=[(i,row)for i,row in enumerate(rows)if row['kind']=='actual-worker-completion']
 sampleEnd=max(int(s['timestampNs'])for b in packet['rawImuBatches']for s in b['samples']);failureEnd=max(int(s['timestampNs'])for s in failed['samples']);phases={}
 for row in rows:
  if row['kind']=='actual-worker-progress':
   p=row['progress'];phases.setdefault((p['rpc'],p['realm'],p['timeOrigin']),[]).append(p)
 costs=[]
 for (rpc,realm,_origin),events in phases.items():
  by={p['stage']:p for p in events}
  if 'worker-process-begin'in by and 'worker-process-complete'in by:
   get=lambda name:by[name]['monotonicMs'];kernel=[];begin=None
   for event in events:
    if event['stage']=='kernel-call-begin':assert begin is None;begin=event['monotonicMs']
    if event['stage']=='kernel-call-end':assert begin is not None;kernel.append(event['monotonicMs']-begin);begin=None
   costs.append({'realm':realm,'rpc':rpc,'workerObservedProcessMs':get('worker-process-complete')-get('worker-process-begin'),'beforeFrontendMs':get('original-flow-begin')-get('worker-process-begin'),'originalFrontendCallAndValidationMs':get('original-flow-end')-get('original-flow-begin'),'cameraAndPumpObservedCallMs':kernel,'cameraAndPumpSumMs':sum(kernel),'afterLastKernelToWorkerCompleteMs':get('worker-process-complete')-max(e['monotonicMs']for e in events if e['stage']=='kernel-call-end')})
  elif 'webview-worker-process-begin'in by and 'webview-worker-process-complete'in by:
   costs.append({'realm':realm,'rpc':rpc,'webviewAwaitWorkerMs':by['webview-worker-process-complete']['monotonicMs']-by['webview-worker-process-begin']['monotonicMs'],'resultEncodingDurationMs':None,'rnEndToEndDurationMs':None})
 queuedCount=sum(len(p['samples'])for p in queued);incoming=len(failed['samples']);firstError=case['sourceErrors'][0]['reason'];classification='actual-authored-generated-internal-over20ms-gap'if violations else 'input-queued-raw128-bound-before-clock-preview'if firstError=='bounded-native-imu-buffer-no-drop'and queuedCount+incoming>128 else'unknown'
 answer.append({'id':case['id'],'firstRecordedError':firstError,'classification':classification,'failedPublicationIndex':len(pubs),'incomingRecords':incoming,'exactGeneratedRecordsRetained':True,'failedBatchInternalClockViolations':violations,'maximumFailedBatchInternalPerKindGapMs':maximumGap/1e6,'duplicateTimestamps':duplicates,'timestampRollback':rollback,'observationOrdinalOrderFailures':ordinalRollback,'receiptRollback':receiptRollback,'lastSubmittedInputRecords':sum(len(b['samples'])for b in packet['rawImuBatches']),'acceptedAckedQueuedRecordsSinceLastSubmission':queuedCount,'queueWithIncomingRecords':queuedCount+incoming,'queueCap':128,'nextSubmissionBeforeFailure':False,'sourceEndSpanSinceSubmittedRawEndMs':(failureEnd-sampleEnd)/1e6,'frameSourceToFailureSourceEndMs':(failureEnd-int(packet['frame']['sourceClock']['value']))/1e6,'sourceSpanMeaning':'same authored source-clock differences, not measured total RPC or Node caller wall durations','workerReturnsBeforeSourceRetirement':sum(i<retirementIndex for i,_ in completions),'workerReturnsAfterSourceRetirement':sum(i>retirementIndex for i,_ in completions),'nativeReportedDropCounters':{'samples':case['producer']['droppedSamples'],'batches':case['producer']['droppedBatchesForUnacknowledgedImu']},'withinRealmObservedCosts':costs,'rawSha256':case['rawSha256']})
sourceFacts=[]
for logical in ['experiments/basalt-generic-native-worker/input.mjs','experiments/basalt-generic-native-worker/imu-loss-admission.mjs','experiments/basalt-generic-native-worker/controller.mjs','experiments/basalt-generic-native-worker/pipeline.mjs','experiments/basalt-generic-native-worker/native-worker-host/runtime.mjs','experiments/native-realtime-budget/retained-imu32/producer.mjs']:
 matches=[p for p in plan['inputs']if p['path'].endswith('/'+logical)];assert len(matches)==1;sourceFacts.append({'logicalPath':logical,'frozenSha256':matches[0]['sha256'],'bytes':matches[0]['bytes']})
summary={'schema':'retained-imu32-first-failure-chronology/v1','status':'descriptive-completed-not-runtime-pass','actualAttempt':str(OUT),'planSha256':EXPECTED,'sourceFacts':sourceFacts,'cases':answer,'conclusions':['160 diagnostic failure is an actual gap between consecutive generated authored callback timestamps also present verbatim inside one published batch; not a source drop-counter delta, delivery-only hole, duplicate or128 queue exhaustion','240 input128 queue guard fires before loss/clock preview while first submission has not been admitted complete; no future watermark may be inferred from the late Worker result','Held450 case has a real successful frame then intentionally blocked next submission;122+10 reaches the unchanged128 queue bound and retires, not an ordinary throughput success','Worker progress intervals are measured only within each explicitly reported realm/timeOrigin; do not subtract them from source-data spans or infer unlogged RN/serialization durations','No current source/cap/timestamp/clock/gate fix is justified by pretending cloud JS callback source is Android sensor acquisition. Native typed alternative remains separate; no new timing attempt or cap relaxation is implemented'],'unresolved':['Why authored callback thread incurred the39ms pause (OS/CPU/GC attribution not measured)','Exact Node caller end-to-end elapsed time for the rejected first240 response and all result serialization/bridge phases; current failure path does not log it','Physical Android callback/acquisition performance, carry/heading/pose accuracy remain unknown']}
DOC=ROOT/'docs/research/native-retained-imu32/chronology';DOC.mkdir(parents=True,exist_ok=False);(DOC/'summary.json').write_text(json.dumps(summary,indent=2)+'\n');inventory={'summary.json':{'bytes':(DOC/'summary.json').stat().st_size,'sha256':sha(DOC/'summary.json')}};(DOC/'inventory.json').write_text(json.dumps(inventory,indent=2)+'\n');print(json.dumps({'status':summary['status'],'cases':len(answer),'inventorySha256':sha(DOC/'inventory.json')}))
