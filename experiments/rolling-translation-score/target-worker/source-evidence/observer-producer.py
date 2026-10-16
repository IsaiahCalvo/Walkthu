"""MIT. Fixed source-prefix parser + exact integer q2 BOX sampler; no GT API."""
import csv,json,hashlib,math,struct,sys,base64
from pathlib import Path
DATA=Path('/workspace/scratch/basalt-public-replay-external/room1-extracted/dataset-room1_512_16')
CASES={'nominal':121,'prefix':60,'empty':1,'frozen':2}
CLOCK='TUMVI-author-common-nanoseconds'
EPOCH='room1-author-export-1'
def ns(text):
 if not isinstance(text,str) or not text.isascii() or not text.isdecimal() or len(text)>19 or str(int(text))!=text or not 0<=int(text)<=2**63-1:raise ValueError('exact-int64-source-ns')
 return int(text)
def camera_rows(root,count):
 if type(count)is not int or count not in CASES.values():raise ValueError('fixed-prefix-count')
 out=[];previous=-1
 with (root/'mav0/cam0/data.csv').open()as f:
  for row in csv.reader(x for x in f if x.strip() and not x.startswith('#')):
   if len(row)!=2 or ns(row[0])<=previous or len(row[1])>128 or Path(row[1]).name!=row[1] or not row[1].endswith('.png'):raise ValueError('camera-index')
   previous=ns(row[0]);out.append({'source_ns':row[0],'filename':row[1],'index':len(out)})
   if len(out)==count:return out
 raise ValueError('incomplete-fixed-camera-prefix')
def calibration(original):
 c=json.loads(json.dumps(original));v=c['value0']
 if v['resolution'][0]!=[512,512] or v['intrinsics'][0]['camera_type']!='ds':raise ValueError('provided-DS-geometry')
 k=v['intrinsics'][0]['intrinsics']
 if set(k)!={'fx','fy','cx','cy','xi','alpha'} or not all(type(x)in(int,float)and math.isfinite(x)for x in k.values()):raise ValueError('provided-DS-parameters')
 for key in ['fx','fy']:k[key]/=2
 for key in ['cx','cy']:k[key]=(k[key]-.5)/2
 v['intrinsics']=v['intrinsics'][:1];v['resolution']=[[256,256]];v['T_imu_cam']=v['T_imu_cam'][:1]
 if len(v['calib_accel_bias'])!=9 or len(v['calib_gyro_bias'])!=12:raise ValueError('bias-serialization-shape')
 v['calib_accel_bias']=[0.]*9;v['calib_gyro_bias']=[0.]*12
 return c

def q2(image):
 import numpy as np
 if image is None or image.shape!=(512,512)or image.dtype!=np.uint16:raise ValueError('source-uint16-gray-512')
 a=image.astype(np.uint32)
 return ((a[0::2,0::2]+a[0::2,1::2]+a[1::2,0::2]+a[1::2,1::2])//1024).astype(np.uint8)

def paired_batches(rows,imu_rows):
 """Only current target and first actual later row reach the candidate. No truncation."""
 iterator=iter(imu_rows);prior=-1;ordinal=0
 for camera in rows:
  batch=[]
  while True:
   try:row=next(iterator)
   except StopIteration:raise ValueError('missing-first-strictly-later-IMU')
   if len(row)!=7 or ns(row[0])<=prior:raise ValueError('IMU-source-order')
   prior=ns(row[0]);values=[float(x)for x in row[1:]]
   if not all(math.isfinite(x)and abs(x)<=1e6 for x in values):raise ValueError('IMU-domain')
   for signal,vector,unit,gravity in [('acceleration',values[3:],'m/s2',True),('gyroscope',values[:3],'rad/s',None)]:
    batch.append({'ordinal':ordinal,'signal':signal,'sourceFrameId':None,'sourceClock':{'id':CLOCK,'epoch':EPOCH,'value':row[0],'unit':'ns','semantics':'acquisition','mappedSessionMs':None,'mappingErrorMs':None},'receiptClock':{'id':'producer-host-receipt','epoch':EPOCH,'value':None,'unit':'ms','semantics':'receipt-only','mappedSessionMs':None,'mappingErrorMs':None},'vector':vector,'unit':unit,'gravityIncluded':gravity,'nativeBuildId':None});ordinal+=1
   if len(batch)>64:raise ValueError('explicit-v2-batch-overflow-no-drop')
   if prior>ns(camera['source_ns']):break
  yield camera,batch

def produce(case,output,acks):
 if case not in CASES:raise ValueError('fixed-case')
 import cv2
 cv2.setNumThreads(1)
 first=None
 with (DATA/'mav0/imu0/data.csv').open()as imu:
  raw=csv.reader(x for x in imu if x.strip()and not x.startswith('#'))
  for camera,batch in paired_batches(camera_rows(DATA,CASES[case]),raw):
   file=DATA/'mav0/cam0/data'/camera['filename'];before=hashlib.sha256(file.read_bytes()).hexdigest()
   pixels=q2(cv2.imread(str(file),cv2.IMREAD_UNCHANGED))
   if hashlib.sha256(file.read_bytes()).hexdigest()!=before:raise ValueError('image-changed-during-decode')
   if case=='empty':pixels.fill(0)
   if case=='frozen':
    if first is None:first=pixels.copy()
    pixels=first
   header={**camera,'records':batch,'width':256,'height':256,'bytes':65536,'source_image_sha256':before,'transformed_pixels_sha256':hashlib.sha256(pixels.tobytes()).hexdigest(),'available_source_ns':batch[-1]['sourceClock']['value']}
   encoded=json.dumps(header,separators=(',',':'),allow_nan=False).encode()
   if len(encoded)>131072:raise ValueError('header-cap')
   output.write(struct.pack('<I',len(encoded)));output.write(encoded);output.write(pixels.tobytes());output.flush()
   if acks.read(1)!=b'A':raise ValueError('missing-completed-software-processing-ACK')
if __name__=='__main__':
 if len(sys.argv)!=2:raise ValueError('fixed-case-arg')
 produce(sys.argv[1],sys.stdout.buffer,sys.stdin.buffer)
