"""Deterministic failure injection, never new ground truth for real traces."""
from dataclasses import replace
import math
import random

from model import Event, Recording, Reference


def perturb(recording, scenario, seed=17):
    rng = random.Random(seed)
    if not recording.events:
        return recording
    end = max(e.t for e in recording.events)
    start = min(e.t for e in recording.events)
    events = []
    for e in recording.events:
        if scenario == 'no_pressure' and e.kind == 'pressure':
            continue
        if scenario == 'no_heading' and e.kind == 'heading':
            continue
        if scenario == 'dropout' and start+(end-start)*0.35 < e.t < start+(end-start)*0.75:
            continue
        if scenario == 'random_loss' and rng.random() < 0.15:
            continue
        if scenario == 'pressure_drift' and e.kind == 'pressure':
            e = replace(e, values={**e.values, 'hpa':e.values['hpa']+0.01*(e.t-start)})
        events.append(e)
    return Recording(events, recording.references, {**recording.metadata,'scenario':scenario,'seed':seed})


def synthetic(seed=17):
    """Known 4-segment path with a floor transition; not a field experiment."""
    rng = random.Random(seed)
    events, refs = [], []
    x = y = 0.0
    for t in range(81):
        floor = 2 if t < 40 else 3
        height = 0 if t < 40 else 3.5
        p = 1013.25*(1-height/44330)**(1/0.1903)+rng.gauss(0,0.001)
        events.append(Event(t,'pressure',{'hpa':p,'reference':'synthetic_atmosphere'},'synthetic',t,t))
        heading = [0, math.pi/2, math.pi, 3*math.pi/2][min(t//20,3)]
        events.append(Event(t,'heading',{'radians':heading,
                                      'provenance':'explicit_walk_heading_world_frame'},'synthetic',t,t))
        events.append(Event(t,'steps',{'count':t,'semantics':'cumulative_counter'},'synthetic',t,t))
        if t:
            x += math.sin(heading)*0.7
            y += math.cos(heading)*0.7
        if t % 10 == 0:
            refs.append(Reference(t,x,y,floor))
    return Recording(events,refs,{'source':'synthetic','seed':seed,'truth':'generated_exact_path_not_field_accuracy'})
