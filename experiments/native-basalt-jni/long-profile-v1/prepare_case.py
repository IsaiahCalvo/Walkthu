"""MIT. Fixed601-frame existing measured320 profile; no GT, target metrics, estimator or new pairing."""
import argparse,csv,hashlib,importlib.util,json,math,os
from pathlib import Path
for key in ['OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OPENCV_FOR_THREADS_NUM']:os.environ[key]='1'
def digest(b):return hashlib.sha256(b).hexdigest()
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--plan',type=Path,required=True);p.add_argument('--plan-sha256',required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args()
 body=a.plan.read_bytes()
 if digest(body)!=a.plan_sha256:raise ValueError('exact-case-preparation-plan')
 plan=json.loads(body);out=a.output.absolute()
 metadata=Path(plan['preparation_inputs']['path']).read_bytes()
 if digest(metadata)!=plan['preparation_inputs']['sha256']:raise ValueError('exact-external-input-manifest')
 owned=json.loads(metadata)
 if set(owned)!={'dataset_root','profiles_helper','pairing_helper','sealed_models','sealed_model_sha256','dataset_rights','camera_filenames','public_inputs','extra_inputs'}:raise ValueError('exact-input-manifest-schema')
 for key,value in owned['extra_inputs'].items():
  if key in plan['extra_inputs']and plan['extra_inputs'][key]!=value:raise ValueError('conflicting-source-input-pin')
 merged=dict(plan['extra_inputs']);merged.update(owned.pop('extra_inputs'));plan.update(owned);plan['extra_inputs']=merged
 if out.exists()or out.name!='case'or out.parent.parent!=Path('/workspace/scratch/native-basalt-jni-external'):raise ValueError('fresh-owned-case-output')
 for name,v in plan['extra_inputs'].items():
  q=Path(name)
  if str(q.resolve())!=v['realpath']or q.stat().st_size!=v['bytes']or digest(q.read_bytes())!=v['sha256']:raise ValueError('case-source-or-input-drift')
 def load(name,path):
  # The exact helper bytes were verified before any dynamic source import.
  spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
 profiles=load('native_case_existing_profiles',plan['profiles_helper']);observed=load('native_case_existing_pairing',plan['pairing_helper'])
 import cv2
 cv2.setNumThreads(1)
 root=Path(plan['dataset_root']);rows=profiles.camera_rows(root/'mav0/cam0/data.csv',601)
 if [r['filename']for r in rows]!=plan['camera_filenames']:raise ValueError('fixed-first601-source-camera-files')
 # Extract existing sealed model strings unchanged; do not evaluate JS, inspect
 # its historical metric fields or derive new intrinsics in this preparation.
 text=Path(plan['sealed_models']).read_text();tail=text.split('export const files=',1)[1]
 files,end=json.JSONDecoder().raw_decode(tail)
 if tail[end:].strip()!=';'or set(files)!={'calibration.json','config.json'}:raise ValueError('exact-existing-sealed-model-files')
 for name,value in files.items():
  if digest(value.encode())!=plan['sealed_model_sha256'][name]:raise ValueError('sealed-model-byte-identity')
 cal=json.loads(files['calibration.json'])['value0'];k=cal['intrinsics'][0]
 if cal['resolution']!=[[320,240]]or k['camera_type']!='ds'or len(cal['T_imu_cam'])!=1 or any(cal['calib_accel_bias'])or any(cal['calib_gyro_bias']):raise ValueError('existing-declared-public320-model')
 out.mkdir(mode=0o700);(out/'frames').mkdir()
 def write(name,data):
  path=out/name
  with path.open('xb')as f:f.write(data)
  return {'path':str(path),'bytes':len(data),'sha256':digest(data)}
 model={key:write(name,files[name].encode())for key,name in [('calibration','calibration.json'),('config','config.json')]}
 evidence={'schema':'walkthu-native-public320-derivation/v1','source_kind':'public-measured-TUMVI-author-corrected-export','source_clock':'TUMVI-author-common-nanoseconds','clock_epoch':'room1-author-export-1','source_imu_semantics':'one publisher CSV row contains gyro+acceleration under its author timestamp; no interpolation or claim about original physical sensor simultaneity','source_vector_frame':'TUMVI-author-corrected-IMU-coordinate-frame','units':{'accel':'m/s2','gyro':'rad/s'},'image_profile':'existing320x240 INTER_AREA float64 then floor/256 gray8','calibration_profile':'existing sealed DS320x240 pixel-center anisotropic map; existing zero biases avoid applying author correction twice','raw_to_grid':'identity of each existing author-paired CSV row; retain original CSV ordinal/source_ns and per-frame split; last first-strictly-later row supplied only in pump','original_headers':{'camera':'#timestamp [ns],filename','imu':'#timestamp [ns],w_RS_S_x [rad s^-1],w_RS_S_y [rad s^-1],w_RS_S_z [rad s^-1],a_RS_S_x [m s^-2],a_RS_S_y [m s^-2],a_RS_S_z [m s^-2]'},'dataset_rights':plan['dataset_rights'],'input_file_pins':plan['public_inputs'],'raw_rows_read_before_release':False,'GT_read':False,'physical_accuracy':None,'native_qualified':False,'frame_derivations':[]}
 declaration={'schema':'walkthu-native-jni-model-declaration/v1','source_clock':'TUMVI-author-common-nanoseconds','clock_epoch':'room1-author-export-1','frame_epoch':'gnu-public-room1-prefix601-v1','image_processing_identity':'existing-public320-INTER_AREA-gray8-v1','processing_implementation_sha256':plan['extra_inputs'][plan['profiles_helper']]['sha256'],'profile_restart_key':'gnu-public-room1-prefix601-contract-v1','calibration_sha256':model['calibration']['sha256'],'config_sha256':model['config']['sha256'],'source_vector_frame':'TUMVI-author-corrected-IMU-coordinate-frame','accel_unit':'m/s2','gyro_unit':'rad/s'}
 model['declaration']=write('declaration.json',(json.dumps(declaration,separators=(',',':'))+'\n').encode());frames=[]
 with (root/'mav0/imu0/data.csv').open()as f:
  raw=csv.reader(line for line in f if line.strip()and not line.startswith('#'))
  for camera,records in observed.paired_batches(rows,raw):
   image=root/'mav0/cam0/data'/camera['filename'];before=digest(image.read_bytes());pixels=profiles.transform(cv2.imread(str(image),cv2.IMREAD_UNCHANGED),320,240)
   if digest(image.read_bytes())!=before:raise ValueError('source-image-drift-during-decode')
   pairs=[];ordinals=[]
   for at in range(0,len(records),2):
    accel,gyro=records[at:at+2]
    if accel['signal']!='acceleration'or gyro['signal']!='gyroscope'or accel['sourceClock']!=gyro['sourceClock']:raise ValueError('exact-existing-author-paired-record')
    pairs.append([accel['sourceClock']['value'],*accel['vector'],*gyro['vector']]);ordinals.append(accel['ordinal']//2)
   target=observed.ns(camera['source_ns'])
   if not pairs or observed.ns(pairs[-1][0])<=target or any(observed.ns(v[0])>target for v in pairs[:-1])or len(pairs)>128:raise ValueError('exact-first-later-split-no-truncation')
   index=camera['source_camera_index'];gray=write('frames/'+str(index)+'.gray',pixels.tobytes())
   frames.append({'ordinal':index,'source_ns':camera['source_ns'],'capture_id':'public-room1-camera-'+str(index),'source_valid':True,'width':320,'height':240,'row_stride':320,'gray':gray,'paired_grid':pairs[:-1],'pump_batches':[[pairs[-1]]]})
   evidence['frame_derivations'].append({'source_camera_index':index,'source_ns':camera['source_ns'],'source_image':plan['public_inputs'][str(image)],'gray_sha256':gray['sha256'],'source_imu_csv_ordinals':ordinals,'source_imu_ns':[v[0]for v in pairs],'submitted_record_count':len(pairs)-1,'pumped_first_later_record_count':1})
 if len(frames)!=601:raise ValueError('fixed601-frame-denominator')
 derivation=write('derivation.json',(json.dumps(evidence,indent=2)+'\n').encode())
 case={'schema':'walkthu-native-core-case/v1','derivation':{'source_kind':'public-measured-TUMVI-author-corrected-export','clock_basis':'TUMVI-author-common-nanoseconds','raw_to_grid_identity':'author-paired-CSV-row-identity-no-interpolation-v1','evidence':derivation},'model':model,'frames':frames}
 casepin=write('case.json',(json.dumps(case,indent=2,allow_nan=False)+'\n').encode())
 print(json.dumps({'status':'prepared-fixed-public-case-not-estimator-execution','case':casepin,'frames':601,'GT_read':False,'native_qualified':False}))
if __name__=='__main__':main()
