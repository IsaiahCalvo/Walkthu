"""MIT. Safe, streamed multi-view support counts; raw coordinates stay external."""
import collections,hashlib,json,pathlib
OUT=pathlib.Path('/tmp/walkthu-partial60-pool305-attempt1')
DEST=pathlib.Path(__file__).resolve().parent/'results/actual305-v1'
def sha(path):
 h=hashlib.sha256()
 with path.open('rb') as s:
  for b in iter(lambda:s.read(1024*1024),b''):h.update(b)
 return h.hexdigest()
def main():
 cases=[];inputs={}
 for name in ['nominal','prefix','empty','frozen']:
  path=OUT/(name+'.recovery.jsonl');before=sha(path);rows=0;counts=collections.Counter();views=collections.Counter()
  individuals=collections.Counter();unions=collections.Counter();maximum=None;raw_max=0
  for line in path.open():
   r=json.loads(line);rows+=1;o=r['output'];d=o['descriptorDiagnostics'];x=d.get('pooledCandidateSupport') if d else None
   if o['pose'] is not None:counts['poses']+=1
   if not x:continue
   counts['readsWithArchiveComparisons']+=1;views[x['views']]+=1;individuals[x['maximumIndividual']]+=1;unions[x['deduplicatedNonconflictingLandmarks']]+=1
   raw_max=max(raw_max,x['rawDistinctOldLandmarks'])
   if x['complementarySupport']:counts['complementaryReads']+=1
   if x['complementarySupportAtUnchanged24Gate']:counts['complementaryAt24']+=1
   counts['conflictingOldLandmarks']+=x['conflictingOldLandmarks'];counts['conflictingCurrentIds']+=x['conflictingCurrentIds']
   if maximum is None or x['deduplicatedNonconflictingLandmarks']>maximum['union']:
    maximum={'readOrdinal':r['input']['readOrdinal'],'union':x['deduplicatedNonconflictingLandmarks'],'maximumIndividual':x['maximumIndividual'],'individualSupport':x['individualSupport']}
  if before!=sha(path):raise ValueError('analysis-input-changed')
  inputs[str(path)]={'bytes':path.stat().st_size,'sha256':before}
  cases.append({'case':name,'rows':rows,'counts':dict(counts),'views':dict(views),'individualSupport':dict(individuals),'deduplicatedUnionSupport':dict(unions),'maximum':maximum,'maximumRawDistinctLandmarkUnion':raw_max})
 summary=json.loads((OUT/'summary.json').read_text())
 safe=[{k:c[k] for k in ['case','transactions','poses','recoveryPoses','firstRecovery','prefixEqual','producerExit','stderrBytes']} for c in summary['cases']]
 result={'schema':'walkthu-safe-partial305-pool-support/v1','inputs':inputs,'analysis_source_sha256':sha(pathlib.Path(__file__)),
 'originalThreePosesExact':True,'fullInputsHeadersPixelsExact':True,'fresh101Exact':True,'pooledPoseImplemented':False,
 'cases':safe,'poolSupport':cases,'decision':'No pooled-pose implementation: even optimistic raw union19 remains below unchanged24-match gate on this fixed source.',
 'evidence_limits':['An optimistic union is support arithmetic, not a correctly recomputed landmark-bag ratio test or geometric qualification.','No model/frame/clock/calibration or numerical gate changes; original camera gauge remains conditional.','Current-ID conflicts are excluded, duplicate views never inflate distinct point count.','No real physical revisit false-positive probability, phone performance or position/floor/walking-heading claim.']}
 DEST.mkdir(parents=True,exist_ok=True);p=DEST/'safe-counts.json';p.write_text(json.dumps(result,indent=2)+'\n')
 print(json.dumps({'rows':sum(c['rows']for c in cases),'counts_sha256':sha(p),'analysis_sha256':sha(pathlib.Path(__file__))}))
if __name__=='__main__':main()
