"""Original independent authored input/truth generator; never candidate code."""
import copy,json,math
from pathlib import Path
import numpy as np
from geometry import CASES,G,Q,affine,entry,hat,motion,project,qmatrix,quaternion,raw,transform,unproject
BASE=1000000000

def calibration_for(original,case):
 c=copy.deepcopy(original)
 if case=='co-rotated-basis':
  for name,accel in [('calib_accel_bias',True),('calib_gyro_bias',False)]:
   bias,A=affine(c[name],accel)
   if not np.array_equal(A,np.eye(3)):raise ValueError('Co-rotation requires shipped zero scale matrices')
   c[name][:3]=(Q.T@bias).tolist()
  for name in ['accel_noise_std','gyro_noise_std','accel_bias_std','gyro_bias_std']:
   if len(set(c[name]))!=1:raise ValueError('Co-rotation requires isotropic shipped noise')
  H=np.eye(4);H[:3,:3]=Q.T;c['T_imu_cam']=[entry(H@transform(x))for x in c['T_imu_cam']]
 return c

def landmarks(original):
 points=[]
 for axis in range(3):
  tangents=[i for i in range(3)if i!=axis]
  for sign in [-1,1]:
   for depth in [4.,6.]:
    for iy in range(5):
     for ix in range(7):
      p=np.zeros(3);p[axis]=sign*depth;p[tangents[0]]=.2*(ix-3)*depth;p[tangents[1]]=.2*(iy-2)*depth;points.append(p)
 T=transform(original['T_imu_cam'][0]);return np.asarray(points)@T[:3,:3].T+T[:3,3]

def guards(original):
 maxima=dict(derivative=0.,force=0.,affine=0.,rotation=0.,camera_closure=0.,projection=0.,bearing=0.,co_rotated_camera=0.)
 violations={case:0. for case in ['wrong-gravity','wrong-frame']}
 for case in CASES:
  c=calibration_for(original,case)
  for t in [0.,.5,1.1,1.7,2.5,3.5,4.7,5.9]:
   R,p,v,a,w,f=motion(case,t);h=1e-5
   orth=max(np.max(np.abs(R.T@R-np.eye(3))),abs(np.linalg.det(R)-1),np.max(np.abs(qmatrix(quaternion(R))-R)));maxima['rotation']=max(maxima['rotation'],float(orth))
   before,after=motion(case,t-h),motion(case,t+h)
   derivative=max(np.max(np.abs((after[0]-before[0])/(2*h)-R@hat(w))),np.max(np.abs((after[1]-before[1])/(2*h)-v)),np.max(np.abs((after[2]-before[2])/(2*h)-a)));maxima['derivative']=max(maxima['derivative'],float(derivative))
   error=float(np.max(np.abs(R@f+G-a)))
   if case in violations:violations[case]=max(violations[case],error)
   else:maxima['force']=max(maxima['force'],error)
   for name,desired,accel in [('calib_accel_bias',f,True),('calib_gyro_bias',w,False)]:
    b,A=affine(c[name],accel);maxima['affine']=max(maxima['affine'],float(np.max(np.abs(A@raw(c[name],desired,accel)-b-desired))))
   for i,e in enumerate(c['T_imu_cam']):
    E=transform(e);C=R@E[:3,:3];center=p+R@E[:3,3];points=landmarks(original);local=(points-center)@C
    maxima['camera_closure']=max(maxima['camera_closure'],float(np.max(np.abs(local@C.T+center-points))))
    pixels,valid=project(local,c['intrinsics'][i]['intrinsics']);valid&=(pixels[:,0]>=12)&(pixels[:,1]>=12)&(pixels[:,0]<500)&(pixels[:,1]<500)
    if valid.any():
     ray=unproject(pixels[valid],c['intrinsics'][i]['intrinsics']);roundtrip,ok=project(ray,c['intrinsics'][i]['intrinsics']);
     if not ok.all():raise ValueError('Unproject domain')
     maxima['projection']=max(maxima['projection'],float(np.max(np.abs(roundtrip-pixels[valid]))));maxima['bearing']=max(maxima['bearing'],float(np.max(np.abs(ray-local[valid]/np.linalg.norm(local[valid],axis=1)[:,None]))))
    if case=='co-rotated-basis':
     base=motion('straight-yaw-roll',t);E0=transform(original['T_imu_cam'][i]);maxima['co_rotated_camera']=max(maxima['co_rotated_camera'],float(np.max(np.abs(C-base[0]@E0[:3,:3]))),float(np.max(np.abs(center-base[1]-base[0]@E0[:3,3]))))
 thresholds={'derivative':1e-6,'force':1e-9,'affine':1e-10,'rotation':1e-10,'camera_closure':1e-10,'projection':1e-7,'bearing':1e-9,'co_rotated_camera':1e-9}
 if any(maxima[k]>thresholds[k]for k in thresholds)or any(v<=1 for v in violations.values()):raise ValueError('Authored generator guard failed '+json.dumps({'maxima':maxima,'violations':violations}))
 return {'maxima':maxima,'thresholds':thresholds,'negative_force_convention_violation_mps2':violations,'passed':True}

def generate(original,case,directory):
 directory=Path(directory);c=calibration_for(original,case);points=landmarks(original);events=[];truth=[];min_count=10**9;total=0
 for i in range(1202):
  ns=BASE+i*5000000;R,p,v,a,w,f=motion(case,(ns-BASE)*1e-9)
  events.append({'type':'imu','t_ns':ns,'accel':raw(c['calib_accel_bias'],f,True).tolist(),'gyro':raw(c['calib_gyro_bias'],w,False).tolist()})
 for i in range(121):
  ns=BASE+2500000+i*50000000;R,p,*_=motion(case,(ns-BASE)*1e-9);observations=[]
  for camera,e in enumerate(c['T_imu_cam']):
   E=transform(e);C=R@E[:3,:3];center=p+R@E[:3,3];local=(points-center)@C;pixels,valid=project(local,c['intrinsics'][camera]['intrinsics']);width,height=c['resolution'][camera];valid&=(pixels[:,0]>=12)&(pixels[:,1]>=12)&(pixels[:,0]<width-12)&(pixels[:,1]<height-12)
   active=case!='empty-visual'and not(case=='lost-visual'and i>=60);observations.append([[int(idx),float(pixels[idx,0]),float(pixels[idx,1])]for idx in np.flatnonzero(valid)]if active else [])
  count=sum(map(len,observations));min_count=min(min_count,count);total+=count
  events.append({'type':'camera','t_ns':ns,'capture_id':case+'-camera-'+str(i),'observations':observations})
  truth.append({'t_ns':ns,'position':p.tolist(),'quaternion_wxyz':quaternion(R).tolist()})
 metadata={'type':'metadata','mode':'stereo','source_clock':'authored-shared-nanoseconds','clock_epoch':'authored-clock-1','frame_epoch':'authored-initial-imu-world-1','metric_units':'m','qualification':'authored-simulation-only','native_build':None,'sensor_to_host_mapping':None}
 for name,rows in [('events',[metadata]+sorted(events,key=lambda r:r['t_ns'])),('truth',truth)]:
  with (directory/(name+'.jsonl')).open('x')as stream:
   for row in rows:stream.write(json.dumps(row,separators=(',',':'),allow_nan=False)+'\n')
 (directory/'calibration.json').write_text(json.dumps({'value0':c},allow_nan=False)+'\n')
 return {'imu_events':1202,'camera_events':121,'landmarks':len(points),'minimum_observations':min_count,'total_observations':total,'known_source_convention_valid':case not in ['wrong-gravity','wrong-frame'],'truth_supplied_to_candidate':False}

if __name__=='__main__':
 import argparse
 parser=argparse.ArgumentParser();parser.add_argument('--calibration',required=True);parser.add_argument('--case',required=True,choices=CASES);parser.add_argument('--output',required=True);args=parser.parse_args()
 original=json.loads(Path(args.calibration).read_text())['value0'];print(json.dumps(generate(original,args.case,args.output),allow_nan=False))
