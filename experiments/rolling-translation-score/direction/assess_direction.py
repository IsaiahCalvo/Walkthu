"""MIT. Causal provider-frame displacement chords, never yaw/person heading."""
import collections
import math

LOOKBACK_NS=500_000_000
MIN_CHORD_M=0.050
MAX_SOURCE_GAP_NS=100_000_000  # Two nominal 20Hz camera periods, fixed before angle outputs.
MAX_POINTS=64

class CausalChord:
    def __init__(self):
        self.history=collections.deque();self.owner=None;self.last=None;self.retired=None
    def unavailable(self):
        self.history.clear()
        if self.last is not None:self.retired='source-loss-reset-required'
    def observe(self,index,stamp,position,owner):
        if self.retired:return {'state':'unknown','reason':self.retired}
        if type(index)is not int or type(stamp)is not int or stamp<0 or stamp>2**63-1:
            self.retired='invalid-source-context-reset-required';return {'state':'unknown','reason':self.retired}
        if self.last is not None:
            last_index,last_stamp=self.last
            if stamp<=last_stamp or index!=last_index+1 or stamp-last_stamp>MAX_SOURCE_GAP_NS:
                self.retired='source-gap-or-clock-reset-required';return {'state':'unknown','reason':self.retired}
        if self.owner is not None and owner!=self.owner:
            self.retired='source-epoch-reset-required';return {'state':'unknown','reason':self.retired}
        if len(position)!=3 or any(type(v)not in(int,float)or not math.isfinite(v)for v in position):
            self.retired='invalid-pose-reset-required';return {'state':'unknown','reason':self.retired}
        self.owner=owner;self.last=(index,stamp);point=(index,stamp,tuple(position))
        cutoff=stamp-LOOKBACK_NS
        while len(self.history)>1 and self.history[1][1]<=cutoff:self.history.popleft()
        if len(self.history)>=MAX_POINTS:
            self.retired='bounded-history-exhausted-reset-required';return {'state':'unknown','reason':self.retired}
        self.history.append(point)
        if self.history[0][1]>cutoff:return {'state':'unknown','reason':'lookback-unavailable'}
        past=self.history[0]
        chord=tuple(b-a for a,b in zip(past[2],point[2]));length=math.hypot(*chord)
        context={'past_index':past[0],'past_ns':past[1],'current_ns':stamp,'actual_interval_ns':stamp-past[1],'estimated_chord_m':length}
        if length<MIN_CHORD_M:return {'state':'unknown','reason':'estimated-chord-below-50mm',**context}
        return {'state':'conditional','reason':'causal-displacement-chord','unit':tuple(v/length for v in chord),**context}

def angle_degrees(a,b):
    na,nb=math.hypot(*a),math.hypot(*b)
    if na<MIN_CHORD_M or nb<MIN_CHORD_M:raise ValueError('minimum both chords required')
    return math.degrees(math.acos(max(-1,min(1,sum(x*y for x,y in zip(a,b))/(na*nb)))))

def assess_rows(rows,kind,parsed,truth,score):
    # Candidate parsing/owner integrity was already validated by the frozen parent adapter.
    estimates={v['index']:v for v in parsed[0]};helper=CausalChord();reference_times=[v['t_ns']for v in truth]
    first=parsed[0][0]if parsed[0]else None
    anchor=score.math.reference_at(truth,reference_times,first['t_ns'])if first else None
    q=score.math.multiply(anchor[0]['quaternion'],score.math.conjugate(first['quaternion']))if anchor else None
    records=[]
    for index,row in enumerate(rows):
        provider=row['result']if kind=='leaf'else row['provider']
        estimate=estimates.get(index)
        if estimate is None:
            helper.unavailable();records.append({'index':index,'causal_reason':'provider-'+provider['state'],'direction':False,'score_reason':'provider-unavailable'});continue
        c=provider['candidate'];owner=tuple(c[k]for k in score.SCOPE)
        result=helper.observe(index,estimate['t_ns'],estimate['position'],owner)
        item={'index':index,'causal_reason':result['reason'],'direction':result['state']=='conditional','score_reason':'no-causal-chord'}
        if 'past_ns'not in result:records.append(item);continue
        item['actual_interval_ms']=result['actual_interval_ns']/1e6;item['estimated_chord_m']=result['estimated_chord_m']
        a=score.math.reference_at(truth,reference_times,result['past_ns']);b=score.math.reference_at(truth,reference_times,result['current_ns'])
        if q is None:item['score_reason']='first-anchor-unavailable'
        elif a is None or b is None:item['score_reason']='reference-closed-bracket-unavailable'
        else:
            actual=tuple(y-x for x,y in zip(a[0]['position'],b[0]['position']));length=math.hypot(*actual);item['reference_chord_m']=length
            item['reference_bracket_max_ms']=max(sum(a[1]),sum(b[1]))/1e6
            if length<MIN_CHORD_M:item['score_reason']='reference-chord-below-50mm'
            elif not item['direction']:item['score_reason']='estimated-chord-below-50mm'
            else:
                predicted=score.math.rotate(q,tuple(v*result['estimated_chord_m']for v in result['unit']))
                item['angle_error_deg']=angle_degrees(predicted,actual);item['score_reason']='scored-both-chords'
        records.append(item)
    return records

def aggregate(records,score,first=0,last=200):
    chosen=[r for r in records if first<=r['index']<=last]
    if len(chosen)!=last-first+1:raise ValueError('fixed direction denominator')
    angles=[r['angle_error_deg']for r in chosen if 'angle_error_deg'in r]
    return {'queries':len(chosen),'conditional_directions':sum(r['direction']for r in chosen),'causal_unknown':sum(not r['direction']for r in chosen),
            'angles_scored':len(angles),'angle_unavailable':len(chosen)-len(angles),
            'causal_reasons':dict(collections.Counter(r['causal_reason']for r in chosen)),
            'assessment_reasons':dict(collections.Counter(r['score_reason']for r in chosen)),
            'estimated_direction_when_reference_below_50mm':sum(r['direction']and r['score_reason']=='reference-chord-below-50mm'for r in chosen),
            'estimated_small_when_reference_at_least_50mm':sum(r['score_reason']=='estimated-chord-below-50mm'for r in chosen),
            'direction_error_deg':score.math.statistics(angles),
            'actual_sampled_lookback_ms':score.math.statistics([r['actual_interval_ms']for r in chosen if 'actual_interval_ms'in r]),
            'reference_bracket_max_ms':score.math.statistics([r['reference_bracket_max_ms']for r in chosen if 'reference_bracket_max_ms'in r]),
            'walking_heading':None,'physical_up':None,'body_carry_or_two_fix_registration':None,'live_qualification':False}
