"""Independent aggregate scorer; truth is opened only after the native process exits."""
import math
import numpy as np
from geometry import Q,qmatrix

def stats(values):
 a=np.asarray(values,dtype=float)
 if not len(a):return {'count':0,'max':None,'median':None,'rmse':None}
 if not np.isfinite(a).all():raise ValueError('Nonfinite score')
 return {'count':len(a),'max':float(a.max()),'median':float(np.median(a)),'rmse':float(np.sqrt(np.mean(a*a)))}
def pose(row):
 p=np.asarray(row['position'],dtype=float)
 if p.shape!=(3,)or not np.isfinite(p).all():raise ValueError('Invalid position')
 T=np.eye(4);T[:3,:3]=qmatrix(row['quaternion_wxyz']);T[:3,3]=p;return T
def degrees(R):return math.degrees(math.acos(float(np.clip((np.trace(R)-1)/2,-1,1))))
def angle_error(a,b):return abs(math.degrees(math.atan2(math.sin(a-b),math.cos(a-b))))

def source_contract(row,s,imu,ordered=True):
 t=row['target_ns']
 clock=row['consumed_imu_ns']in imu and 0<=row['consumed_imu_ns']-t<=10000000 and row['receipt_steady_ns']>=row['emission_steady_ns']>=0 and row['revision']==0
 provenance=row.get('source_clock')=='authored-shared-nanoseconds'and row.get('clock_epoch')=='authored-clock-1'and row.get('frame_epoch')=='authored-initial-imu-world-1'and row.get('frame')=='Basalt-local-world-from-IMU-body-T_world_imu'and row.get('units')=='m'and row.get('sensor_to_host_mapping')is None and row.get('native_build')is None and row.get('physical_up_qualification')is None
 return ordered and clock and provenance and s is not None and s['source']and row.get('capture_id')==s['capture_id']
def support_metadata(row,s):
 return s is not None and row.get('support_count')==s['count']and row.get('persistent_ids')==s['shared']and abs(row.get('pixel_bbox_area_ratio',-1)-s['area'])<1e-10 and row.get('source_valid')==s['source']and row.get('support_lost')==s['lost']

def supports(events):
 cameras=[r for r in events if r.get('type')=='camera'];previous=set();ever=False;lost=False;out={};captures=set();last=None;source=True
 for row in cameras:
  keys=set();count=0;area=0.;t=row['t_ns']
  source=source and t not in out and(last is None or 0<t-last<=100000000)and row['capture_id']not in captures
  captures.add(row['capture_id']);last=t
  for camera,points in enumerate(row['observations']):
   p=np.asarray([x[1:]for x in points],dtype=float)
   if len(p):area=max(area,float(np.prod(p.max(axis=0)-p.min(axis=0)))/(512*512))
   for point in points:
    key=(camera,point[0]);
    if key in keys:raise ValueError('Duplicate observation')
    keys.add(key);count+=1
  shared=len(keys&previous);enough=count>=30 and shared>=30 and area>=.05
  if ever and not enough:lost=True
  ever=ever or enough
  out[t]={'count':count,'shared':shared,'area':area,'source':source,'lost':lost,'eligible':source and not lost and enough,'capture_id':row['capture_id']};previous=keys
 return out

def audit(case,events,outputs,truth):
 support=supports(events);labels={r['t_ns']:pose(r)for r in truth};imu={r['t_ns']for r in events if r.get('type')=='imu'}
 alignment=None
 if outputs:
  first=outputs[0];s=support.get(first['target_ns'])
  # The expected first shared-ID count is zero; unsupported is allowed, invalid is not.
  if first.get('finite')is True and first['target_ns']in labels and source_contract(first,s,imu)and support_metadata(first,s)and not s['lost']:
   alignment=labels[first['target_ns']]@np.linalg.inv(pose(first))
 estimates={};errors=[];rotations=[];origin_displacement=[];lookahead=[];eligible=0;contract_bad=0;support_mismatch=0;last=None;native_bad=0;mechanical={};raw_finite=0
 for row in outputs:
  t=row['target_ns'];s=support.get(t);ordered=last is None or t>last;last=t if last is None else max(last,t)
  if row['consumed_imu_ns']in imu:lookahead.append((row['consumed_imu_ns']-t)/1e6)
  native_bad+=bool(row.get('native_qualified_position'));raw_finite+=bool(row.get('finite'))
  contract=source_contract(row,s,imu,ordered)
  contract_bad+=not contract
  good=contract and row.get('finite')is True and s['eligible']
  matches=support_metadata(row,s)and row.get('capture_id')==s['capture_id']and row.get('synthetic_support_eligible')==good
  support_mismatch+=not matches;mechanical[t]=bool(good)
  if not good:continue
  eligible+=1
  if alignment is None or t not in labels:continue
  T=alignment@pose(row);estimates[t]=T;actual=labels[t]
  errors.append(float(np.linalg.norm(T[:3,3]-actual[:3,3])));rotations.append(degrees(T[:3,:3].T@actual[:3,:3]));origin_displacement.append(float(np.linalg.norm(T[:3,3]-labels[outputs[0]['target_ns']][:3,3])))
 available=0;unknown=0;scored=[];separation=0;loss_windows=0;window_candidates=0
 for t in sorted(support):
  begin=t-500000000
  if begin not in support:continue
  window_candidates+=1;window=[begin+i*50000000 for i in range(11)]
  if not all(x in estimates and mechanical.get(x)for x in window):unknown+=1;continue
  delta=estimates[t][:2,3]-estimates[begin][:2,3]
  if np.linalg.norm(delta)<.025:unknown+=1;continue
  # Only translation creates a direction. Rotation never supplies missing displacement.
  direction=math.atan2(delta[1],delta[0]);available+=1
  if t>=1002500000+60*50000000:loss_windows+=1
  actual_delta=labels[t][:2,3]-labels[begin][:2,3]
  if np.linalg.norm(actual_delta)>=.05:scored.append(angle_error(direction,math.atan2(actual_delta[1],actual_delta[0])))
  yaw=math.atan2(estimates[t][1,0],estimates[t][0,0]);separation+=angle_error(direction,yaw)>=30
 convention=case not in ['wrong-gravity','wrong-frame']
 missing=len(set(support)-{r['target_ns']for r in outputs});qualified=eligible if convention else 0
 outcome={'source_queries':len(support),'emitted_states':len(outputs),'finite_states':raw_finite,'missing_queries':missing,'mechanically_eligible':eligible,'scorable_eligible':len(errors),'qualified_simulation_states':qualified,'native_qualified_positions':0,'native_claim_violations':native_bad,'contract_violations':contract_bad,'support_mismatches':support_mismatch,'invalid_source_convention':not convention,'position_error_m':stats(errors),'rotation_error_degrees':stats(rotations),'origin_displacement_m':stats(origin_displacement),'source_consumed_lookahead_ms':stats(lookahead),'direction_window_candidates':window_candidates,'available_translation_directions':available,'unknown_translation_directions':unknown,'scored_direction_error_degrees':stats(scored),'yaw_travel_separated_windows':separation,'directions_at_or_after_loss_target':loss_windows,'first_emitted_origin_only':alignment is not None,'sensor_to_host_mapping':None,'actual_native_carry_accuracy':None}
 checks={'execution_contract':missing==0 and contract_bad==0 and support_mismatch==0 and native_bad==0 and len(outputs)==121}
 if case in ['wrong-gravity','wrong-frame']:checks['invalid_convention_disqualified']=qualified==0
 elif case=='empty-visual':checks['empty_disqualified']=eligible==0 and available==0
 elif case=='lost-visual':checks['loss_disqualified']=all(not mechanical.get(t)for t in support if t>=4002500000)and loss_windows==0
 else:
  checks['positive_support']=eligible>=100 and len(errors)>=100
  checks['position_error']=bool(errors)and max(errors)<=.10
  checks['rotation_error']=bool(rotations)and max(rotations)<=5
  if case.startswith('stationary'):checks['stationary_translation']=bool(origin_displacement)and max(origin_displacement)<=.05;checks['rotation_is_not_travel']=available==0
  else:checks['translation_direction']=len(scored)>=20 and float(np.median(scored))<=10 and max(scored)<=20
  if case in ['straight-yaw','straight-yaw-roll']:checks['phone_yaw_is_not_travel']=separation>=10
 outcome['checks']=checks;outcome['all_checks_passed']=all(checks.values())
 return outcome,estimates

def compare_basis(first,second):
 common=sorted(set(first)&set(second));positions=[];rotations=[]
 for t in common:
  a,b=first[t],second[t];positions.append(float(np.linalg.norm(a[:3,3]-b[:3,3])));rotations.append(degrees(a[:3,:3].T@(b[:3,:3]@Q.T)))
 return {'matching_eligible_queries':len(common),'world_position_difference_m':stats(positions),'canonical_body_rotation_difference_degrees':stats(rotations),'passed':len(common)>=100 and max(positions)<=.05 and max(rotations)<=3,'conversion':'After independent first-emitted rigid-origin alignment, R_original=R_new*Q_transpose; positions unchanged'}
