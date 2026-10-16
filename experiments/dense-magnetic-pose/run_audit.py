"""Inspect one real BROAD pilot and score explicit unqualified provided-grid pairs."""
import argparse
from dataclasses import asdict
import hashlib
import json
import math
from pathlib import Path
import platform
import sys
import time

from acquire import check_protocols, COMMIT, MEMBER, EXPECTED_SIZE, EXPECTED_BLOB_SHA1
from eligibility import SourceFacts,assess
from provided_grid import generate,score

HERE=Path(__file__).resolve().parent


def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()


def run(cache):
    import h5py
    import numpy as np
    started=time.monotonic();check_protocols()
    path=cache/Path(MEMBER).name
    if path.stat().st_size!=EXPECTED_SIZE:raise ValueError('source size differs')
    content=path.read_bytes()
    if hashlib.sha1(b'blob '+str(len(content)).encode()+b'\0'+content).hexdigest()!=EXPECTED_BLOB_SHA1:
        raise ValueError('pinned author blob differs')
    fingerprints={str(p.relative_to(HERE.parent.parent)):sha(p) for p in
                  [HERE/'run_audit.py',HERE/'provided_grid.py',HERE/'acquire.py',HERE/'eligibility.py',
                   HERE.parent/'magnetic-speed-reversal'/'candidate.py',HERE.parent/'magnetic-revisit'/'detector.py']}
    expected_keys={'imu_acc','imu_gyr','imu_mag','movement','opt_pos','opt_quat'}
    with h5py.File(path,'r') as source:
        if set(source.keys())!=expected_keys:raise ValueError('unexpected author schema; stop')
        schema={name:{'shape':list(source[name].shape),'dtype':str(source[name].dtype)} for name in expected_keys}
        rows=source['imu_mag'].shape[0]
        if rows<=0 or rows>2_000_000 or source['imu_mag'].shape!=(rows,3):raise ValueError('shape/row cap')
        for name in expected_keys:
            if source[name].shape[0]!=rows or source[name].is_virtual:
                raise ValueError('source arrays not one shared materialized grid')
        rate=float(source.attrs['sampling_rate']);info=str(source.attrs['info'])
        if not math.isfinite(rate) or rate<=0 or 'imu_mag' not in info or 'opt_pos' not in info or ('µT' not in info and 'μT' not in info):
            raise ValueError('author unit/grid contract missing')
        if any(term in info.lower() for term in ('non-commercial','noncommercial','commercial use prohibited')):
            raise ValueError('internal notice contradicts dataset grant')
        magnetic=source['imu_mag'][...]
    nominal_duration=(rows-1)/rate;midpoint=nominal_duration/2
    input_rows=[(i,math.hypot(*map(float,row))) for i,row in enumerate(magnetic)]
    modes={}
    # Generation boundaries receive magnetic observations and nominal grid only.
    for mode in ('frozen_first_half','continually_learning_diagnostic'):
        if time.monotonic()-started>120:raise TimeoutError('predeclared complete replay budget')
        pairs,diagnostic=generate(input_rows,rate,midpoint,mode,deadline_monotonic=started+120)
        modes[mode]={'pairs':pairs,'diagnostic':diagnostic}
    # Independent optical/movement data enters only after every mode is generated.
    with h5py.File(path,'r') as source:
        position=source['opt_pos'][...];movement=source['movement'][...]
        quat=source['opt_quat'][...]
    valid=np.isfinite(position).all(axis=1);valid_position=position[valid]
    if len(valid_position):
        span=np.ptp(valid_position,axis=0)
        diameter_bound=float(np.linalg.norm(span))
        max_excursion=float(np.max(np.linalg.norm(valid_position-valid_position[0],axis=1)))
    else:diameter_bound=max_excursion=None
    for output in modes.values():
        output['scoring']=score(output.pop('pairs'),position,rate)
    facts=SourceFacts(True,'CC-BY-4.0',False,True,True,True,True,False,False)
    result={'evidence_class':'actual_author_resampled_grid_unqualified_magnetic_recurrence_pilot',
            'source':{'repository':'dlaidig/broad','commit':COMMIT,'member':MEMBER,
                      'bytes':len(content),'sha256':hashlib.sha256(content).hexdigest(),
                      'publisher_git_blob_sha1_verified':EXPECTED_BLOB_SHA1,'dataset_license':'CC-BY-4.0',
                      'attribution':'Laidig, Caruso, Cereatti, Seel. BROAD. Data2021. DOI10.3390/data6070072',
                      'native_acquisition_timestamps':None,'receipt_timestamps':None,
                      'calibration_state':'unknown','sampling_clock':'author_resampled_nominal_index',
                      'synchronization_error_s':None,'reference_position':'Optitrack rigid-body optical reference, provided grid',
                      'sensor_to_marker_lever_arm':'unreported_not_assumed_zero',
                      'orientation_alignment':'author alignment uses IMU/optical and magnetic heading; no attitude consumed here',
                      'data_notice_attribute_sha256':hashlib.sha256(info.encode()).hexdigest(),
                      'additional_internal_rights_notice_found':False},
            'eligibility':assess(facts),'source_facts':asdict(facts),
            'schema':schema,'nominal_sampling_rate_hz':rate,'rows':rows,'nominal_duration_s':nominal_duration,
            'split':{'basis':'nominal_time_midpoint','midpoint_s':midpoint,'selection':'lexicographic_first_pilot_no_official_split'},
            'data_quality':{'magnetic_finite_rows':int(np.isfinite(magnetic).all(axis=1).sum()),
                            'optical_position_finite_rows':int(valid.sum()),'optical_position_nonfinite_rows':int((~valid).sum()),
                            'optical_quaternion_finite_rows':int(np.isfinite(quat).all(axis=1).sum()),
                            'source_movement_rows_diagnostic_only':int(movement.sum()),
                            'reference_missing_rows_policy':'unknown_no_interpolation_or_backfill'},
            'spatial_support':{'maximum_excursion_from_first_finite_reference_m':max_excursion,
                               'axis_aligned_spatial_diameter_upper_bound_m':diameter_bound,
                               'finite_reference_distant_ge8m_negative_support':'none_possible_within_diameter_bound' if diameter_bound is not None and diameter_bound<8 else 'not_established',
                               'finite_reference_distant_ge8m_pair_support_upper_bound':0 if diameter_bound is not None and diameter_bound<8 else None,
                               'interpretation':'no false-positive-rate qualification without distant negatives'},
            'modes':modes,'runtime_wall_s':time.monotonic()-started,'python':platform.python_version(),
            'h5py':h5py.__version__,'numpy':np.__version__,'source_sha256':fingerprints,
            'limits':['Strict native clock/calibration eligibility remains false/unknown',
                      'Provided optical grid was resampled upstream; raw timing error unavailable',
                      'No device carry, floor identity, calibration or field relocation qualification',
                      'One small rotation pilot can lack distant-place negatives; zero is not an FPR claim',
                      'No raw positions, magnetic traces or reference rows are serialized']}
    if time.monotonic()-started>120:raise TimeoutError('complete audit wall budget exceeded')
    check_protocols()
    for name,digest in fingerprints.items():
        if sha(HERE.parent.parent/name)!=digest:raise RuntimeError('source changed during audit')
    if sha(path)!=result['source']['sha256']:raise RuntimeError('data changed during audit')
    return result


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache',type=Path,required=True);parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args();result=run(args.cache)
    args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
    print(json.dumps({'rows':result['rows'],'strict_qualified':result['eligibility']['strict_qualified'],
                      'modes':{name:value['scoring'] for name,value in result['modes'].items()}}))
