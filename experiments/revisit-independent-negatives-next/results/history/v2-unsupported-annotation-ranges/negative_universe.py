# SPDX-License-Identifier: MIT
"""Feature-blind all-training negative admission; not a magnetic classifier."""
from dataclasses import dataclass
import math

@dataclass(frozen=True)
class FullWindowEnvelope:
    episode:str
    source_sha256:str
    start_ns:int
    end_ns:int
    coordinate_frame:str
    minimum:tuple
    maximum:tuple
    label_evidence_sha256:str
    basis:str
    uncertainty_bound_m:object
    clock_mapping_error_ns:object
    independent_trial_group:object
    feature_independent:object

def usable(label,window):
    if not isinstance(label,FullWindowEnvelope):return False
    if(label.episode!=window.episode or label.source_sha256!=window.source_sha256 or label.start_ns>window.start_ns or label.end_ns<window.end_ns or
       label.basis!='independent-continuous-full-window-envelope' or label.feature_independent is not True or label.independent_trial_group!=window.independent_trial_group or
       not isinstance(label.coordinate_frame,str)or not label.coordinate_frame or
       not isinstance(label.label_evidence_sha256,str)or len(label.label_evidence_sha256)!=64 or any(x not in'0123456789abcdef'for x in label.label_evidence_sha256)):
        return False
    if(type(label.uncertainty_bound_m)not in[int,float]or not math.isfinite(label.uncertainty_bound_m)or label.uncertainty_bound_m<0 or
       type(label.clock_mapping_error_ns)is not int or not 0<=label.clock_mapping_error_ns<=100000000):return False
    # A time-map bound expands the required label interval in BOTH directions.
    # A nominally covering label cannot certify the uncertain boundary samples.
    error=label.clock_mapping_error_ns
    if label.start_ns>window.start_ns-error or label.end_ns<window.end_ns+error:return False
    return(type(label.minimum)is tuple and type(label.maximum)is tuple and len(label.minimum)==len(label.maximum)==3 and all(type(v)in[int,float]and math.isfinite(v)for v in label.minimum+label.maximum)and
           all(a<=b for a,b in zip(label.minimum,label.maximum)))

def distance_lower_bound(a,b):
    error=a.uncertainty_bound_m+b.uncertainty_bound_m
    return max(0.,math.hypot(*(max(0.,a.minimum[i]-b.maximum[i],b.minimum[i]-a.maximum[i])for i in range(3)))-error)

def assess(training,queries,labeler,*,official_training_complete,source_evidence_sealed):
    """Queries include abstentions/unknown predictions. Every eligible old window counts.

    Evidence fields are source declarations validated against the held manifest,
    not physical attestation. Missing bounds/episode separation remain unknown.
    """
    if len(training)>2048 or len(queries)>2048:raise ValueError('bounded full universe')
    if len(set((w.episode,w.start_ns,w.end_ns)for w in training))!=len(training):raise ValueError('duplicate training window')
    keys=[(w.episode,w.start_ns,w.end_ns)for w,status in queries]
    if len(set(keys))!=len(keys):raise ValueError('duplicate query window')
    allowed={None,'candidate','no_match','low_information','ambiguous'}
    if any(status not in allowed for w,status in queries):raise ValueError('unknown prediction status')
    counts={'all_queries':len(queries),'fully_labeled_negative_queries':0,'false_candidates':0,'negative_abstentions':0,'prediction_not_executed_on_negative':0,'unknown_training_universe':0,'unknown_query_reference':0,'unknown_training_reference':0,'unknown_independent_episode':0,'not_established_negative':0}
    for current,status in queries:
        if not source_evidence_sealed or not official_training_complete or not training:counts['unknown_training_universe']+=1;continue
        q=labeler(current)
        if not usable(q,current):counts['unknown_query_reference']+=1;continue
        old=[labeler(w)for w in training]
        if any(not usable(label,w)or label.coordinate_frame!=q.coordinate_frame for label,w in zip(old,training)):counts['unknown_training_reference']+=1;continue
        if q.independent_trial_group is None or any(label.independent_trial_group is None or label.independent_trial_group==q.independent_trial_group for label in old):counts['unknown_independent_episode']+=1;continue
        if any(distance_lower_bound(q,label)<8 for label in old):counts['not_established_negative']+=1;continue
        counts['fully_labeled_negative_queries']+=1
        counts['false_candidates']+=int(status=='candidate');counts['negative_abstentions']+=int(status in['no_match','low_information','ambiguous']);counts['prediction_not_executed_on_negative']+=int(status is None)
    accounted=sum(counts[k]for k in['fully_labeled_negative_queries','unknown_training_universe','unknown_query_reference','unknown_training_reference','unknown_independent_episode','not_established_negative'])
    if accounted!=len(queries):raise AssertionError('all-query conservation')
    n=counts['fully_labeled_negative_queries'];fraction=counts['false_candidates']/n if n and not counts['prediction_not_executed_on_negative']else None
    return {'counts':counts,'conditional_false_candidate_fraction':fraction,'population_FPR':None,'automaticFixAuthorized':False,'physical_attestation':False,'sourceDeclarationsAreNotAttestation':True}
