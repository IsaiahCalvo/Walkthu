"""Held-out, source-correlated reference proxy scoring; never detector inputs."""
from bisect import bisect_right
from collections import Counter
from dataclasses import dataclass
import math
from engine import exact_time


@dataclass(frozen=True,slots=True)
class Reference:
    raw_time_text:str
    source_time_us:int
    position:tuple[float,float,float]|None


def read_references(truth,covariance):
    covariance_times=set();cov_count=Counter()
    with covariance.open() as stream:
        for line in stream:
            fields=line.strip().split(',');cov_count['rows']+=1
            covariance_times.add(exact_time(fields[0]))
    dense=[];graph=[];counts=Counter();last=None;graph_times_seen=set()
    with truth.open() as stream:
        for line in stream:
            fields=line.strip().split(',');counts['rows']+=1
            if len(fields)!=7:raise ValueError('reference schema differs; raw row withheld')
            t=exact_time(fields[0])
            if last is not None and t<=last:raise ValueError('reference times must strictly increase; no sorting')
            last=t
            try:
                p=tuple(float(v) for v in fields[1:4])
                if not all(math.isfinite(v) for v in p):p=None
            except ValueError:p=None
            counts['nonfinite_position_rows']+=int(p is None)
            row=Reference(fields[0],t,p);dense.append(row)
            if t in covariance_times:graph.append(row);graph_times_seen.add(t)
    return dense,graph,{'dense':dict(counts),'covariance':dict(cov_count),
                        'covariance_unique_timestamps':len(covariance_times),
                        'exact_graph_timestamp_joins':len(graph_times_seen),
                        'graph_timestamps_without_exact_dense_join':len(covariance_times-graph_times_seen)}


def nearest_past(rows,times,t,max_age_us):
    i=bisect_right(times,t)-1
    if i<0 or t-times[i]>max_age_us:return None,None
    row=rows[i]
    # Missing nearest-past payload is unknown; no imputation/backfill.
    return row,t-row.source_time_us


def summarize(pairs,rows,max_age_us,tier):
    times=[row.source_time_us for row in rows];outcomes=Counter();ages=[];distances=[];phases=Counter()
    for pair in pairs:
        phases[pair.phase]+=1
        a,age_a=nearest_past(rows,times,pair.current_us,max_age_us)
        b,age_b=nearest_past(rows,times,pair.prior_us,max_age_us)
        if a is None or b is None:outcomes['unknown_missing_or_stale_past_reference']+=1;continue
        ages.extend((age_a/1e6,age_b/1e6))
        if a.position is None or b.position is None:outcomes['unknown_nonfinite_reference_position']+=1;continue
        distance=math.dist(a.position,b.position)
        if not math.isfinite(distance):outcomes['unknown_distance_overflow']+=1;continue
        distances.append(distance)
        outcomes['compatible_proxy' if distance<=3 else 'conflicting_proxy' if distance>=8 else 'indeterminate_proxy']+=1
    scored=outcomes['compatible_proxy']+outcomes['conflicting_proxy']
    ages.sort();distances.sort()
    return {'reference_tier':tier,'proposed_pairs':len(pairs),'candidate_phases':dict(phases),'outcomes':dict(outcomes),
            'scored_proxy_pairs':scored,'conditional_conflicting_proxy_fraction':outcomes['conflicting_proxy']/scored if scored else None,
            'endpoint_age_s':{'count':len(ages),'maximum':max(ages,default=None),'median':ages[len(ages)//2] if ages else None},
            'pair_distance_m':{'count':len(distances),'maximum':max(distances,default=None),'median':distances[len(distances)//2] if distances else None},
            'reference_error_bound_m':None,'sensor_lever_arm_error_m':None,'source_correlation':'SLAM_graph_with_IMU_FOG_wheel_odometry_lidar_RTK',
            'qualified_relocation':False,'population_false_positive_rate':None,
            'warning':'Correlated conditional source-position proxies; not independent source-time sensor truth or FPR'}


def spatial_support(graph,midpoint):
    """Declared reference-pair universe, not online candidate recall/truth."""
    early=[r for r in graph if r.source_time_us<=midpoint and r.position is not None]
    late=[r for r in graph if r.source_time_us>midpoint and r.position is not None]
    counts=Counter()
    for current in late:
        for old in early:
            if current.source_time_us-old.source_time_us<30000000:continue
            distance=math.dist(current.position,old.position)
            counts['pairs']+=1
            counts['compatible_le3m']+=int(distance<=3)
            counts['distant_ge8m']+=int(distance>=8)
    finite=[r.position for r in graph if r.position is not None]
    if finite:
        first=finite[0];excursion=max(math.dist(p,first) for p in finite)
        bound=math.hypot(*(max(p[i] for p in finite)-min(p[i] for p in finite) for i in range(3)))
    else:excursion=bound=None
    return {'reference_universe':'finite_exact_join_graph_nodes_first_half_vs_second_half_30s_separation',
            'first_half_nodes':len(early),'second_half_nodes':len(late),'pair_counts':dict(counts),
            'maximum_excursion_from_first_finite_node_m':excursion,'axis_aligned_diameter_upper_bound_m':bound,
            'qualification':'source-correlated graph-position support, not independent pedestrian truth'}
