"""Complete frozen-session replay and conditional reference proxy evaluation."""
import argparse
from bisect import bisect_right
from collections import Counter,deque
from dataclasses import asdict
import hashlib
import json
import math
from pathlib import Path
import platform
import time

from acquire import guard,sha
from engine import CONFIG,generate,read_magnetic,emit_windows,informative
from scoring import nearest_past,read_references,spatial_support,summarize
HERE=Path(__file__).resolve().parent


def window_support(rows,dense):
    """Post-generation support only; no coordinates/feedback into either mode."""
    midpoint=(rows[0].source_time_us+rows[-1].source_time_us)//2
    times=[r.source_time_us for r in dense];history=deque(maxlen=1024);counts=Counter()
    for window in emit_windows(rows,Counter()):
        if not informative(window):continue
        if window.end_us<=midpoint:history.append(window);continue
        if window.start_us<=midpoint:continue
        current,_=nearest_past(dense,times,window.end_us,100000)
        for old in history:
            if old.end_us>window.start_us-30000000:continue
            counts['eligible_window_pairs']+=1
            previous,_=nearest_past(dense,times,old.end_us,100000)
            if current is None or previous is None or current.position is None or previous.position is None:
                counts['unknown_reference']+=1;continue
            distance=math.dist(current.position,previous.position)
            counts['finite_reference_pairs']+=1
            counts['compatible_proxy_le3m']+=int(distance<=3)
            counts['distant_proxy_ge8m']+=int(distance>=8)
    return {'universe':'frozen_first_half_informative_window_history_vs_informative_verification_windows',
            'anchor_policy':'forward_old_end_to_current_end_for_support_only','counts':dict(counts),
            'warning':'Provided odometry-interpolated correlated reference support, not candidate recall or independent FPR'}


def run(cache):
    started=time.monotonic();deadline=started+300;guard()
    acquisition=json.loads((cache/'acquisition.json').read_text())
    for name,item in acquisition['sources'].items():
        if sha(cache/name)!=item['observed_sha256']:raise RuntimeError('source identity differs')
    if sha(cache/'ms25.csv')!=acquisition['selected'][0]['sha256']:raise RuntimeError('sensor member identity differs')
    source_paths=[HERE/'engine.py',HERE/'scoring.py',HERE/'run_evaluation.py',HERE/'acquire.py',
                  HERE.parent/'magnetic-speed-reversal'/'candidate.py',HERE.parent/'magnetic-revisit'/'detector.py']
    fingerprints={str(p.relative_to(HERE.parent.parent)):sha(p) for p in source_paths}
    rows,parse_counts=read_magnetic(cache/'ms25.csv')
    source_duration=(rows[-1].source_time_us-rows[0].source_time_us)/1e6
    modes={}
    for mode in ('frozen_first_half','continually_learning'):
        t=time.monotonic();pairs,diagnostic=generate(rows,mode,deadline)
        modes[mode]={'pairs':pairs,'diagnostic':diagnostic,'generation_wall_s':time.monotonic()-t}
        print(f'{mode}: causal generation completed',flush=True)
    # Every candidate is frozen before reading covariance/reference records.
    dense,graph,reference_counts=read_references(cache/'groundtruth_2012-01-08.csv',cache/'cov_2012-01-08.csv')
    midpoint=(rows[0].source_time_us+rows[-1].source_time_us)//2
    for output in modes.values():
        pairs=output.pop('pairs');verification=[p for p in pairs if p.phase=='verification']
        output['all_candidates']={'exact_graph_node_past_1s':summarize(pairs,graph,1000000,'exact_graph_timestamp_node_position_proxy'),
                                  'dense_provided_past_0_1s':summarize(pairs,dense,100000,'odometry_interpolated_dense_provided_proxy')}
        output['verification_candidates']={'exact_graph_node_past_1s':summarize(verification,graph,1000000,'exact_graph_timestamp_node_position_proxy'),
                                           'dense_provided_past_0_1s':summarize(verification,dense,100000,'odometry_interpolated_dense_provided_proxy')}
    deltas=[b.source_time_us-a.source_time_us for a,b in zip(rows,rows[1:]) if b.source_time_us>a.source_time_us];deltas.sort()
    result={'evidence_class':'actual_robot_magnetic_candidate_source_correlated_reference_stressor',
            'session':'2012-01-08','dataset_license':'ODbL-1.0+DbCL-1.0',
            'source_counts':parse_counts,'source_duration_s':source_duration,
            'source_interval_us':{'count':len(deltas),'minimum':min(deltas,default=None),'median':deltas[len(deltas)//2] if deltas else None,'maximum':max(deltas,default=None)},
            'clock':{'raw_domain':'source_synchronized_Unix_microseconds_common_logging_computer',
                     'raw_text_and_integer_retained_locally':True,'native_acquisition_semantics':None,'receipt_timestamp':None,'synchronization_error_s':None},
            'magnetic':{'source_unit':'Gauss','feature_unit':'uT','conversion_factor':100,'source_internal_filter':True,'calibration_state':'unreported_unknown'},
            'reference':{'counts':reference_counts,'frame':'NED_metres_Segway_body','graph_node_join':'exact_timestamp_only_no_nearest_substitution',
                         'graph_node_proxy_max_age_s':1,'dense_provided_max_age_s':0.1,'source_position_error_bound_m':None,
                         'sensor_body_lever_arm_applied':False,'sensor_body_lever_arm_error_m':None,
                         'source_correlation':'wheel_FOG_IMU_odometry_lidar_scan_matching_and_RTK_graph;dense_rows_odometry_interpolated',
                         'floor_identity':None},
            'config_frozen':asdict(CONFIG),'modes':modes,
            'graph_spatial_support':spatial_support(graph,midpoint),
            'provided_reference_window_support':window_support(rows,dense),
            'source_sha256':fingerprints,'input_sha256':{name:v['observed_sha256'] for name,v in acquisition['sources'].items()},
            'sensor_member_sha256':acquisition['selected'][0]['sha256'],'python':platform.python_version(),
            'qualified_relocation':False,'independent_population_false_positive_rate':None,
            'limits':['Robot mixed indoor/outdoor route; not arbitrary-carry pedestrian/device qualification',
                      'Graph node positions are source-correlated time-offset proxies, not source-time sensor truth',
                      'Dense references include odometry interpolation; no independent-truth assumption',
                      'Unknown acquisition timing, calibration, clock/reference/lever-arm error',
                      'Correlated candidate-pair conflicting fraction is not FPR or recall',
                      'No raw source/pose/covariance/sample/coordinate rows serialized'],
            'complete_replay_wall_s':time.monotonic()-started}
    guard()
    for name,digest in fingerprints.items():
        if sha(HERE.parent.parent/name)!=digest:raise RuntimeError('implementation changed during replay')
    if time.monotonic()>deadline:raise TimeoutError('complete300s replay cap exceeded')
    return result


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--cache',type=Path,required=True);parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args();result=run(args.cache)
    args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
    print(json.dumps({'reference_counts':result['reference']['counts'],'wall_s':result['complete_replay_wall_s'],
                      'modes':{k:v['verification_candidates'] for k,v in result['modes'].items()}}))
