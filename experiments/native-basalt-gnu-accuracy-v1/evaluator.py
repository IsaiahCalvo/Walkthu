"""Original MIT. Post-only diagnostic accuracy, no estimator or eligibility authority."""
from pathlib import Path
import importlib.util,math,bisect
ROOT=Path(__file__).resolve().parents[2]
def load(name,path):
 spec=importlib.util.spec_from_file_location(name,path);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
rigid=load('unchanged_rigid_scoring',ROOT/'experiments/public-device-translation-score/assess.py')
solver=load('unchanged_solver_classifier',ROOT/'experiments/basalt-optimizer-admission/classify.py')

def angle(q):
 return 2*math.acos(min(1.,max(0.,abs(rigid.quaternion(list(q))[0]))))

def relative(a,b):
 return {'position':rigid.rotate(rigid.conjugate(a['quaternion']),tuple(y-x for x,y in zip(a['position'],b['position']))),
         'quaternion':rigid.multiply(rigid.conjugate(a['quaternion']),b['quaternion'])}

def aggregate(samples,truth,lag_frames):
 """Samples are already admitted in exact source order. First anchor is SOURCE-only.
 The first initialized finite source pose MUST have GT at that time; no later seed.
 GT is queried here only after all estimator output files have sealed independently.
 """
 if not samples or len(samples)>601 or lag_frames not in(10,20):raise ValueError('fixed601-rate-policy')
 for i,s in enumerate(samples):
  if s['index']!=i or i and s['t_ns']<=samples[i-1]['t_ns']:raise ValueError('all-ordered-source-queries')
 if any(b['t_ns']<=a['t_ns']for a,b in zip(truth,truth[1:])):raise ValueError('ordered-reference')
 times=[v['t_ns']for v in truth];anchor_index=next((s['index']for s in samples if s['admittedPose'] and s['initialized']is True),None)
 first=rigid.reference_at(truth,times,samples[anchor_index]['t_ns'])if anchor_index is not None else None
 q_align=translation=None
 if first is not None:
  initial=samples[anchor_index];q_align=rigid.multiply(first[0]['quaternion'],rigid.conjugate(initial['quaternion']));translation=tuple(a-b for a,b in zip(first[0]['position'],rigid.rotate(q_align,initial['position'])))
 references=[rigid.reference_at(truth,times,s['t_ns'])for s in samples]
 traces=[];groups={};bounds=[];future_alignment_uses=0;classifications={};raw_flags={};accepted_attempts=[]
 def labels(s):
  result=['all601','provider:'+s['providerState'],'solver:'+s['solverClass'],'initialized:'+str(s['initialized']).lower(),'poseAdmission:'+s.get('poseReason','authored')]
  if s['admittedPose']and s['initialized']is True:result.append('initialized-finite-current')
  return result
 def group(name):
  return groups.setdefault(name,{'queries':0,'poseAdmitted':0,'referenceAvailable':0,'alignedQueries':0,'anchorForced':0,'ate':[],'orientation':[],'adjacentTranslation':[],'adjacentRotation':[],'fixedLagTranslation':[],'fixedLagRotation':[],'fixedLagSpanNs':[]})
 for i,s in enumerate(samples):
  classification='|'.join([str(s['initialized']).lower(),s['solverClass'],s['providerState']]);classifications[classification]=classifications.get(classification,0)+1
  flags=str(s.get('rawConverged')).lower()+'|'+str(s.get('rawTerminated')).lower();raw_flags[flags]=raw_flags.get(flags,0)+1
  if type(s.get('acceptedAttempts'))is int:accepted_attempts.append(s['acceptedAttempts'])
  ref=references[i];admitted=s['admittedPose']and s['initialized']is True;record={'index':i,'labels':labels(s),'poseAdmitted':admitted,'referenceAvailable':ref is not None,'anchorForced':i==anchor_index,'ate':None,'orientation':None,'adjacentRpeTranslation':None,'adjacentRpeRotation':None,'lagRpeTranslation':None,'lagRpeRotation':None}
  if ref is not None:bounds.append(sum(ref[1]))
  if admitted and ref is not None and q_align is not None:
   pos=tuple(a+b for a,b in zip(rigid.rotate(q_align,s['position']),translation));q=rigid.multiply(q_align,s['quaternion']);record['ate']=rigid.norm(tuple(a-b for a,b in zip(pos,ref[0]['position'])));record['orientation']=angle(rigid.multiply(rigid.conjugate(ref[0]['quaternion']),q))
  for n,prefix in[(1,'adjacent'),(lag_frames,'lag')]:
   j=i-n
   # Never bridge unknown/uninitialized source records, source gaps or missing GT.
   if q_align is None or j<0 or not all(v['admittedPose']and v['initialized']is True for v in samples[j:i+1])or not all(references[k]is not None for k in range(j,i+1))or any(samples[k]['t_ns']-samples[k-1]['t_ns']>250000000 for k in range(j+1,i+1)):continue
   er=relative(samples[j],s);gr=relative(references[j][0],ref[0]);record[prefix+'RpeTranslation']=rigid.norm(tuple(a-b for a,b in zip(er['position'],gr['position'])));record[prefix+'RpeRotation']=angle(rigid.multiply(rigid.conjugate(gr['quaternion']),er['quaternion']))
  for name in labels(s):
   g=group(name);g['queries']+=1;g['poseAdmitted']+=int(admitted);g['referenceAvailable']+=int(ref is not None)
   if record['ate']is not None:
    g['alignedQueries']+=1;g['anchorForced']+=int(i==anchor_index)
    if i!=anchor_index:g['ate'].append(record['ate']);g['orientation'].append(record['orientation'])
   for field,translation_name,rotation_name in [('adjacent','adjacentTranslation','adjacentRotation'),('lag','fixedLagTranslation','fixedLagRotation')]:
    # Group RPE requires both endpoints in that SAME group, not a relabeled boundary.
    n=1 if field=='adjacent'else lag_frames
    if record[field+'RpeTranslation']is not None and name in labels(samples[i-n]):
     g[translation_name].append(record[field+'RpeTranslation']);g[rotation_name].append(record[field+'RpeRotation'])
     if field=='lag':g['fixedLagSpanNs'].append(samples[i]['t_ns']-samples[i-n]['t_ns'])
  traces.append(record)
 def finish(g):
  out={k:v for k,v in g.items()if not isinstance(v,list)}
  for name in ['ate','orientation','adjacentTranslation','adjacentRotation','fixedLagTranslation','fixedLagRotation']:out[name]=rigid.statistics(g[name])
  spans=g['fixedLagSpanNs'];out['fixedLagSpanNs']={'count':len(spans),'min':min(spans)if spans else None,'max':max(spans)if spans else None};return out
 return {'summary':{'queries':len(samples),'firstFiniteInitializedSourceIndex':anchor_index,'firstSourceAnchorReferenceAvailable':first is not None,'alignmentStatus':'fixed-first-initialized-source-SE3'if first is not None else'UNKNOWN-no-first-source-anchor-reference','groups':{k:finish(v)for k,v in groups.items()},'initializationSolverProviderCounts':classifications,'rawConvergedTerminatedCounts':raw_flags,'acceptedAttemptCounts':rigid.statistics(accepted_attempts),'referenceBracketNs':{'count':len(bounds),'max':max(bounds)if bounds else None},'fixedLagFrames':lag_frames,'translationUnit':'m','rotationUnit':'rad','fixedScale':1,'futureAlignmentUses':future_alignment_uses,'sourceToHostMapping':None,'nativePhysicalAccuracy':None,'appGateChanged':False,'newCandidateAuthority':False,'additionalCameraOrMarkerTransformApplied':False},'trace':traces}
