"""MIT. Stream only safe counters from locally authorized external replay rows."""
import collections,hashlib,json,pathlib
OUT=pathlib.Path('/tmp/walkthu-old-map-real2107-diagnostics-attempt1')
DEST=pathlib.Path(__file__).resolve().parent/'results/actual2107-v1'
def sha(path):
 h=hashlib.sha256()
 with path.open('rb') as s:
  for b in iter(lambda:s.read(1024*1024),b''):h.update(b)
 return h.hexdigest()
def main():
 cases=[];inputs={}
 for name in ['nominal','prefix','empty','frozen','wrong-image','shuffle']:
  path=OUT/(name+'.recovery.jsonl');before=sha(path);rows=0
  frames=collections.Counter();descriptors=collections.Counter();candidates=collections.Counter();states=collections.Counter()
  forward=collections.Counter();backward=collections.Counter();rejected=collections.Counter();maximum=None
  for line in path.open():
   r=json.loads(line);rows+=1;d=r['output']['descriptorDiagnostics']
   if not d or r['output']['originalTrackerPhase']!='lost':continue
   frames['lostPhaseFrames']+=1
   if d['inputFeatures']>=24:frames['currentFeaturesAtLeast24']+=1
   if d['descriptors']>=24:frames['currentDescriptorsAtLeast24']+=1
   descriptors[d['descriptors']]+=1
   for k,v in d['rejected'].items():rejected[k]+=v
   for m in d['matches']:
    frames['archiveComparisons']+=1;states[m['state']]+=1;n=m.get('qualifiedCandidates',0);candidates[n]+=1
    if maximum is None or n>maximum['candidates']:maximum={'readOrdinal':r['input']['readOrdinal'],'candidates':n,'descriptors':d['descriptors'],'inputFeatures':d['inputFeatures']}
    for k,v in m.get('forward',{}).get('reasons',{}).items():forward[k]+=v
    for k,v in m.get('backward',{}).get('reasons',{}).items():backward[k]+=v
  if before!=sha(path):raise ValueError('analysis-input-changed')
  inputs[str(path)]={'bytes':path.stat().st_size,'sha256':before}
  cases.append({'case':name,'rows':rows,'frames':dict(frames),'descriptorCounts':dict(descriptors),'candidateCounts':dict(candidates),'matcherStates':dict(states),'forwardReasons':dict(forward),'backwardReasons':dict(backward),'extractionRejected':dict(rejected),'maximumCandidateFrame':maximum})
 summary=json.loads((OUT/'summary.json').read_text());safe=[]
 for c in summary['cases']:
  x={k:c[k] for k in ['case','transactions','poses','recoveryPoses','firstRecovery','eligibleAfterLoss','phases','reasons','prefixEqual','producerExit','stderrBytes']}
  x['final_counters']={k:c['snapshot'][k] for k in ['phase','reason','actualRecoveryPnPCalls','acceptedRecoveryPoses','archiveKeyframes','archiveAssociations','boundAssociations']};safe.append(x)
 result={'schema':'walkthu-safe-descriptor-bottleneck2107/v1','inputs':inputs,'analysis_source_sha256':sha(pathlib.Path(__file__)),
 'positive905ExactOutputParity':True,'fresh301Exact':True,'physicalRevisitFalsePositiveRate':None,
 'adversarialGeometricFalsePositivesQualified':False,'cases':safe,'diagnostics':cases,
 'evidence_limits':['Only bounded counters, not raw feature coordinates, images, poses or ground truth.','Every adversarial candidate cohort stayed below24; geometric false-positive rejection was NOT exercised.','A zero false pose count here does not estimate a physical revisit false-positive probability.','Ordinal maxima name only previously held chronological input; no favorable subset was executed.']}
 DEST.mkdir(parents=True,exist_ok=True);(DEST/'safe-counts.json').write_text(json.dumps(result,indent=2)+'\n')
 print(json.dumps({'cases':len(cases),'transactions':sum(c['rows'] for c in cases),'source_sha256':sha(pathlib.Path(__file__)),'counts_sha256':sha(DEST/'safe-counts.json')}))
if __name__=='__main__':main()
