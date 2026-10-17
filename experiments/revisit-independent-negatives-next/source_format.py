# SPDX-License-Identifier: MIT
"""UCI343 author format. Sensor continuity is not continuous position truth."""
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
import hashlib
import math

CAP=256*1024

def exact_integer(token):
    try:value=Decimal(token)
    except InvalidOperation as exc:raise ValueError('invalid exact integer')from exc
    if not value.is_finite()or value!=value.to_integral_value()or abs(value)>2**63-1:
        raise ValueError('nonintegral or out-of-range exact integer')
    return int(value)

@dataclass(frozen=True)
class Capture:
    ordinal:int
    raw_timestamp_ms:str
    source_ns:int
    magnetic:tuple
    acceleration:tuple
    orientation:tuple

@dataclass(frozen=True)
class Segment:
    endpoints_degrees:tuple
    first_raw:int
    last_raw:int

@dataclass(frozen=True)
class Episode:
    identity:str
    sha256:str
    captures:tuple
    segments:tuple
    possible_index_bases:tuple
    boundary_complete_bases:tuple
    reference_kind:str='corridor-endpoints-and-sample-ranges-not-continuous-pose'
    native_clock_attested:bool=False
    independent_trial_group:object=None

def parse_uci343(body,identity,*,with_segments=True):
    if type(body)is not bytes or not 0<len(body)<=CAP:raise ValueError('member byte cap')
    if not isinstance(identity,str)or not identity or len(identity)>256:raise ValueError('episode identity')
    lines=body.decode('utf-8-sig',errors='strict').splitlines()
    if not lines or len(lines)>10066 or any(not line.strip()for line in lines):raise ValueError('empty or oversized source rows')
    captures=[];segments=[];at=0;previous=-1
    for at,line in enumerate(lines):
        fields=line.split()
        if len(fields)==1:break
        if len(fields)!=10:raise ValueError('author sensor row must have ten fields')
        stamp=exact_integer(fields[0]);values=tuple(float(x)for x in fields[1:])
        if stamp<0 or stamp<=previous:raise ValueError('source millisecond rollback or duplicate')
        if any(not math.isfinite(v)for v in values):raise ValueError('nonfinite sensor row')
        captures.append(Capture(len(captures),fields[0],stamp*1000000,values[:3],values[3:6],values[6:]));previous=stamp
    else:raise ValueError('missing explicit segment-count boundary')
    marker=lines[at].strip()
    # The actual author files encode the segment count literally as <m>.
    # Preserve the earlier bare-count fixture form as an explicit syntax variant.
    if marker.startswith('<')and marker.endswith('>'):
        marker=marker[1:-1]
        if not marker.isascii()or not marker.isdigit():raise ValueError('invalid angle segment-count marker')
    count=exact_integer(marker)
    if not 1<=count<=64 or not captures or len(captures)>10000 or len(lines)!=at+1+count:
        raise ValueError('segment count or bounded sample cardinality')
    if not with_segments:
        return Episode(identity,hashlib.sha256(body).hexdigest(),tuple(captures),(),(),(),reference_kind='segment-label-values-not-parsed')
    for line in lines[at+1:]:
        fields=line.split()
        if len(fields)!=6:raise ValueError('author segment row must have six fields')
        endpoints=tuple(float(x)for x in fields[:4]);first,last=map(exact_integer,fields[4:])
        if any(not math.isfinite(v)for v in endpoints)or any(abs(endpoints[k])>90 for k in[0,2])or any(abs(endpoints[k])>180 for k in[1,3])or first>last:
            raise ValueError('invalid endpoint or segment range')
        segments.append(Segment(endpoints,first,last))
    bases=tuple(base for base in[0,1]if all(base<=s.first_raw<=s.last_raw<len(captures)+base for s in segments))
    # A real author curve has109 sensor rows but an annotation ending at109
    # while starting at0. Preserve the raw range as unsupported/unknown; never
    # clamp it, invent a row or selectively switch to an exclusive-end convention.
    complete=tuple(base for base in bases if min(s.first_raw for s in segments)==base and max(s.last_raw for s in segments)==len(captures)-1+base)
    return Episode(identity,hashlib.sha256(body).hexdigest(),tuple(captures),tuple(segments),bases,complete)

@dataclass(frozen=True)
class Window:
    episode:str
    start_ns:int
    end_ns:int
    source_sha256:str
    ordinals:tuple
    independent_trial_group:object=None

    def __post_init__(self):
        if(not isinstance(self.episode,str)or not self.episode or len(self.episode)>256 or
           type(self.start_ns)is not int or type(self.end_ns)is not int or not 0<=self.start_ns<=self.end_ns<=2**63-1 or
           not isinstance(self.source_sha256,str)or len(self.source_sha256)!=64 or any(c not in'0123456789abcdef'for c in self.source_sha256)or
           type(self.ordinals)is not tuple or not self.ordinals or any(type(i)is not int or i<0 for i in self.ordinals)or
           any(a>=b for a,b in zip(self.ordinals,self.ordinals[1:]))):raise ValueError('invalid exact source window')

def feature_blind_windows(episode):
    """Old fixed16/.5s/stride4 schedule; no magnetic values/information selection."""
    kept=[];since=0;last=None;out=[]
    for row in episode.captures:
        if last is not None and row.source_ns-last>1500000000:kept=[];since=0;last=None
        if last is not None and row.source_ns-last<500000000:continue
        last=row.source_ns;kept.append(row);kept=kept[-16:];since+=1
        if len(kept)==16 and since>=4:
            since=0;out.append(Window(episode.identity,kept[0].source_ns,kept[-1].source_ns,episode.sha256,tuple(r.ordinal for r in kept),episode.independent_trial_group))
    return tuple(out)

def segment_membership(episode,window):
    if window.episode!=episode.identity or window.source_sha256!=episode.sha256:raise ValueError('window source mismatch')
    # Inspect EVERY original sensor row, not just16 cadence samples. Raw labels
    # remain ranges; no endpoint interpolation or centreline position is invented.
    ordinals=range(window.ordinals[0],window.ordinals[-1]+1)
    bases=episode.boundary_complete_bases or episode.possible_index_bases
    if not bases:return {'status':'unknown-annotation-index-domain','segments':None,'continuous_pose_available':False}
    observations=[]
    for base in bases:
        sets=[tuple(i for i,s in enumerate(episode.segments)if s.first_raw<=n+base<=s.last_raw)for n in ordinals]
        if any(not x for x in sets):return {'status':'unknown-range-coverage','segments':None,'continuous_pose_available':False}
        observations.append(tuple(sorted(set(i for ids in sets for i in ids))))
    if len(set(observations))!=1:return {'status':'unknown-index-convention','segments':None,'continuous_pose_available':False}
    return {'status':'provided-segment-membership-only','segments':observations[0],'continuous_pose_available':False}
