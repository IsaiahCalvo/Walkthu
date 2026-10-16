"""MIT exact native floor raster vs provided reference; same chronological cameras/raw author IMU."""
import os
for key in ['OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','NUMEXPR_NUM_THREADS','OPENCV_FOR_THREADS_NUM']:os.environ[key]='1'
import csv,hashlib,importlib.util,json,struct,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
DATA=Path('/workspace/scratch/basalt-public-replay-external/room1-extracted/dataset-room1_512_16')
COUNTS={'nominal':201,'prefix':101,'empty':1,'frozen':2}
PROFILES={'reference320':(320,240),'tracking240':(240,240),'diagnostic120':(120,120)}
def load(name,path):
 spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m

def native_grid(width,height,crop,max_width,max_height):
 if type(width)is not int or type(height)is not int or not 1<=width<=8192 or not 1<=height<=8192 or len(crop)!=4 or any(type(v)is not int for v in crop):raise ValueError('source-geometry')
 left,top,right,bottom=crop
 if not 0<=left<right<=width or not 0<=top<bottom<=height or(max_width,max_height)not in[(320,240),(160,120)]:raise ValueError('source-crop-profile')
 cw,ch=right-left,bottom-top;scale=min(1.,max_width/cw,max_height/ch);ow,oh=max(1,int(cw*scale)),max(1,int(ch*scale))
 return ow,oh,[left+(2*x+1)*cw//(2*ow)for x in range(ow)],[top+(2*y+1)*ch//(2*oh)for y in range(oh)]

def transform(image,profile):
 import numpy as np
 if profile not in PROFILES or image is None or image.dtype!=np.uint16 or image.shape!=(512,512):raise ValueError('provided-source-profile')
 if profile=='reference320':
  import cv2
  return np.clip(np.floor(cv2.resize(image.astype(np.float64),(320,240),interpolation=cv2.INTER_AREA)/256),0,255).astype(np.uint8)
 ow,oh,xs,ys=native_grid(512,512,[0,0,512,512],*( (320,240)if profile=='tracking240'else(160,120)))
 if(ow,oh)!=PROFILES[profile]:raise ValueError('actual-square-raster')
 return(image[np.ix_(ys,xs)]//256).astype(np.uint8)

def produce(profile,case):
 if profile not in PROFILES or case not in COUNTS:raise ValueError('fixed-case-profile')
 common=load('native_profile_original_profiles',HERE.parent/'jsfeat-device-profiles/producer.py');observed=load('native_profile_original_observed',HERE.parent/'native-worker-vio/public-observer-check/producer.py')
 import cv2
 cv2.setNumThreads(1);rows=common.camera_rows(DATA/'mav0/cam0/data.csv',COUNTS[case]);first=None
 with(DATA/'mav0/imu0/data.csv').open()as f:
  raw=csv.reader(line for line in f if line.strip()and not line.startswith('#'))
  for camera,records in observed.paired_batches(rows,raw):
   p=DATA/'mav0/cam0/data'/camera['filename'];digest=hashlib.sha256(p.read_bytes()).hexdigest();pixels=transform(cv2.imread(str(p),cv2.IMREAD_UNCHANGED),profile)
   if hashlib.sha256(p.read_bytes()).hexdigest()!=digest:raise ValueError('image-changed')
   if case=='empty':pixels.fill(0)
   if case=='frozen':
    if first is None:first=pixels.copy()
    pixels=first
   pairs=[]
   for i in range(0,len(records),2):
    accel,gyro=records[i:i+2]
    if accel['signal']!='acceleration'or gyro['signal']!='gyroscope'or accel['sourceClock']!=gyro['sourceClock']:raise ValueError('raw-author-paired-IMU-contract')
    pairs.append({'source_ns':accel['sourceClock']['value'],'accel':accel['vector'],'gyro':gyro['vector'],'source_csv_ordinal':accel['ordinal']//2,'accel_unit':'m/s2','gyro_unit':'rad/s','source_vector_frame':'TUMVI-author-corrected-IMU-coordinate-frame'})
   body=pixels.tobytes();width,height=PROFILES[profile];header={k:camera[k]for k in['source_ns','source_camera_index']};header.update(profile=profile,width=width,height=height,bytes=len(body),control=case,imu=pairs,available_source_ns=pairs[-1]['source_ns'],source_image_sha256=digest,transformed_pixels_sha256=hashlib.sha256(body).hexdigest())
   encoded=json.dumps(header,separators=(',',':'),allow_nan=False).encode()
   if len(encoded)>16384:raise ValueError('header-cap')
   sys.stdout.buffer.write(struct.pack('<I',len(encoded))+encoded+body);sys.stdout.buffer.flush()
   if sys.stdin.buffer.read(1)!=b'A':raise ValueError('missing-completed-frontend-kernel-persistence-ACK')
if __name__=='__main__':
 if len(sys.argv)!=3:raise ValueError('fixed-profile-case-arguments')
 produce(sys.argv[1],sys.argv[2])
