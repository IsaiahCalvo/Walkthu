"""Independent first-origin-only scorer and aggregate audit; never candidate input."""
import math
import numpy as np


def statistics(values):
 a=np.asarray(values,dtype=float)
 if not len(a):return {'count':0,'rmse':None,'median':None,'max':None,'last':None}
 if not np.isfinite(a).all():raise ValueError('Nonfinite metric')
 return {'count':len(a),'rmse':float(np.sqrt(np.mean(a*a))),'median':float(np.median(a)),'max':float(a.max()),'last':float(a[-1])}


def pose(row):
 p=np.asarray(row['position'],dtype=float);q=np.asarray(row['quaternion_wxyz'],dtype=float)
 if p.shape!=(3,)or q.shape!=(4,)or not np.isfinite(p).all()or not np.isfinite(q).all():raise ValueError('Invalid pose')
 norm=np.linalg.norm(q)
 if abs(norm-1)>.01:raise ValueError('Invalid quaternion')
 w,x,y,z=q/norm
 R=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],
             [2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],
             [2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
 T=np.eye(4);T[:3,:3]=R;T[:3,3]=p;return T


def audit(outputs,truth,source_queries=121):
 labels={int(row['t_ns']):pose(row)for row in truth}
 origin=outputs[0]if outputs and outputs[0].get('finite')and outputs[0].get('position')is not None else None
 alignment=None
 if origin is not None and int(origin['target_ns'])in labels:alignment=labels[int(origin['target_ns'])]@np.linalg.inv(pose(origin))
 errors=[];rotations=[];steps=[];lookahead=[];queue=[];previous=None;unscorable=0;invalid_clock=0;revisions=0;eligible=0
 targets=[];contract_violations=0;reported_eligible=0;last_target=None
 for row in outputs:
  target=int(row['target_ns']);targets.append(target)
  ordered=last_target is None or target>last_target
  last_target=target if last_target is None else max(last_target,target)
  if row['consumed_imu_ns']>=target:lookahead.append((row['consumed_imu_ns']-target)/1e6)
  else:invalid_clock+=1
  if row['receipt_steady_ns']>=row['emission_steady_ns']>=0:queue.append((row['receipt_steady_ns']-row['emission_steady_ns'])/1e6)
  else:invalid_clock+=1
  revisions+=row['revision']!=0
  if row.get('native_qualified_position'):raise ValueError('Authored fixture cannot qualify a native position')
  reported_eligible+=bool(row.get('synthetic_support_eligible'))
  contract=ordered and bool(row.get('finite')) and row['consumed_imu_ns']>=target and row['consumed_imu_ns']-target<=10000000 and row['receipt_steady_ns']>=row['emission_steady_ns']>=0 and row['revision']==0
  if row.get('synthetic_support_eligible')and not contract:contract_violations+=1
  if not row.get('synthetic_support_eligible')or not contract:
   previous=None;continue
  eligible+=1
  if alignment is None or target not in labels:unscorable+=1;previous=None;continue
  estimate=alignment@pose(row);actual=labels[target]
  errors.append(float(np.linalg.norm(estimate[:3,3]-actual[:3,3])))
  rotations.append(math.degrees(math.acos(float(np.clip((np.trace(estimate[:3,:3].T@actual[:3,:3])-1)/2,-1,1)))))
  if previous is not None:steps.append(float(np.linalg.norm((estimate[:3,3]-previous[0])-(actual[:3,3]-previous[1]))))
  previous=(estimate[:3,3],actual[:3,3])
 return {'source_camera_queries':source_queries,'emitted_states':len(outputs),'finite_states':sum(bool(r.get('finite'))for r in outputs),
         'missing_output_queries':max(0,source_queries-len(set(targets))),
         'synthetic_support_eligible':eligible,'reported_support_eligible':reported_eligible,'output_contract_violations':contract_violations,'support_identity_convention':'camera-index-and-landmark-id-observation-keys-stereo-may-count-one-landmark-twice','unsupported_outputs':len(outputs)-eligible,
         'native_qualified_positions':0,'unscorable_eligible':unscorable,'eligible_translation_error_m':statistics(errors),
         'eligible_rotation_error_degrees':statistics(rotations),'eligible_consecutive_step_error_m':statistics(steps),
         'consumed_imu_lookahead_source_ms':statistics(lookahead),'same_host_emission_to_receipt_ms':statistics(queue),
         'invalid_clock_outputs':invalid_clock,'revised_targets':revisions,
         'target_order_strict':all(a<b for a,b in zip(targets,targets[1:])),
         'first_origin_anchor_available':alignment is not None,
         'alignment':'first-emitted-origin-only-no-trajectory-fit-scale-or-endpoint',
         'sensor_to_host_mapping':None,'actual_native_phone_position_accuracy':None}
