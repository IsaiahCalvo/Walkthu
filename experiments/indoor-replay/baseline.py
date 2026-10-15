"""Deliberately small causal baseline, with unobservable states left unknown."""
from collections import deque
import math
import statistics

from model import Event


class Baseline:
    def __init__(self, floor_height_m=3.5, pressure_max_age_s=3.0, step_length_m=0.7):
        if floor_height_m <= 0 or pressure_max_age_s <= 0 or step_length_m <= 0:
            raise ValueError('Positive baseline parameters required')
        self.floor_height_m = floor_height_m
        self.pressure_max_age_s = pressure_max_age_s
        self.step_length_m = step_length_m
        self.pressures = deque(maxlen=5)
        self.pressure_t = None
        self.anchor_pressure = None
        self.anchor_floor = None
        self.fix_t = None
        self.x = self.y = None
        self.heading = None
        self.last_counter = None
        self.last_step_t = None
        self.distance_m = 0.0
        self.confirmed_fixes = 0
        self.last_t = -math.inf

    def accept(self, event):
        if event.t < self.last_t:
            raise ValueError('Replay must be chronological')
        self.last_t = event.t
        v = event.values
        if event.kind == 'pressure':
            p = v['hpa']
            if math.isfinite(p) and p > 0:
                self.pressures.append(p)
                self.pressure_t = event.t
        elif event.kind == 'fix':
            # These are explicit physical confirmations, never a page/node edit.
            self.fix_t = event.t
            self.anchor_floor = v.get('floor')
            self.anchor_pressure = (statistics.median(self.pressures)
                                    if self._pressure_fresh(event.t) else None)
            self.x, self.y = v.get('x'), v.get('y')
            self.confirmed_fixes += 1
        elif event.kind == 'heading':
            if v.get('provenance') == 'explicit_walk_heading_world_frame':
                self.heading = float(v['radians'])
        elif event.kind == 'steps':
            count = float(v['count'])
            delta = max(0, count-self.last_counter) if self.last_counter is not None else 0
            self.last_counter = count
            counter_gap = self.last_step_t is not None and event.t-self.last_step_t > 3
            self.last_step_t = event.t
            if self.fix_t is None:
                return
            distance = delta*self.step_length_m
            self.distance_m += distance
            if distance:
                if self.heading is None or counter_gap:
                    self.x = self.y = None
                elif self.x is not None and self.y is not None:
                    # Convention: heading 0=north, +pi/2=east.
                    self.x += math.sin(self.heading)*distance
                    self.y += math.cos(self.heading)*distance
        # Device orientation, document edits, dropped nodes and radio RSSI alone
        # supply no world-frame walk heading or physical position confirmation.

    def _pressure_fresh(self, t):
        return self.pressure_t is not None and 0 <= t-self.pressure_t <= self.pressure_max_age_s

    def estimate(self, t):
        floor, height = None, None
        if self.fix_t is not None and self.anchor_floor is not None:
            if self.anchor_pressure is not None and self._pressure_fresh(t):
                p = statistics.median(self.pressures)
                height = 44330*(1-(p/self.anchor_pressure)**0.1903)
                floor = self.anchor_floor + math.floor(height/self.floor_height_m+0.5)
            elif t == self.fix_t:
                floor = self.anchor_floor
        position_known = self.fix_t is not None and (t == self.fix_t or self.heading is not None)
        if self.last_step_t is not None and t-self.last_step_t > 3 and t != self.fix_t:
            position_known = False
        x, y = (self.x, self.y) if position_known else (None, None)
        return {'t':t, 'floor':floor, 'relative_height_m':height,
                'x':x, 'y':y, 'distance_m':self.distance_m,
                'heading_observable':self.heading is not None,
                'floor_reference':'pressure_relative_to_explicit_floor_fix',
                'trajectory_reason':None if x is not None else 'walk_heading_or_gap_unobserved',
                'confirmed_fixes':self.confirmed_fixes}


def evaluate(recording, later_fix_indices=(), floor_height_m=3.5):
    """Baseline sees observations/fixes; evaluator alone sees held-out labels.

    At a scheduled fix timestamp, score the preceding estimate before applying
    the confirmation. This avoids crediting an exact fix as a correct prediction.
    """
    engine = Baseline(floor_height_m=floor_height_m)
    refs = recording.references
    if not refs:
        for e in recording.events:
            engine.accept(e)
        return {'summary':{'references':0, 'accuracy':'unavailable_no_ground_truth'},
                'evaluations':[], 'final':engine.estimate(recording.events[-1].t if recording.events else 0)}
    fix_indices = {0, *later_fix_indices}
    timeline = [(e.t, 0, 'observation', e) for e in recording.events]
    for i, r in enumerate(refs):
        if i:
            timeline.append((r.t, 1, 'score', r))
        if i in fix_indices:
            fix = Event(r.t, 'fix', {'x':r.x,'y':r.y,'floor':r.floor,
                                    'provenance':'simulated_explicit_confirmation'},
                        'scheduled_confirmation')
            timeline.append((r.t, 2, 'fix', fix))
    timeline.sort(key=lambda row: (row[0], row[1]))
    scores = []
    for t, _, kind, item in timeline:
        if kind == 'score':
            state = engine.estimate(t)
            state.update(floor_truth=item.floor,
                         floor_correct=state['floor'] == item.floor if state['floor'] is not None else None,
                         position_error_m=math.hypot(state['x']-item.x,state['y']-item.y)
                         if None not in (state['x'],state['y'],item.x,item.y) else None)
            # Coordinates and reference labels are not exported into future input.
            scores.append(state)
        else:
            engine.accept(item)
    known = [s for s in scores if s['floor'] is not None]
    errors = [s['position_error_m'] for s in scores if s['position_error_m'] is not None]
    return {'summary':{
        'references':len(refs), 'scored_after_start':len(scores),
        'simulated_later_confirmations':len(fix_indices-{0}),
        'floor_correct':sum(s['floor_correct'] is True for s in scores),
        'floor_wrong':sum(s['floor_correct'] is False for s in scores),
        'floor_unknown':len(scores)-len(known),
        'floor_correct_fraction_all_scored':sum(s['floor_correct'] is True for s in scores)/len(scores) if scores else None,
        'position_scored':len(errors), 'position_unknown':len(scores)-len(errors),
        'position_mean_error_m':statistics.mean(errors) if errors else None,
        'floor_height_assumption_m':floor_height_m,
        'evaluation':'sparse landmarks; scores before contemporaneous corrections',
        }, 'evaluations':scores, 'final':engine.estimate(timeline[-1][0])}
