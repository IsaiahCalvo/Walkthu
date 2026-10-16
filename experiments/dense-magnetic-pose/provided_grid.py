"""Unqualified author-grid recurrence diagnostic. No calibrated input or pose API."""
from collections import Counter, deque
from dataclasses import dataclass
import math
from pathlib import Path
import sys
import time

BASE = Path(__file__).resolve().parents[1]/'magnetic-speed-reversal'
sys.path.insert(0,str(BASE))
from candidate import dtw
from detector import Config

CONFIG = Config()  # Frozen parameters only; never construct calibrated Provenance.


@dataclass(frozen=True)
class SourceState:
    calibration_state: str = 'unknown'
    clock_semantics: str = 'author-resampled-nominal-index'
    native_timestamp: None = None
    receipt_timestamp: None = None
    synchronization_error_s: None = None
    qualified_relocation: bool = False

    def __post_init__(self):
        if (self.calibration_state != 'unknown' or
                self.clock_semantics != 'author-resampled-nominal-index' or
                self.native_timestamp is not None or self.receipt_timestamp is not None or
                self.synchronization_error_s is not None or self.qualified_relocation is not False):
            raise ValueError('provided-grid source cannot claim known calibration/native clock/qualification')


SOURCE = SourceState()


@dataclass(frozen=True)
class GridWindow:
    window_id: int
    indexes: tuple[int,...]
    nominal_times_s: tuple[float,...]
    values_ut: tuple[float,...]
    source: SourceState = SOURCE

    @property
    def start_s(self): return self.nominal_times_s[0]

    @property
    def end_s(self): return self.nominal_times_s[-1]


@dataclass(frozen=True)
class GridPair:
    current_index: int
    prior_index: int
    direction: str
    distance_ut: float
    source: SourceState = SOURCE


def informative(window):
    values = window.values_ut
    mean = math.fsum(v/len(values) for v in values)
    std = math.hypot(*(v-mean for v in values))/math.sqrt(len(values))
    return math.isfinite(std) and std >= CONFIG.min_std_ut and max(values)-min(values)>=CONFIG.min_span_ut


def windows(rows, sampling_rate):
    """Rows have nominal index and scalar magnitude; no labels or native clock."""
    if not math.isfinite(sampling_rate) or sampling_rate<=0:
        raise ValueError('finite positive author sampling rate required')
    kept, last_t, previous_index, since, identifier = deque(maxlen=16), None, None, 0, 0
    for index, value in rows:
        if type(index) is not int or index<0 or (previous_index is not None and index<=previous_index):
            raise ValueError('source index must strictly increase')
        discontinuity=previous_index is not None and index!=previous_index+1
        previous_index=index
        t=index/sampling_rate
        valid=type(value) in (int,float) and math.isfinite(value) and value>=0
        if not valid or discontinuity:
            kept.clear();last_t=None;since=0
            if not valid:continue
        if last_t is not None and t-last_t<CONFIG.cadence_s:
            continue
        if last_t is not None and t-last_t>CONFIG.max_gap_s:
            kept.clear();since=0
        last_t=t;kept.append((index,t,value));since+=1
        if len(kept)<16 or since<4:continue
        since=0
        yield GridWindow(identifier,tuple(r[0] for r in kept),tuple(r[1] for r in kept),tuple(r[2] for r in kept))
        identifier+=1


def compare(current, history):
    matches=[]
    for old in history:
        if old.source!=current.source or old.end_s>current.start_s-CONFIG.min_separation_s:continue
        choices=[]
        for direction,values in [('forward',old.values_ut),('reverse',old.values_ut[::-1])]:
            distance,_,_=dtw(values,current.values_ut)
            choices.append((distance,direction=='reverse',direction))
        distance,_,direction=min(choices)
        if distance<=CONFIG.max_rmse_ut:matches.append((old,distance,direction))
    groups=[]
    for match in matches:
        if not groups or match[0].start_s>groups[-1][-1][0].end_s:groups.append([])
        groups[-1].append(match)
    if len(groups)>1:return 'ambiguous',None
    if not groups:return 'no_match',None
    old,distance,direction=min(groups[0],key=lambda row:(row[1],row[0].start_s))
    return 'candidate',GridPair(current.indexes[-1],old.indexes[0 if direction=='reverse' else -1],direction,distance)


def generate(rows, sampling_rate, midpoint_s, mode='frozen_first_half', deadline_monotonic=None):
    """Observation-only boundary. Ground truth/positions/movement never arguments."""
    if mode not in ('frozen_first_half','continually_learning_diagnostic'):
        raise ValueError('choose an explicit enrollment mode')
    if not math.isfinite(midpoint_s) or midpoint_s<=0:raise ValueError('midpoint required')
    started=time.monotonic();history=deque(maxlen=1024);pairs=[];statuses=Counter();directions=Counter()
    deadline=min(started+120, deadline_monotonic) if deadline_monotonic is not None else started+120
    phase_statuses={name:Counter() for name in ('first_half','midpoint_spanning','verification')}
    enrollment_end=verification_enrollments=0
    for window in windows(rows,sampling_rate):
        if time.monotonic()>deadline:raise TimeoutError('predeclared replay wall budget exceeded')
        phase='first_half' if window.end_s<=midpoint_s else 'midpoint_spanning' if window.start_s<=midpoint_s else 'verification'
        if not informative(window):
            statuses['low_information']+=1;phase_statuses[phase]['low_information']+=1;continue
        if window.end_s<=midpoint_s:
            history.append(window);enrollment_end+=1;statuses['enrolled_first_half']+=1;phase_statuses[phase]['enrolled']+=1;continue
        if window.start_s<=midpoint_s:
            statuses['excluded_midpoint_spanning']+=1;phase_statuses[phase]['excluded_midpoint_spanning']+=1;continue
        status,pair=compare(window,history);statuses[status]+=1;phase_statuses[phase][status]+=1
        if pair is not None:pairs.append(pair);directions[pair.direction]+=1
        if mode=='continually_learning_diagnostic':
            history.append(window);verification_enrollments+=1
    return pairs,{'mode':mode,'statuses':dict(statuses),'candidate_directions':dict(directions),'phase_statuses':{name:dict(counts) for name,counts in phase_statuses.items()},
                  'enrolled_first_half_windows':enrollment_end,'enrolled_verification_windows':verification_enrollments,
                  'retained_informative_windows':len(history),'source':SOURCE.__dict__.copy()}


def score(pairs, positions, sampling_rate, source_contract_known=True):
    """Separate nearest-past PROVIDED-grid scorer. Never future row/interpolation."""
    outcomes=Counter()
    for pair in pairs:
        if not source_contract_known:
            outcomes['unknown_source_clock_or_frame_contract']+=1;continue
        indexes=(pair.current_index,pair.prior_index)
        values=[]
        for index in indexes:
            if index<0 or index>=len(positions):break
            # Current grid index is exactly the nearest-past provided row. Missing
            # rows remain unknown; do not search backward through NaNs/impute.
            row=positions[index]
            if len(row)!=3 or not all(math.isfinite(v) for v in row):break
            values.append(row)
        if len(values)!=2:
            outcomes['unknown_missing_finite_endpoint']+=1;continue
        if indexes[1]>=indexes[0]:raise ValueError('prior anchor must be past')
        distance=math.dist(values[0],values[1])
        if not math.isfinite(distance):
            outcomes['unknown_numeric_distance_overflow']+=1;continue
        outcomes['compatible' if distance<=3 else 'conflicting' if distance>=8 else 'indeterminate']+=1
    scored=outcomes['compatible']+outcomes['conflicting']
    return {'proposed_pairs':len(pairs),'outcomes':dict(outcomes),'scored_pairs':scored,
            'conditional_conflicting_fraction_scored':outcomes['conflicting']/scored if scored else None,
            'qualified_relocation':False,'reference_semantics':'provided_optical_grid_not_native_acquisition_truth',
            'sampling_rate_hz_nominal':sampling_rate,'maximum_reference_age_s':0.1,
            'floor_qualification':'unknown_no_floor_labels','source':SOURCE.__dict__.copy()}
