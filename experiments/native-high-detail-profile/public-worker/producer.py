"""MIT. Fixed rate selections, exact provided ns/first-later IMU; one ACK/frame."""
import os
for key in ['OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','NUMEXPR_NUM_THREADS','OPENCV_FOR_THREADS_NUM']:os.environ[key]='1'
import csv,hashlib,importlib.util,json,struct,sys
from pathlib import Path
H=Path(__file__).resolve().parent
COUNTS={'nominal':201,'prefix':101,'empty':1,'frozen':2};STEPS={'source20Hz':1,'authored10Hz':2}
def load(name,path):
 spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def transform(image):
 import numpy as np
 if image is None or image.dtype!=np.uint16 or image.shape!=(512,512):raise ValueError('exact-source512uint16')
 indices=(2*np.arange(480,dtype=np.int64)+1)*512//960
 return(image[np.ix_(indices,indices)]//256).astype(np.uint8)
def produce(rate,case,planfile):
 if rate not in STEPS or case not in COUNTS:raise ValueError('fixed-case-rate')
 plan=json.loads(Path(planfile).read_text());data=Path(plan['dataRoot']);inputs=plan['producerInputs'];profiles=load('exact_profile_parser',Path(inputs['profileParser']['path']));observed=load('exact_firstlater_parser',Path(inputs['imuParser']['path']))
 import cv2
 cv2.setNumThreads(1);step=STEPS[rate];rows=profiles.camera_rows(data/'mav0/cam0/data.csv',(COUNTS[case]-1)*step+1)[::step];first=None
 with(data/'mav0/imu0/data.csv').open()as source:
  raw=csv.reader(line for line in source if line.strip()and not line.startswith('#'))
  for ordinal,(camera,records)in enumerate(observed.paired_batches(rows,raw)):
   file=data/'mav0/cam0/data'/camera['filename'];before=hashlib.sha256(file.read_bytes()).hexdigest()
   if before!=plan['sourceImages'][camera['source_camera_index']]['sha256']:raise ValueError('exact-frozen-source-image')
   pixels=transform(cv2.imread(str(file),cv2.IMREAD_UNCHANGED))
   if hashlib.sha256(file.read_bytes()).hexdigest()!=before:raise ValueError('source-image-changed')
   if case=='empty':pixels.fill(0)
   if case=='frozen':
    if first is None:first=pixels.copy()
    pixels=first
   pairs=[]
   for i in range(0,len(records),2):
    a,g=records[i:i+2]
    if a['signal']!='acceleration'or g['signal']!='gyroscope'or a['sourceClock']!=g['sourceClock']:raise ValueError('exact-source-pair')
    pairs.append({'source_ns':a['sourceClock']['value'],'accel':a['vector'],'gyro':g['vector'],'source_csv_ordinal':a['ordinal']//2,'accel_unit':'m/s2','gyro_unit':'rad/s','source_vector_frame':'TUMVI-author-corrected-IMU-coordinate-frame'})
   if len(records)>64 or len(pairs)>32:raise ValueError('raw64-no-drop-no-truncation')
   body=pixels.tobytes();header={k:camera[k]for k in ['source_ns','source_camera_index']};header.update(input_ordinal=ordinal,rate=rate,width=480,height=480,bytes=len(body),control=case,imu=pairs,raw_imu_records=len(records),available_source_ns=pairs[-1]['source_ns'],source_image_sha256=before,transformed_pixels_sha256=hashlib.sha256(body).hexdigest())
   encoded=json.dumps(header,separators=(',',':'),allow_nan=False).encode()
   if len(encoded)>16384:raise ValueError('header16KiB')
   sys.stdout.buffer.write(struct.pack('<I',len(encoded))+encoded+body);sys.stdout.buffer.flush()
   if sys.stdin.buffer.read(1)!=b'A':raise ValueError('one-packet-durable-ACK-required')
if __name__=='__main__':produce(*sys.argv[1:])
