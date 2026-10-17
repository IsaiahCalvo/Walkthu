"""MIT. Provided DS camera -> explicitly virtual pinhole pixels. Research only.
Numerical imports/pixel decode occur only when a separately leased caller invokes this file.
"""
import hashlib,json,os,pathlib,struct,sys
for key in ['OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','NUMEXPR_NUM_THREADS','OPENCV_FOR_THREADS_NUM']:os.environ[key]='1'
COUNTS={'nominal':201,'prefix':101,'empty':1,'frozen':2}
def digest(body):return hashlib.sha256(body).hexdigest()
def pinned(item):
 p=pathlib.Path(item['path']);b=p.read_bytes()
 if len(b)!=item['bytes']or digest(b)!=item['sha256']:raise ValueError('source-byte-guard')
 return b

def virtual_map(calibration):
 """Same DS projection equation as pinned Basalt helper; no pose or inverse solve."""
 import numpy as np
 c=calibration['value0']
 if c['resolution'][0]!=[512,512]or c['intrinsics'][0]['camera_type']!='ds':raise ValueError('provided-camera0-ds512-required')
 k=c['intrinsics'][0]['intrinsics'];sx,sy=320/512,240/512
 K=[k['fx']*sx,0,(k['cx']+.5)*sx-.5,0,k['fy']*sy,(k['cy']+.5)*sy-.5,0,0,1]
 if not np.isfinite(K).all()or K[0]<=0 or K[4]<=0:raise ValueError('virtual-pinhole-model')
 y,x=np.indices((240,320),dtype=np.float64);px=(x-K[2])/K[0];py=(y-K[5])/K[4];z=np.ones_like(px)
 r2=px*px+py*py;d1=np.sqrt(r2+z*z);xi,alpha=k['xi'],k['alpha']
 w1=(1-alpha)/alpha if alpha>.5 else alpha/(1-alpha);w2=(w1+xi)/np.sqrt(2*w1*xi+xi*xi+1)
 valid=z>-w2*d1;kk=xi*d1+z;denom=alpha*np.sqrt(r2+kk*kk)+(1-alpha)*kk
 u=k['fx']*px/denom+k['cx'];v=k['fy']*py/denom+k['cy']
 if not(valid&np.isfinite(u)&np.isfinite(v)&(denom>0)&(u>=0)&(u<511)&(v>=0)&(v<511)).all():raise ValueError('virtual-raster-not-fully-provided-supported')
 return u.astype(np.float32),v.astype(np.float32),K

def produce(plan_path,expected,kind):
 if kind not in COUNTS:raise ValueError('fixed-case')
 raw=pathlib.Path(plan_path).read_bytes()
 if digest(raw)!=expected:raise ValueError('plan-identity')
 plan=json.loads(raw)
 if plan['status']!='source-prepared-runtime-held':raise ValueError('plan-not-prepared')
 import cv2,numpy as np
 cv2.setNumThreads(1);maps=virtual_map(json.loads(pinned(plan['calibration'])))
 frozen=None
 for ordinal,item in enumerate(plan['frames'][:COUNTS[kind]]):
  source=plan['frames'][0]if kind=='frozen'else item
  body=pinned(source)
  if kind=='empty':gray=np.zeros((240,320),np.uint8)
  elif frozen is not None and kind=='frozen':gray=frozen
  else:
   image=cv2.imdecode(np.frombuffer(body,dtype=np.uint8),cv2.IMREAD_UNCHANGED)
   if image is None or image.dtype!=np.uint16 or image.shape!=(512,512):raise ValueError('source512uint16')
   gray=cv2.remap((image//256).astype(np.uint8),maps[0],maps[1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=0)
   if kind=='frozen':frozen=gray.copy()
  rgba=np.empty((240,320,4),np.uint8);rgba[:,:,:3]=gray[:,:,None];rgba[:,:,3]=255;pixels=rgba.tobytes()
  header={'protocol':'walkthu-provided-ordinal-pixels/v1','case':kind,'readOrdinal':ordinal,'sourceIndex':item['sourceIndex'],'sourceNs':item['sourceNs'],'sourceImageSha256':source['sha256'],'controlImageIndex':source['sourceIndex'],'pixelsSha256':digest(pixels),'width':320,'height':240,'pixelTransformId':plan['pixel_transform_id'],'processingSha256':plan['processing_sha256'],'K':maps[2],'providedCalibrationSha256':plan['calibration']['sha256'],'virtualModelOnly':True,'receiptBeforeMs':ordinal*50,'receiptAfterMs':ordinal*50+1,'receiptAuthority':'authored-deterministic-receipt-only-not-source-capture-clock'}
  encoded=json.dumps(header,separators=(',',':'),allow_nan=False).encode()
  if len(encoded)>4096:raise ValueError('header-cap')
  sys.stdout.buffer.write(struct.pack('<I',len(encoded))+encoded+pixels);sys.stdout.buffer.flush()
  if sys.stdin.buffer.read(1)!=b'A':raise ValueError('one-durable-ACK-required')
if __name__=='__main__':produce(*sys.argv[1:])
