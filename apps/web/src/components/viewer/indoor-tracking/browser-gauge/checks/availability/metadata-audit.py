import resource,json,collections,statistics
from pathlib import Path
resource.setrlimit(resource.RLIMIT_AS,(56*1024**2,56*1024**2))
results=[]
root=Path('/tmp/walkthu-browser-gauge-external/attempt-484893d6-42a8-41b1-8c9c-ca22e42bf76a/worker/browser')
for name in ['existing-real-viewer-camera-worker.json','authored-lifecycle-real-viewer-camera-worker.json']:
 path=root/name;data=json.loads(path.read_text());rows=data['rows'];frames=[x for x in rows if x.get('direction')=='request' and x.get('op')=='frame'];replies=[x for x in rows if x.get('direction')=='response'];byid={x['id']:x for x in frames};stats={};workers={};gaps=[];ages=[];last={};consecutiveGapCandidates=0;lastFrame={};seedInputs={};firstLossDetails={};postAges={};roundTrips=[]
 for r in frames:
  f=r['frame'];w=r['worker'];s=f.get('stats',{});key=(w,f['epoch']);postAges.setdefault(r['featureState'],[]).append(r['at']-f['receiptClock']['value'])
  for k,v in s.items():
   if isinstance(v,(int,float)):stats[k]=max(stats.get(k,0),v)
  before=last.get(key)
  if before is not None:gaps.append(f['receiptClock']['value']-before)
  last[key]=f['receiptClock']['value']
  previous=lastFrame.get(key)
  context=lambda item: [item.get(k) for k in ['frameId','epoch','imageTransformId','width','height']]+[[item.get(k,{}).get(v) for v in ['id','epoch','unit']] if item.get(k) else None for k in ['receiptClock','presentationClock','mediaClock','captureClock']]
  if previous and f['callbackSequence']==previous['callbackSequence']+1 and context(f)==context(previous) and f['receiptClock']['value']-previous['receiptClock']['value']>250:
   consecutiveGapCandidates+=1
  lastFrame[key]=f
 for r in replies:
  t=r.get('tracking') or {};w=r['worker'];entry=workers.setdefault(w,{'frames':0,'phases':collections.Counter(),'maxPnPCalls':0,'maxAcceptedRequests':0,'firstSeedFeatureCount':None,'firstLossFeatureCount':None,'firstLossFeatureState':None})
  if r['id'] in byid:
   req=byid[r['id']];roundTrips.append(r['at']-req['at']);entry['frames']+=1;entry['phases'][t.get('phase')]+=1;ages.append(r['at']-req['frame']['receiptClock']['value'])
   if t.get('phase')=='provisional-seed' and entry['firstSeedFeatureCount'] is None:
    entry['firstSeedFeatureCount']=req['featureCount'];seedInputs[w]={'request':req,'response':r}
   if t.get('phase') in ['failed','lost'] and entry['firstLossFeatureCount'] is None:
    entry['firstLossFeatureCount']=req['featureCount'];entry['firstLossFeatureState']=req['featureState']
    seed=seedInputs.get(w)
    if seed:
     a,b=seed['request']['frame'],req['frame']
     firstLossDetails[w]={'sourceCallbacksSkippedAfterSeed':b['callbackSequence']-a['callbackSequence']-1,'seedToLossReceiptMs':b['receiptClock']['value']-a['receiptClock']['value'],'seedResponseAgeMs':seed['response']['at']-a['receiptClock']['value'],'seedReceiptToPostMs':seed['request']['at']-a['receiptClock']['value'],'seedPostToResponseMs':seed['response']['at']-seed['request']['at'],'lossFeatureState':req['featureState'],'lossObservationCount':req['featureCount'],'lossResponseAgeMs':r['at']-b['receiptClock']['value']}
  entry['maxPnPCalls']=max(entry['maxPnPCalls'],t.get('actualPnPCalls') or 0);entry['maxAcceptedRequests']=max(entry['maxAcceptedRequests'],t.get('acceptedRequests') or 0)
 def quant(v):
  a=sorted(v);return {'n':len(a),'min':a[0] if a else None,'median':statistics.median(a) if a else None,'p95':a[min(len(a)-1,int(len(a)*.95))] if a else None,'max':a[-1] if a else None}
 result={'file':name,'bytes':path.stat().st_size,'rows':len(rows),'frames':len(frames),'directions':collections.Counter(r['direction'] for r in rows),'states':collections.Counter(r['featureState'] for r in frames),'below24':sum(r['featureCount']<24 for r in frames),'empty':sum(r['featureCount']==0 for r in frames),'reasons':collections.Counter(r.get('reason') for r in replies),'maxStats':stats,'workers':workers,'receiptGapMs':quant(gaps),'receiptGapGt250':sum(x>250 for x in gaps),'responseReceiptAgeMs':quant(ages),'responseAgeGt1000':sum(x>1000 for x in ages),'drawMs':quant(data.get('drawMs',[])), 'consecutiveSameContextGapGt250':consecutiveGapCandidates,'firstLossDetails':firstLossDetails,'observedCountMin':min((r['featureCount'] for r in frames if r['featureState']=='observed'),default=None),'receiptToPostMsByFeatureState':{k:quant(v) for k,v in postAges.items()},'workerPostToResponseMs':quant(roundTrips)}
 results.append(result)
 print(json.dumps(result,sort_keys=True))
 del data,rows,frames,replies,byid

output=Path(__file__).with_name('metadata-observation.json')
output.write_text(json.dumps({'schema':'walkthu-browser-availability-bounded-metadata-audit/v1','sourceWebTree':'d03dd32517af6347404e4110d12aeadf1ef39c2b','browserPlanSha256':'6cce0c91d06a9ef1cc16333da229f51a18bbf5946d7a0ec4e371a91af1562f1e','sealedInputSha256ProvidedByBrowserOwner':['d50ff03bff49ac91cbdf3884a8ab5384f5e50c050851f6d0d2a7306ef4486c4b','60109bc7eaa2e0c71a3914a25575481a12974bb0f9dafb5dfdf19f5dd14c8ba1'],'actualAuditRehashedInputs':False,'memoryAddressSpaceCapBytes':56*1024**2,'outputsContain':'Aggregate counts/durations only; no original clocks, pixels, feature IDs, coordinates, poses or tickets','evidenceLimits':['Source-status callbacks, raw frontend inputReason/quality and feature IDs were not logged, so precise retirement/track support cannot be reconstructed.','Receipt gaps between worker requests can include skipped raw callbacks; consecutive same-context callback gaps are separately counted.','Consecutive-gap veto classification is a source-derived condition, not a directly recorded frontend reason.','Frozen inputs are identified by the browser owner sealed hashes; this source-only audit did not rerun image/geometry or rehash input bodies.'],'cases':results},indent=2)+'\n')
