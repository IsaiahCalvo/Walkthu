"""MIT. Complete601 adapter; imported geometry/direction equations stay frozen."""
import collections
import importlib.util
import json
from pathlib import Path
BASE=Path(__file__).resolve().parent

def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
parent=module('unchanged_rolling_adapter',BASE.parent/'score.py')
direction=module('unchanged_causal_chord',BASE.parent/'direction/assess_direction.py')
math=parent.math
QUERIES=601
METHODS=('basalt','jsfeat')

def load_rows(path):
    p=Path(path)
    if p.is_symlink()or not p.is_file()or p.stat().st_size>32*1024*1024:raise ValueError('bounded regular601 rows')
    rows=[]
    with p.open()as stream:
        for line in stream:
            if len(line.encode())>1024*1024 or len(rows)>=QUERIES:raise ValueError('bounded601 rows')
            rows.append(json.loads(line,parse_constant=lambda _:(_ for _ in()).throw(ValueError('finite JSON'))))
    if len(rows)!=QUERIES:raise ValueError('all601 required, no truncated score')
    return rows

def parse_rows(rows):
    if len(rows)!=QUERIES:raise ValueError('all601 required')
    estimates=[];timeline=[];states=collections.Counter();owner=None;phase='waiting'
    for index,row in enumerate(rows):
        raw=row['input'];source=raw['source_ns'];target=math.ns(source)
        if type(raw['source_camera_index'])is not int or raw['source_camera_index']!=index or timeline and target<=timeline[-1]:raise ValueError('ordered exact601 source')
        timeline.append(target);provider=row['provider'];state=provider['state'];c=provider['candidate']
        if provider['nativeQualified']is not False or provider['physicalAccuracy']is not None or state not in('waiting','conditional','lost')or(c is not None)!=(state=='conditional'):raise ValueError('conditional-only provider integrity')
        if phase=='lost'and state!='lost'or phase=='conditional'and state=='waiting':raise ValueError('sticky eligibility loss')
        if state!='waiting':phase=state
        states[state]+=1
        if c is not None:
            owner,position,quaternion=parent.candidate(c,row['output'],source,owner)
            estimates.append({'t_ns':target,'index':index,'position':position,'quaternion':quaternion})
    return estimates,timeline,dict(states)

def ranges(indices):
    result=[]
    for i in sorted(indices):
        if result and i==result[-1][1]+1:result[-1][1]=i
        else:result.append([i,i])
    return result

def translation(parsed,truth):
    estimates,timeline,states=parsed;result=math.assess(estimates,truth)
    result['all601_reference_extent']=parent.extent.full_reference_extent(timeline,truth)
    result['all601_denominator']={'queries':QUERIES,'conditional_candidates':len(estimates),'waiting_unknown':states.get('waiting',0),'lost_unknown':states.get('lost',0),'candidate_fraction':len(estimates)/QUERIES,'scored_fraction':result['scored_queries']/QUERIES}
    result['candidate_index_ranges']=ranges(v['index']for v in estimates)
    result['post_loss_positions_filled']=False
    return result

def fixed_anchor_errors(estimates,truth):
    """Per-query error with the SAME sole full-method anchor, never common re-fit."""
    if not estimates:return {}
    times=[r['t_ns']for r in truth];first=math.reference_at(truth,times,estimates[0]['t_ns'])
    if first is None:return {}
    q=math.multiply(first[0]['quaternion'],math.conjugate(estimates[0]['quaternion']));origin=math.rotate(q,estimates[0]['position']);offset=tuple(a-b for a,b in zip(first[0]['position'],origin));result={}
    for row in estimates:
        actual=math.reference_at(truth,times,row['t_ns'])
        if actual is not None:
            aligned=tuple(a+b for a,b in zip(math.rotate(q,row['position']),offset))
            result[row['index']]=math.norm(tuple(a-b for a,b in zip(aligned,actual[0]['position'])))
    return result

def common_translation(parsed,truth):
    eligible=set.intersection(*(set(v['index']for v in p[0])for p in parsed.values()))
    errors={k:fixed_anchor_errors(p[0],truth)for k,p in parsed.items()};matched=eligible.intersection(*(set(v)for v in errors.values()))
    anchors={k:p[0][0]['index']if p[0]else None for k,p in parsed.items()}
    return {'selection':'all exact source indices conditional in BOTH methods; no error-based selection','full_query_denominator':QUERIES,'common_candidates':len(eligible),'candidate_index_ranges':ranges(eligible),'common_reference_scored':len(matched),'reference_unavailable':len(eligible)-len(matched),'errors_m':{k:math.statistics([errors[k][i]for i in sorted(matched)])for k in parsed},'errors_m_excluding_any_forced_anchor':{k:math.statistics([errors[k][i]for i in sorted(matched)if i not in anchors.values()])for k in parsed},'unaltered_full_method_anchor_indices':anchors,'reanchored_on_common_interval':False,'fixed_scale':1}

def directions(rows,parsed,truth):
    records={k:direction.assess_rows(rows[k],'raw',parsed[k],truth,parent)for k in METHODS}
    full={k:direction.aggregate(v,parent,0,600)for k,v in records.items()}
    eligible=set.intersection(*(set(v['index']for v in p[0])for p in parsed.values()))
    # Intersection may be empty/noncontiguous: summarize exact records, never bridge gaps.
    def summary(values):
        angles=[r['angle_error_deg']for r in values if'angle_error_deg'in r]
        return {'queries':len(values),'conditional_directions':sum(r['direction']for r in values),'causal_unknown':sum(not r['direction']for r in values),'angles_scored':len(angles),'angle_unavailable':len(values)-len(angles),'causal_reasons':dict(collections.Counter(r['causal_reason']for r in values)),'assessment_reasons':dict(collections.Counter(r['score_reason']for r in values)),'direction_error_deg':math.statistics(angles)}
    common={k:summary([r for r in records[k]if r['index']in eligible])for k in METHODS}
    causal=set.intersection(*(set(r['index']for r in v if r['direction'])for v in records.values()))
    scored=set.intersection(*(set(r['index']for r in v if'angle_error_deg'in r)for v in records.values()))
    # Historical helper itself uses no reference. Reference is only offline angle admission.
    return {'all601':full,'common_candidate_indices':{'count':len(eligible),'ranges':ranges(eligible),'methods':common},'common_causal_direction_indices':{'count':len(causal),'ranges':ranges(causal)},'common_scored_direction_indices':{'count':len(scored),'ranges':ranges(scored),'methods':{k:summary([r for r in records[k]if r['index']in scored])for k in METHODS}},'lookback_ms':500,'minimum_estimated_and_reference_chord_mm':50,'causal_gate_uses_GT':False,'phone_yaw_used':False,'walking_heading':None}
