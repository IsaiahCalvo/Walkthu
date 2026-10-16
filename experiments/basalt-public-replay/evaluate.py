"""Independent first-emission-only nearest-past<=20ms GT scorer; after candidate."""
import bisect,csv,importlib.util,math
from pathlib import Path
import numpy as np
_spec=importlib.util.spec_from_file_location('walkthu_authored_scorer',Path(__file__).resolve().parent.parent/'basalt-runtime/authored/evaluate.py')
_base=importlib.util.module_from_spec(_spec);_spec.loader.exec_module(_base)
pose=_base.pose;statistics=_base.statistics


def load_truth(path):
 rows=[]
 with Path(path).open()as source:
  for row in csv.reader(line for line in source if line.strip()and not line.startswith('#')):
   if len(row)<8:raise ValueError('Malformed reference')
   record={'t_ns':int(row[0]),'position':[float(v)for v in row[1:4]],'quaternion_wxyz':[float(v)for v in row[4:8]]}
   if record['t_ns']<0 or rows and record['t_ns']<=rows[-1]['t_ns']:raise ValueError('Nonmonotonic reference')
   pose(record);rows.append(record)
 return rows


def metadata_ok(row):
 expected={'source_clock':'TUMVI-export-author-shared-nanoseconds-center-of-image-exposure','clock_epoch':'room1-author-export-1','frame_epoch':'Basalt-source-initial-origin-1','frame':'Basalt-local-world-from-IMU-body-T_world_imu','units':'m'}
 return all(row.get(key)==value for key,value in expected.items())and all(row.get(key)is None for key in ['native_build','native_acquisition_uncertainty_ns','sensor_to_host_mapping','physical_up_qualification'])


def temporal_ok(row,expected):
 target=int(row['target_ns'])
 return target in expected and metadata_ok(row)and row['revision']==0 and target<=int(row['consumed_imu_ns'])<=target+10_000_000 and 0<=int(row['emission_steady_ns'])<=int(row['receipt_steady_ns'])and 0<=int(row['maximum_consumed_imu_gap_ns'])<=20_000_000


def audit(outputs,truth,expected_targets,control='nominal'):
 times=[r['t_ns']for r in truth]
 if any(a>=b for a,b in zip(times,times[1:])):raise ValueError('Nonmonotonic reference')
 matrices=[pose(r)for r in truth]
 def reference(target):
  index=bisect.bisect_right(times,target)-1
  if index<0 or target-times[index]>20_000_000:return None
  return matrices[index],target-times[index]
 expected=set(expected_targets)
 origin=outputs[0]if outputs and outputs[0].get('finite')and outputs[0].get('position')is not None and temporal_ok(outputs[0],expected)and outputs[0].get('source_valid')and not outputs[0].get('support_lost')else None
 first=reference(int(origin['target_ns']))if origin else None
 alignment=first[0]@np.linalg.inv(pose(origin))if first else None
 errors=[];rotations=[];steps=[];lookahead=[];queue=[];reference_lags=[];eligible=0;reported=0;unscorable=0;violations=0;invalid_clock=0;revisions=0;previous=None;last=None;targets=[]
 lost=False
 for row in outputs:
  target=int(row['target_ns']);targets.append(target);ordered=last is None or target>last;last=target if last is None else max(target,last)
  consumed=int(row['consumed_imu_ns']);emitted=int(row['emission_steady_ns']);receipt=int(row['receipt_steady_ns'])
  clock=target<=consumed<=target+10_000_000 and 0<=emitted<=receipt and 0<=int(row['maximum_consumed_imu_gap_ns'])<=20_000_000
  if consumed>=target:lookahead.append((consumed-target)/1e6)
  if 0<=emitted<=receipt:queue.append((receipt-emitted)/1e6)
  if not clock:invalid_clock+=1
  revisions+=row['revision']!=0
  if row.get('native_qualified_position'):raise ValueError('Public replay cannot qualify native positions')
  reported+=bool(row.get('synthetic_support_eligible'))
  base_contract=ordered and temporal_ok(row,expected)and bool(row.get('finite'))and bool(row.get('source_valid'))and not row.get('support_lost')
  if not base_contract:lost=True
  contract=base_contract and not lost and row['current_unique_landmark_ids']>=30 and row['shared_unique_landmark_ids']>=30 and .05<=row['bbox_area_ratio']<=1 and control=='nominal'
  if row.get('synthetic_support_eligible')and not contract:violations+=1
  if not row.get('synthetic_support_eligible')or not contract:previous=None;continue
  eligible+=1;actual=reference(target)
  if alignment is None or actual is None:unscorable+=1;previous=None;continue
  estimate=alignment@pose(row);truth_pose,lag=actual;reference_lags.append(lag/1e6)
  errors.append(float(np.linalg.norm(estimate[:3,3]-truth_pose[:3,3])))
  rotations.append(math.degrees(math.acos(float(np.clip((np.trace(estimate[:3,:3].T@truth_pose[:3,:3])-1)/2,-1,1)))))
  if previous is not None:steps.append(float(np.linalg.norm((estimate[:3,3]-previous[0])-(truth_pose[:3,3]-previous[1]))))
  previous=estimate[:3,3],truth_pose[:3,3]
 return {'selected_source_queries':len(expected_targets),'emitted_states':len(outputs),'finite_states':sum(bool(r.get('finite'))for r in outputs),'missing_output_queries':len(expected-set(targets)),'unexpected_output_queries':len(set(targets)-expected),'diagnostic_supported':eligible,'reported_support_eligible':reported,'unsupported_outputs':len(outputs)-eligible,'unscorable_supported':unscorable,'output_contract_violations':violations,'native_qualified_positions':0,'supported_translation_error_m':statistics(errors),'supported_rotation_error_degrees':statistics(rotations),'supported_consecutive_step_error_m':statistics(steps),'first_origin_anchor_available':alignment is not None,'first_origin_reference_lag_ms':first[1]/1e6 if first else None,'reference_past_association_ms':statistics(reference_lags),'consumed_imu_lookahead_source_ms':statistics(lookahead),'maximum_observed_consumed_imu_gap_ms':max((r['maximum_consumed_imu_gap_ns']/1e6 for r in outputs),default=None),'same_host_emission_to_receipt_ms':statistics(queue),'revised_targets':revisions,'invalid_clock_outputs':invalid_clock,'target_order_strict':all(a<b for a,b in zip(targets,targets[1:])),'native_acquisition_uncertainty_ns':None,'sensor_to_host_mapping':None,'actual_native_phone_accuracy':None,'alignment':'first-emitted-origin-only-no-trajectory-scale-or-endpoint-fit','reference_semantics':'nearest-past-within20ms-no-interpolation-source-time-unchanged'}
