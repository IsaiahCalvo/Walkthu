# SPDX-License-Identifier: MIT
# Sealed metadata analysis only: never decodes images, poses, GT or runs an ABI.
import pathlib,json,hashlib,sys,os,collections
base=pathlib.Path(sys.argv[1]);sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();receipt=json.loads((base/'receipt.json').read_text());assert receipt['exit_code']==1 and receipt['source_unchanged']and not receipt['remaining_owned']and not receipt['remaining_groups']
try:os.killpg(receipt['pid'],0)
except ProcessLookupError:pass
else:raise AssertionError('source-runner-still-live')
results=json.loads((base/'actual/result.json').read_text());output=[]
for case in results['cases']:
 path=base/'actual'/(case['id']+'-authored-raw.jsonl');assert path.stat().st_size<=16*1024**2 and sha(path)==case['rawSha256'];rows=[]
 for line in path.open():
  assert len(rows)<24576;rows.append(json.loads(line))
 groups=collections.defaultdict(list)
 for row in rows:
  if row['kind']=='actual-worker-progress':
   p=row['progress'];groups[(p['realm'],p['rpc'],p['timeOrigin'])].append(p)
 phases=[]
 for (realm,rpc,origin),records in groups.items():
  if not any('process'in r['stage']for r in records):continue
  assert all(b['ordinal']==a['ordinal']+1 and b['monotonicMs']>=a['monotonicMs']for a,b in zip(records,records[1:]));first=records[0]['monotonicMs'];stages=[{'stage':r['stage'],'offsetMs':r['monotonicMs']-first}for r in records];pairs=[]
  for a,b in zip(records,records[1:]):pairs.append({'from':a['stage'],'to':b['stage'],'elapsedMs':b['monotonicMs']-a['monotonicMs']})
  phases.append({'realm':realm,'rpc':rpc,'stages':stages,'adjacentIntervals':pairs,'spanMs':records[-1]['monotonicMs']-first})
 frames=[r['payload']for r in rows if r['kind']=='frame-published'];acks={r['token']:r for r in rows if r['kind']=='frame-transport-ack'};cadence=[]
 for i,f in enumerate(frames):
  ack=acks.get(f['token']);cadence.append({'publishedIndex':i,'sourceToReceiptMs':(int(f['receiptClock']['value'])-int(f['sourceClock']['value']))/1e6,'exactSourceClockAckLatencyMs':None if ack is None else(int(ack['receiptNs'])-int(f['sourceClock']['value']))/1e6,'nextPublishedSourceGapMs':None if i+1==len(frames)else(int(frames[i+1]['sourceClock']['value'])-int(f['sourceClock']['value']))/1e6})
 packets=[r['packet']for r in rows if r['kind']=='actual-precall-worker-input'];completions=[r for r in rows if r['kind']=='actual-worker-completion'];packetStats=[]
 for packet in packets:
  matching=next((r for r in completions if r['sequence']==packet['sequence']),None);first=packet['rawImuBatches'][0];packetStats.append({'sequence':packet['sequence'],'sourceFramePublishedIndex':next(i for i,f in enumerate(frames)if f['token']==packet['frame']['token']),'packetBytes':len(json.dumps(packet,separators=(',',':')).encode()),'rawBatches':len(packet['rawImuBatches']),'rawSamples':sum(len(b['samples'])for b in packet['rawImuBatches']),'counterBaseline':{k:first['nativeDiagnostics'][k]['value']for k in ['droppedSamples','droppedBatchesForUnacknowledgedImu']},'actualWorkerCompletionRecorded':matching is not None,'completedWireBytes':len(json.dumps(matching,separators=(',',':')).encode())if matching else None,'derivedGridCount':len(matching['backend'].get('backendConsumedGridTimes',[]))if matching else None})
 batches=[r['payload']for r in rows if r['kind']=='imu-published'];startup=case['flowBeforeFinalClose']['startupImuRecordsUnknown'];n=0;startupBatches=0
 while n<startup:n+=len(batches[startupBatches]['samples']);startupBatches+=1
 assert n==startup;retained=batches[startupBatches:];baseline={k:retained[0][k]for k in ['droppedSamples','droppedBatchesForUnacknowledgedImu']};changed=[i for i,b in enumerate(retained)if any(b[k]!=baseline[k]for k in baseline)];last={};gaps=[]
 for b in retained:
  for s in b['samples']:
   kind=s['kind'];value=int(s['timestampNs']);
   if kind in last:gaps.append({'kind':kind,'gapNs':value-last[kind]})
   last[kind]=value
 # Scope is reported delivery order, not an inferred cross-realm clock mapping.
 retireIndex=next(i for i,r in enumerate(rows)if r['kind']=='actual-flow-state'and r['snapshot']['phase']=='retiring');completionIndices=[i for i,r in enumerate(rows)if r['kind']=='actual-worker-completion'];stateCompletedIndices=[i for i,r in enumerate(rows)if r['kind']=='actual-flow-state'and r['snapshot']['completedFrames']>0];generated=[r['sample']for r in rows if r['kind']=='sensor-callback'];generatedLast={};generatedGaps=[]
 for s in generated:
  k=s['kind'];v=int(s['timestampNs']);
  if k in generatedLast:generatedGaps.append(v-generatedLast[k])
  generatedLast[k]=v
 occupancy=None
 if len(packets)==1 and len(completions)==1 and case['completedWorkerFrames']==1:
  packet=packets[0];source=[s for b in packet['rawImuBatches']for s in b['samples']];target=int(packet['frame']['sourceClock']['value']);gyros=[s for s in source if s['kind']=='gyroscope'];accels=[s for s in source if s['kind']=='accelerometer'];end=next(int(s['timestampNs'])for s in gyros if int(s['timestampNs'])>target);anchor=next((s for s in reversed(accels)if int(s['timestampNs'])<=end),None);kept=[s for s in source if (s['kind']=='gyroscope'and int(s['timestampNs'])>end)or(s['kind']=='accelerometer'and(s is anchor or int(s['timestampNs'])>end))];tokens={b['token']for b in packet['rawImuBatches']};pendingBatches=[(i,r['payload'])for i,r in enumerate(rows)if i<retireIndex and r['kind']=='imu-published'and r['payload']['token']not in tokens];pendingBatches=pendingBatches[startupBatches:];count=len(kept);steps=[]
  for i,b in pendingBatches:
   before=count;count+=len(b['samples']);steps.append({'recordsBefore':before,'incomingRecords':len(b['samples']),'projectedRecords':count,'deliveredBeforeWorkerCompletion':i<completionIndices[0],'exceeds128':count>128})
  occupancy={'meaning':'source reconstruction of mirror raw retention from exact published rows and first-packet/first-later commit rules; not a logged live counter','keptRawAfterFirstCommit':len(kept),'postPacketDeliveredRecordsThroughFirstRetirement':sum(len(b['samples'])for _,b in pendingBatches),'projectedRawAtFirstRetirement':count,'firstWouldExceed128':next((x for x in steps if x['exceeds128']),None),'steps':steps}
 p=case['producer'];assert p['rawRecordsGenerated']==p['rawRecordsPublished']+p['droppedSamples']+p['retiredUnpublishedSamples'];assert p['scheduledCameraOpportunities']==p['observedCameraOpportunities']+p['missedCameraSchedulerSlots']+p['remainingScheduledAfterLastObservedSlot'];assert p['observedCameraOpportunities']==p['framesPublished']+p['cameraDroppedForPendingAck']+p['cameraCadenceSkipped']
 output.append({'id':case['id'],'firstFrameOnlyNoSteadyStateMeasurement':True,'completedFramesAdmittedByRN':case['completedWorkerFrames'],'actualWorkerCompletions':len(completions),'actualWorkerCompletionsAfterRetireDelivery':sum(i>retireIndex for i in completionIndices),'admittedCompletionEventsAfterRetire':sum(i>retireIndex for i in stateCompletedIndices),'recordedOuterFrameMs':case['processingMs'],'processPhases':phases,'sourceFrameAckCadence':cadence,'packets':packetStats,'startupUnadmittedRecords':startup,'startupBatches':startupBatches,'retainedPublishedBatches':len(retained),'rawCounterBaseline':baseline,'postCutCounterChangeBatchIndices':changed,'retainedPerKindMaximumGapNs':str(max([x['gapNs']for x in gaps],default=0)),'retainedPerKindOver20msCount':sum(x['gapNs']>20000000 for x in gaps),'generatedPerKindMaximumGapNs':str(max(generatedGaps,default=0)),'sourceErrors':case['sourceErrors'],'rawSampleConservation':True,'cameraDenominatorConservation':True,'strictCleanup':case['strictCleanup'],'sourceReconstructedMirrorOccupancy':occupancy,'unknownIntervals':['exact IMU ACK times not logged','RN/controller preparation/copy/serialization/bridge transit not separately timed','Worker pre-frontend span mixes bounded-data/IMU ingest/grid/individual ABI sends/gray8 decode','Worker post-pump span mixes observer/quality checks and output copy','no independent source-clock to performance-realm mapping','only first actual frame, later steady performance unmeasured']})
report={'schema':'sealed-startup-admission-throughput-chronology/v1','sourceReceiptSha256':sha(base/'receipt.json'),'status':receipt['status'],'wholeElapsedS':receipt['elapsed_s'],'cases':output,'runtimeRerun':False,'GTRead':False,'sourceKind':'authored-shared-JS-monotonic-contract-fixture','nativeQualified':False,'metricPose':None,'crossRealmTimestampSubtraction':False};target=base/'postseal-throughput.json';target.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'path':str(target),'sha256':sha(target),'cases':[{'id':c['id'],'workerCompletions':c['actualWorkerCompletions'],'admitted':c['completedFramesAdmittedByRN'],'afterRetire':c['actualWorkerCompletionsAfterRetireDelivery'],'retainedMaxGapNs':c['retainedPerKindMaximumGapNs'],'retainedOver20ms':c['retainedPerKindOver20msCount'],'postCutCounterChanges':c['postCutCounterChangeBatchIndices']}for c in output]}))
