"""MIT. Causal two-policy evaluation and aggregate-only old/runtime parity."""
import hashlib
import json
import math
from pathlib import Path
import sys
HERE=Path(__file__).resolve().parent
_prior_path=list(sys.path)
try:
    sys.path.insert(0,str(HERE.parent))
    from qualifier import Qualifier,SupportedQualifier,verified_context
finally:
    sys.path[:]=_prior_path

def rows(path):
    with Path(path).open('rb') as stream:
        for raw in stream:
            if not raw.endswith(b'\n') or len(raw)>2*1024*1024:raise ValueError('bounded complete emitted row')
            yield json.loads(raw)

def bump(counts,key):counts[key]=counts.get(key,0)+1

def evaluate(config,case_receipt,build_receipt,build_sha):
    owner=case_receipt['owner']
    context=verified_context(build_receipt,build_sha,'support-native' if config['runtime']=='native' else 'reactor.wasm',
        config['artifactSha256'],config['calibration'],config['config'],config['processing'],owner)
    policies=[Qualifier(context,opt_in=True),SupportedQualifier(context,opt_in=True)]
    counts=[{'version':p.result('unknown','pending')['policy_version'],'states':{},'reasons':{},'combined_existing_provider_candidates':0,'first_combined_index':None} for p in policies]
    descriptor=Path(config['output']+'.quality.jsonl').open('xb')
    count=0
    try:
        for index,row in enumerate(rows(config['output'])):
            packet=row['output'].get('current_observation_reprojection')
            raw=None if packet is None else json.dumps(packet,separators=(',',':')).encode()
            verdicts=[]
            for policy,aggregate in zip(policies,counts):
                result=policy.evaluate(raw,row['output'],row['current']);bump(aggregate['states'],result['status']);bump(aggregate['reasons'],result['reason'])
                combined=bool(row['provider'].get('candidate')) and result['model_compatibility_eligible']
                aggregate['combined_existing_provider_candidates']+=combined
                if combined and aggregate['first_combined_index'] is None:aggregate['first_combined_index']=index
                verdicts.append({'verdict':result,'unchanged_provider_candidate':bool(row['provider'].get('candidate')),'combined_candidate':combined})
            descriptor.write((json.dumps({'query_index':index,'target_ns':row['current']['target_ns'],'policies':verdicts})+'\n').encode());count+=1
    finally:
        descriptor.close()
        for policy in policies:policy.close()
    if count!=601:raise ValueError('all601 policy denominators required')
    return {'queries':count,'policies':counts,'native_qualified_positions':0,'physical_accuracy':None,'statistical_inlier_verification':None}

def compare(left,right,*,old=False):
    from itertools import zip_longest
    result={'compared':0,'missing':0,'source_identity_mismatches':0,'finite_pose_pairs':0,'exact_pose_pairs':0,
        'maximum_position_component_difference_m':0.,'maximum_quaternion_component_difference':0.,'provider_state_mismatches':0}
    for a,b in zip_longest(rows(left),rows(right)):
        if a is None or b is None:result['missing']+=1;continue
        x=a['output'];y=b['output'];result['compared']+=1
        if any(x.get(k)!=y.get(k) for k in ('target_ns','capture_id','consumed_imu_ns','source_clock','clock_epoch','frame_epoch','revision')):result['source_identity_mismatches']+=1
        if a['provider']['state']!=b['provider']['state']:result['provider_state_mismatches']+=1
        values=[x['position'],y['position'],x['quaternion_wxyz'],y['quaternion_wxyz']]
        if [len(v) for v in values]!=[3,3,4,4] or not all(type(n) in (int,float) and math.isfinite(n) for v in values for n in v):continue
        result['finite_pose_pairs']+=1
        pd=max(abs(n-m) for n,m in zip(values[0],values[1]))
        qd=min(max(abs(n-sign*m) for n,m in zip(values[2],values[3])) for sign in (1,-1))
        result['exact_pose_pairs']+=pd==0 and qd==0
        result['maximum_position_component_difference_m']=max(result['maximum_position_component_difference_m'],pd)
        result['maximum_quaternion_component_difference']=max(result['maximum_quaternion_component_difference'],qd)
    result['physical_parity_or_accuracy_qualification']=False
    return result
