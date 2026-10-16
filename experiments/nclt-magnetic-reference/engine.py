"""Unqualified source-clock magnetic stressor; no calibrated events or pose API."""
from collections import Counter, deque
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
import math
from pathlib import Path
import sys
import time

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'magnetic-speed-reversal'))
from candidate import dtw
from detector import Config
CONFIG=Config()


@dataclass(frozen=True,slots=True)
class ClockSample:
    row_index:int
    raw_time_text:str
    source_time_us:int
    magnitude_ut:float|None


@dataclass(frozen=True,slots=True)
class SourceState:
    clock_id:str='NCLT_single_logging_computer_synchronized_Unix_us'
    timestamp_semantics:str='source_synchronized_native_acquisition_or_receipt_unreported'
    native_timestamp:None=None
    receipt_timestamp:None=None
    synchronization_error_s:None=None
    sensor_frame:str='Microstrain_internal_filtered_sensor_axes_body_extrinsic_not_applied'
    calibration_state:str='unreported_unknown'
    qualified_relocation:bool=False

    def __post_init__(self):
        if (self.calibration_state!='unreported_unknown' or self.qualified_relocation is not False or
                self.native_timestamp is not None or self.receipt_timestamp is not None or self.synchronization_error_s is not None):
            raise ValueError('unqualified source may not invent calibration/native timing/qualification')


SOURCE=SourceState()


@dataclass(frozen=True,slots=True)
class Window:
    id:int
    samples:tuple[ClockSample,...]
    values:tuple[float,...]
    source:SourceState=SOURCE

    @property
    def start_us(self):return self.samples[0].source_time_us

    @property
    def end_us(self):return self.samples[-1].source_time_us


@dataclass(frozen=True,slots=True)
class Pair:
    current_us:int
    prior_us:int
    direction:str
    distance_ut:float
    phase:str
    source:SourceState=SOURCE


def exact_time(text):
    try:
        value=Decimal(text)
        if not value.is_finite() or value!=value.to_integral_value():raise ValueError('noninteger source microsecond')
        return int(value)
    except (InvalidOperation,ValueError):raise ValueError('invalid source microsecond') from None


def read_magnetic(path):
    """No reference argument or field. Exact source clock text stays local."""
    rows=[];counts=Counter()
    with path.open() as stream:
        for i,line in enumerate(stream):
            fields=line.strip().split(',');counts['rows']+=1
            if len(fields)!=10:raise ValueError('source magnetic column count differs; raw row withheld')
            try:t=exact_time(fields[0])
            except ValueError:raise ValueError('unparseable source clock; raw row withheld') from None
            try:
                values=tuple(float(v) for v in fields[1:4])
                value=math.hypot(*values)*100 if all(math.isfinite(v) for v in values) else None
                if value is not None and not math.isfinite(value):value=None
            except ValueError:value=None
            counts['invalid_magnetic_rows']+=int(value is None)
            rows.append(ClockSample(i,fields[0],t,value))
    if not rows:raise ValueError('empty source')
    return rows,dict(counts)


def emit_windows(rows,counts):
    kept=deque(maxlen=16);last_input=None;last_kept=None;since=identifier=0
    for row in rows:
        t=row.source_time_us
        if last_input is not None and t<=last_input:
            counts['invalid_nonincreasing_source_clock']+=1;kept.clear();last_kept=None;since=0;continue
        gap=last_input is not None and t-last_input>1500000
        last_input=t
        if row.magnitude_ut is None or gap:
            counts['invalid_magnitude_or_gap']+=1;kept.clear();last_kept=None;since=0
            if row.magnitude_ut is None:continue
        if last_kept is not None and t-last_kept<500000:
            counts['rate_limited']+=1;continue
        if last_kept is not None and t-last_kept>1500000:
            kept.clear();since=0
        last_kept=t;kept.append(row);since+=1
        if len(kept)<16 or since<4:continue
        since=0
        current=Window(identifier,tuple(kept),tuple(s.magnitude_ut for s in kept));identifier+=1
        yield current


def informative(window):
    values=window.values;mean=math.fsum(v/16 for v in values)
    std=math.hypot(*(v-mean for v in values))/4
    return math.isfinite(std) and std>=1 and max(values)-min(values)>=3


def envelopes(values):
    lo=[];hi=[]
    for i in range(16):
        segment=values[max(0,i-4):min(16,i+5)];lo.append(min(segment));hi.append(max(segment))
    return lo,hi


class Index:
    def __init__(self):
        self.rows=deque(maxlen=1024);self.comparisons=self.pruned=self.cells=0

    def enroll(self,window):
        self.rows.append((window,envelopes(window.values),envelopes(window.values[::-1])))

    def query(self,current,phase):
        import numpy as np
        eligible=[row for row in self.rows if row[0].source==current.source and row[0].end_us<=current.start_us-30000000]
        if not eligible:return 'no_match',None
        # Every current index must match at least one old index inside band4.
        # Sum outside-envelope squared distance is therefore a conservative
        # DTW sum bound. Tiny numeric slack can only preserve extra comparisons.
        bounds=[]
        current_values=np.asarray(current.values)
        for which in (1,2):
            lower=np.asarray([row[which][0] for row in eligible]);upper=np.asarray([row[which][1] for row in eligible])
            difference=np.maximum(np.maximum(lower-current_values,current_values-upper),0)
            bounds.append(np.sum(difference*difference,axis=1))
        matches=[]
        for i,(old,_,_) in enumerate(eligible):
            choices=[]
            for direction,values,bound in [('forward',old.values,bounds[0][i]),('reverse',old.values[::-1],bounds[1][i])]:
                self.comparisons+=1
                if bound>1.5**2*31+1e-9:
                    self.pruned+=1;choices.append((math.inf,direction=='reverse',direction));continue
                distance,_,cells=dtw(values,current.values);self.cells+=cells
                choices.append((distance,direction=='reverse',direction))
            distance,_,direction=min(choices)
            if distance<=1.5:matches.append((old,distance,direction))
        groups=[]
        for match in matches:
            if not groups or match[0].start_us>groups[-1][-1][0].end_us:groups.append([])
            groups[-1].append(match)
        if len(groups)>1:return 'ambiguous',None
        if not groups:return 'no_match',None
        old,distance,direction=min(groups[0],key=lambda row:(row[1],row[0].start_us))
        prior=old.samples[0 if direction=='reverse' else -1]
        return 'candidate',Pair(current.end_us,prior.source_time_us,direction,distance,phase)


def generate(rows,mode,deadline_monotonic):
    if mode not in ('frozen_first_half','continually_learning'):raise ValueError('unknown mode')
    midpoint=(rows[0].source_time_us+rows[-1].source_time_us)//2
    index=Index();pairs=[];counts=Counter();phase_counts={k:Counter() for k in ('first_half','midpoint_spanning','verification')}
    for window in emit_windows(rows,counts):
        if time.monotonic()>deadline_monotonic:raise TimeoutError('single-thread replay300s cap exceeded')
        phase='first_half' if window.end_us<=midpoint else 'midpoint_spanning' if window.start_us<=midpoint else 'verification'
        counts['emitted_windows']+=1
        if not informative(window):counts['low_information']+=1;phase_counts[phase]['low_information']+=1;continue
        if mode=='frozen_first_half' and phase=='first_half':
            index.enroll(window);phase_counts[phase]['enrolled']+=1;continue
        if mode=='frozen_first_half' and phase=='midpoint_spanning':
            phase_counts[phase]['excluded']+=1;continue
        status,pair=index.query(window,phase);phase_counts[phase][status]+=1;counts[status]+=1
        if pair is not None:pairs.append(pair)
        if mode=='continually_learning':index.enroll(window)
    return pairs,{'mode':mode,'counts':dict(counts),'phase_counts':{k:dict(v) for k,v in phase_counts.items()},
                  'retained_history_windows':len(index.rows),'direction_comparisons':index.comparisons,
                  'safe_envelope_pruned':index.pruned,'dtw_visited_cells':index.cells,
                  'verification_enrollment':mode=='continually_learning','source':{k:getattr(SOURCE,k) for k in SOURCE.__slots__}}
