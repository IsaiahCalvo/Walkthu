"""MIT. Explicit failed-UI numerical admission; actual target poses only."""
import collections
import hashlib
import importlib.util
import json
from pathlib import Path
BASE=Path(__file__).resolve().parent

def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
parent=module('unchanged_rolling_adapter',BASE.parent/'score.py')
direction=module('unchanged_displacement_chord',BASE.parent/'direction/assess_direction.py')
math=parent.math
FRONT='fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9'
PROFILE={'width':320,'height':240,'pixels':'uint16-float64-INTER_AREA-then-floor-div256-gray8;frontend-gray8-times256','calibration_sha256':'974a5e0d2ea9d47e7481b11a1026bea8de62bea36721d402744bf78eb02a3b59','config_sha256':'ede9b2987b8962877a7b3447964b23fe00a353d6eec61e9f47869a36c5794de9'}

def admit_failed_diagnostic(receipt,outer):
    if receipt['status']!='failed'or receipt['exit_code']!=1 or receipt['action']!='browser'or receipt['pre_guard_passed']is not True or receipt['post_guard_passed']is not True or receipt['remaining_owned']!=[]or receipt['group_absent']is not True or receipt['nativeQualified']is not False or receipt['numericalParity']!='failed':raise ValueError('failed-runtime-integrity-admission')
    if outer['status']!='failed'or outer['exit_code']!=1 or outer['group_absent']is not True or outer['adopted_cleanup']['remaining_owned_children']!=[]or type(outer['complete_process_wall_s'])not in(int,float)or not 0<=outer['complete_process_wall_s']<=600:raise ValueError('actual-terminal-cleanup-admission')
    b=receipt['browser']
    if b['status']!='failed'or b['completed']!=305 or b['unknown']!=0 or b['expectedTransactions']!=305 or b['numericalParity']!='failed'or b['causalPrefix']['passed']is not True or b['causalPrefix']['exact']!=101 or set(b['cases'])!={'nominal','prefix','empty','frozen'}:raise ValueError('complete305/4-integrity-admission')
    for name,count in [('nominal',201),('prefix',101),('empty',1),('frozen',2)]:
        c=b['cases'][name]
        if c['expected']!=count or c['completed']!=count or c['missing']!=0 or c['strictLocalCleanup']is not True or c['browserClosed']is not True or c['shutdown']['workerTerminated']is not True or c['shutdown']['pending']is not False or c.get('pageErrors')!=[]or c['shutdown'].get('error'):raise ValueError('case-integrity-admission')
        if name in('nominal','prefix'):
            if c['status']!='failed'or c.get('error')!='unchanged-ui-heartbeat-gate'or c['emitted']!=count or c['sourceRejected']!=0 or c['candidates']!=count-33:raise ValueError('only-explicit-ui-failure-admitted')
        elif c['status']!='passed'or c['sourceRejected']!=1 or c['candidates']!=0:raise ValueError('negative-controls-required')
    return {'scope':'complete integrity-checked numerical outputs from explicitly FAILED UI runtime','whole_runtime_status':'failed','native_affine_parity':'failed','reclassified_as_runtime_pass':False,'hardware_or_live_qualification':False}

def processing(rows,profile,expected=201):
    if len(rows)!=expected:raise ValueError('complete-input-timeline')
    normalized=[];last=-1;last_imu=-1;ordinal=-1
    for index,row in enumerate(rows):
        v=row['input'];t=math.ns(v['source_ns']);available=math.ns(v['available_source_ns'])
        if type(v['source_camera_index'])is not int or v['source_camera_index']!=index or t<=last or available<=t:raise ValueError('source-clock-lineage')
        if any(k in v and v[k]!=expected_value for k,expected_value in [('width',320),('height',240),('bytes',76800)]):raise ValueError('pixel-profile-lineage')
        for key in('source_image_sha256','transformed_pixels_sha256'):
            if type(v[key])is not str or len(v[key])!=64 or any(c not in'0123456789abcdef'for c in v[key]):raise ValueError('pixel-hash-lineage')
        if type(v['imu'])is not list or not 1<=len(v['imu'])<=32:raise ValueError('raw-imu-lineage')
        for sample in v['imu']:
            stamp=math.ns(sample['source_ns'])
            if stamp<=last_imu or type(sample['source_csv_ordinal'])is not int or sample['source_csv_ordinal']!=ordinal+1 or sample['accel_unit']!='m/s2'or sample['gyro_unit']!='rad/s'or sample['source_vector_frame']!='TUMVI-author-corrected-IMU-coordinate-frame':raise ValueError('raw-imu-lineage')
            math.vector(sample['accel'],3);math.vector(sample['gyro'],3);last_imu=stamp;ordinal=sample['source_csv_ordinal']
        if last_imu!=available:raise ValueError('actual-input-watermark-lineage')
        normalized.append({key:v[key]for key in('source_ns','source_camera_index','source_image_sha256','transformed_pixels_sha256','imu','available_source_ns')});last=t
    encoded=json.dumps({'profile':profile,'inputs':normalized},sort_keys=True,separators=(',',':'),allow_nan=False).encode()
    return {'queries':len(rows),'profile':profile,'processing_input_sha256':hashlib.sha256(encoded).hexdigest(),'pixel_identity_basis':'producer-checked transformed pixel byte hashes; no image bytes reopened','IMU_identity_basis':'all exact raw timestamps/ordinals/vectors/units/frames and actual available watermark'}

def comparison_gate(digests):
    equal=all(v['processing_input_sha256']==digests['target168']['processing_input_sha256']for v in digests.values())
    return {'status':'supported-identical-processing-inputs'if equal else'unsupported-processing-input-mismatch','all_three_exact_processing_inputs_equal':equal,'digests':digests,'affine_or_pose_parity_inferred':False,'strict_native_affine_parity':'failed'}

def validate_watermarks(rows):
    for row in rows:
        out=row['output']
        if out is None:continue
        target=math.ns(row['input']['source_ns']);available=math.ns(row['input']['available_source_ns']);consumed=math.ns(out['consumed_imu_ns'])
        if not target<=consumed<=min(available,target+10_000_000)or math.ns(out['maximum_consumed_imu_gap_ns'])>20_000_000:raise ValueError('actual-consumed-source-lineage')

def direction_scores(rows,parsed,truth,eligible_comparison):
    records={k:direction.assess_rows(v,'raw',parsed[k],truth,parent)for k,v in rows.items()}
    result={'all201':{k:direction.aggregate(v,parent,0,200)for k,v in records.items()},'lookback_ms':500,'minimum_estimated_and_reference_chord_mm':50,'walking_heading':None,'phone_yaw_used':False,'causal_reference_gate':False,'comparison_status':eligible_comparison}
    if eligible_comparison:
        def common(keys):
            indices=set.intersection(*(set(r['index']for r in records[k]if'angle_error_deg'in r)for k in keys))
            return {'queries_denominator':201,'common_scored_chords':len(indices),'selection':'entire exact shared scorable-index intersection, no angle selection','error_deg':{k:math.statistics([r['angle_error_deg']for r in records[k]if r['index']in indices])for k in keys}}
        result['common_all_three']=common(tuple(records));result['common_target_native']=common(('target168','native168'))
    return result
