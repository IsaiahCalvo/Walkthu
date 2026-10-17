from pathlib import Path
import json,hashlib,collections,os,shutil,datetime
base=Path('/tmp/walkthu-native-realtime-budget-external/owned-camera-realtime-b6b27142-a112-452a-993a-9d3981a4296d');root=Path('/workspace/scratch/indoor-basalt-generic-native-worker');out=root/'docs/research/native-camera-owned-mailbox/actual-realtime-v1';out.mkdir(parents=True,exist_ok=False)
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
receipt=json.loads((base/'receipt.json').read_text());assert receipt['exit_code']==1 and receipt['status']=='failed' and receipt['source_before'] and receipt['source_after'] and receipt['source_unchanged'] and not receipt['remaining_owned'] and not receipt['remaining_groups']
try:os.killpg(receipt['pid'],0)
except ProcessLookupError:pass
else:raise AssertionError('old-owned-group-still-present')
result=json.loads((base/'actual/result.json').read_text());assert result['schema']=='authored-native-owned-camera-realtime-result/v1'and len(result['cases'])==3
inventory=[];cases=[]
for case in result['cases']:
 raw=base/'actual'/(case['id']+'-authored-raw.jsonl');assert sha(raw)==case['rawSha256'] and raw.stat().st_size==case['rawBytes'];rows=[json.loads(line)for line in raw.open()]
 indexed=list(enumerate(rows));batches=[(i,r['payload'])for i,r in indexed if r['kind']=='imu-published'];drops=[(i,r)for i,r in indexed if r['kind']=='imu-unpublished-drop'];returns=[i for i,r in indexed if r['kind']=='actual-worker-completion'];baseline=case['flowBeforeFinalClose']['imuLossAdmission']['rawCounterBaseline'];startup=case['flowBeforeFinalClose']['startupImuRecordsUnknown'];count=0;cut=0
 while count<startup:count+=len(batches[cut][1]['samples']);cut+=1
 assert count==startup;retained=batches[cut:];j=next(j for j,(_,b)in enumerate(retained)if any(b[k]!=baseline[k]for k in baseline));fail_i,failed=retained[j];prior_i,prior=retained[j-1];burst=[r for i,r in drops if prior_i<i<fail_i];assert burst
 # A successful flush uses the triggering sample receipt as lastDispatch. The
 # previous exact ACK remained pending at every recorded drop; it was cleared
 # after the last drop and before the next successful flush. No ACK time guessed.
 published=int(prior['samples'][-1]['receiptElapsedRealtimeNs']);next_publish=int(failed['samples'][-1]['receiptElapsedRealtimeNs']);first_drop=int(burst[0]['sourceReceiptNs']);last_drop=int(burst[-1]['sourceReceiptNs'])
 assert published<first_drop<=last_drop<next_publish
 start=int(retained[0][1]['samples'][0]['timestampNs']);end=int(failed['samples'][-1]['timestampNs']);generated=[r['sample']for _,r in indexed if r['kind']=='sensor-callback'and start<=int(r['sample']['timestampNs'])<=end]
 def gapstats(samples):
  last={};gaps=[]
  for s in samples:
   kind=s['kind'];stamp=int(s['timestampNs'])
   if kind in last:gaps.append((kind,stamp-last[kind],stamp))
   last[kind]=stamp
  return {'maximumMs':max([g[1]for g in gaps],default=0)/1e6,'over20msCount':sum(g[1]>20000000 for g in gaps),'nonpositiveCount':sum(g[1]<=0 for g in gaps)},gaps
 generated_stats,generated_gaps=gapstats(generated);retained_stats,_=gapstats([s for _,b in retained[:j+1]for s in b['samples']]);accepted_stats,_=gapstats([s for _,b in retained[:j]for s in b['samples']])
 p=case['producer'];assert p['scheduledCameraOpportunities']==p['observedCameraOpportunities']+p['missedCameraSchedulerSlots']+p['remainingScheduledAfterLastObservedSlot'];assert p['observedCameraOpportunities']==p['framesPublished']+p['cameraDroppedForPendingAck']+p['cameraCadenceSkipped'];assert p['rawRecordsGenerated']==p['rawRecordsPublished']+p['droppedSamples']+p['retiredUnpublishedSamples']
 # Raw input and returned output remain external; only phase intervals within
 # one reported realm/RPC/timeOrigin are summarized. No cross-realm subtraction.
 groups=collections.defaultdict(list)
 for _,r in indexed:
  if r['kind']=='actual-worker-progress':
   v=r['progress'];groups[(v['realm'],v['rpc'],v['timeOrigin'])].append(v)
 intervals=collections.defaultdict(list)
 for (realm,rpc,origin),values in groups.items():
  if not any('process'in v['stage']for v in values):continue
  for left,right in zip(values,values[1:]):
   assert right['monotonicMs']>=left['monotonicMs'];intervals[(realm,left['stage'],right['stage'])].append(right['monotonicMs']-left['monotonicMs'])
 phase_summary=[{'realm':k[0],'from':k[1],'to':k[2],'count':len(v),'minimumMs':min(v),'maximumMs':max(v),'meanMs':sum(v)/len(v)}for k,v in intervals.items()]
 c={k:case.get(k)for k in ['id','status','outcome','productionMs','processorCalls','completedWorkerFrames','processingMs','heldOnce','retiredBeforeHold','retired','withdrawn','candidates','sourceStopReason','sourceErrors','strictCleanup','ownedCleanupVerified','ownershipCopies','finalMailbox','disposal','retirement','finalCleanup']}
 c.update(producer={k:p[k]for k in ['scheduledCameraOpportunities','observedCameraOpportunities','missedCameraSchedulerSlots','remainingScheduledAfterLastObservedSlot','framesPublished','frameAcks','cameraDroppedForPendingAck','cameraCadenceSkipped','rawRecordsGenerated','rawRecordsPublished','imuBatchesPublished','imuAcks','droppedSamples','droppedBatchesForUnacknowledgedImu','retiredUnpublishedSamples','retiredPendingImu','maximumPublishedCameraGapNs','observedSensorTiming']},actualWorkerReturns=len(returns),rawCounterBaseline=baseline,firstPostRetentionCounterChange={'retainedBatchIndex':j,'sampleCount':len(failed['samples']),'counterValues':{k:failed[k]for k in baseline},'actualWorkerReturnsBeforeChangedBatch':sum(i<fail_i for i in returns),'unpublishedDropAttemptsSincePreviousBatch':len(burst),'rawSamplesDroppedInThatBurst':sum(r['records']for r in burst),'firstPendingDropAgeMs':(first_drop-published)/1e6,'lastPendingDropAgeMs':(last_drop-published)/1e6,'nextSuccessfulPublishAgeMs':(next_publish-published)/1e6,'ackTimeBound':'pending through last drop; exact ACK then occurred before next successful publication; no exact ACK timestamp logged'},acceptedPreFailurePublishedPerKindGaps=accepted_stats,publishedIncludingFailedBatchPerKindGaps=retained_stats,generatedPostCutPerKindGaps=generated_stats,generatedGapsOver20msBeforeFirstDrop=sum(g[1]>20000000 and g[2]<first_drop for g in generated_gaps),generatedGapsOver20msDuringPendingDropBurst=sum(g[1]>20000000 and first_drop<=g[2]<=next_publish for g in generated_gaps),phaseIntervals=phase_summary)
 cases.append(c);inventory.append({'path':str(raw),'bytes':raw.stat().st_size,'sha256':sha(raw),'rawRetainedOutsideGit':True})
for p in [base/'actual/result.json',base/'receipt.json',base/'stdout.log']:
 inventory.append({'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p),'rawRetainedOutsideGit':p.name=='result.json'})
report={'schema':'sealed-owned-camera-realtime-proof/v1','status':'failed','actualOuterToolSession':91530,'actualOuterToolExitCode':1,'innerSupervisorElapsedSeconds':receipt['elapsed_s'],'outerInclusiveWallSeconds':None,'outerInclusiveWallLimit':'not inferred from later polling; actual185s timeout returned1 without timing out','planSha256':receipt['plan_sha256'],'processingSha256':'97bf59e54ae39bac656aca6a5adda141fe761a3a839c68f097fb7a995146af67','assetManifestSha256':'16ecf68ad2e252858b524d644c236c317d2692271ca103962236679b33d6ce6a','sourcePins':1377,'sourceBeforeAfterHeld':True,'remainingOwned':[],'remainingGroups':[],'resource':receipt['resource'],'affinity':receipt['affinity'],'scheduledCameraOpportunities':150,'observedCameraOpportunities':sum(c['producer']['observedCameraOpportunities']for c in cases),'remainingScheduledCameraOpportunities':sum(c['producer']['remainingScheduledAfterLastObservedSlot']for c in cases),'actualWorkerReturns':sum(c['actualWorkerReturns']for c in cases),'rnAdmittedWorkerFrames':sum(c['completedWorkerFrames']for c in cases),'cases':cases,'primarySourceFinding':'post-retention loss counter delta at input preview; queued128 check occurs earlier and passed. Future raw source gaps also exceed20ms. No128/64 overflow error observed; worker late-result rejection follows retirement.','sourceProposal':'separately version retaining SAME32 native unpublished IMU buffer while ACK pending, with actual overflow still loss/fatal and clocks unchanged; old producer stays historical. No implementation/runtime qualification inferred.','limits':['authored shared JS monotonic contract only; no actual Android/API/hardware/carry/map accuracy','ordinary cases fail full5s/at-least10/no-retirement criterion','held450 case never reached its hold; no falsifier pass or hold causation','no exact IMU ACK receipt timestamps; source ACK-window bounds only','producer callback scheduler itself has genuine source gaps; preserving buffered samples cannot repair those','no matched-input speedup attribution or original child-affinity inference','no raw timestamps, image bytes, context tokens or poses copied to this report'],'inventory':inventory}
(out/'summary.json').write_text(json.dumps(report,indent=2)+'\n');shutil.copyfile(base/'receipt.json',out/'receipt.json');shutil.copyfile(base/'stdout.log',out/'stdout.log')
(out/'terminal.json').write_text(json.dumps({'actualToolSession':91530,'actualToolExitCode':1,'observedTerminalUtc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'remainingOwned':[],'remainingGroups':[],'sourceBeforeAfterHeld':True,'rawCoordinatesAndSourceTimes':'external only','summarySha256':sha(out/'summary.json')},indent=2)+'\n')
print(json.dumps({'path':str(out),'summarySha256':sha(out/'summary.json'),'cases':[{'id':c['id'],'counterChange':c['firstPostRetentionCounterChange'],'generatedGaps':c['generatedPostCutPerKindGaps'],'acceptedPreFailureGaps':c['acceptedPreFailurePublishedPerKindGaps']}for c in cases]}))
