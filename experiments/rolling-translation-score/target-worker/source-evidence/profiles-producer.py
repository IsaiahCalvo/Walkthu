"""One-frame PNG→gray8 pipe producer. ACK gates the next decode; no truth/IMU API."""
import argparse,csv,json,struct,sys
from pathlib import Path
import cv2,numpy as np
cv2.setNumThreads(1)
PROFILES={(160,120),(320,240),(512,384)}
def transform(image,width,height):
 if image is None or image.dtype!=np.uint16 or image.shape!=(512,512):raise ValueError('Invalid uint16 source image')
 resized=cv2.resize(image.astype(np.float64),(width,height),interpolation=cv2.INTER_AREA)
 return np.clip(np.floor(resized/256),0,255).astype(np.uint8)
def camera_rows(path,count):
 if type(count)is not int or not 1<=count<=1201:raise ValueError('Fixed prefix count cap')
 selected=[];previous=-1;total=0
 with Path(path).open()as f:
  for i,row in enumerate(csv.reader(l for l in f if l.strip()and not l.startswith('#'))):
   total+=1
   if total>20000:raise ValueError('Source count cap')
   if len(row)!=2 or not 1<=len(row[0])<=19 or not row[0].isascii()or not row[0].isdecimal()or int(row[0])>2**63-1 or int(row[0])<=previous or len(row[1].encode())>255 or Path(row[1]).name!=row[1]or not row[1].endswith('.png'):raise ValueError('Invalid camera index')
   previous=int(row[0])
   if i<count:selected.append({'source_ns':row[0],'source_camera_index':i,'filename':row[1]})
 if total<count:raise ValueError('Incomplete fixed prefix')
 return selected
def produce(root,width,height,count,control,output,acks):
 if (width,height)not in PROFILES or control not in ['nominal','empty','frozen']or control!='nominal'and(width,height)!=(320,240)or count!=(1201 if control=='nominal'else 121):raise ValueError('Unfrozen profile request')
 rows=camera_rows(root/'mav0/cam0/data.csv',count);first=None
 for row in rows:
  pixels=transform(cv2.imread(str(root/'mav0/cam0/data'/row['filename']),cv2.IMREAD_UNCHANGED),width,height)
  if control=='empty':pixels.fill(0)
  if control=='frozen':
   if first is None:first=pixels.copy()
   pixels=first
  header=json.dumps({k:row[k]for k in ['source_ns','source_camera_index']}|{'width':width,'height':height,'data_bytes':width*height,'format':'gray8','control':control},separators=(',',':')).encode()
  if len(header)>1024:raise ValueError('Header cap')
  output.write(struct.pack('<I',len(header)));output.write(header);output.write(pixels.tobytes());output.flush()
  if acks.read(1)!=b'A':raise ValueError('Missing software-ingestion ACK')
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('dataset');p.add_argument('width',type=int);p.add_argument('height',type=int);p.add_argument('count',type=int);p.add_argument('control',choices=['nominal','empty','frozen']);a=p.parse_args();produce(Path(a.dataset),a.width,a.height,a.count,a.control,sys.stdout.buffer,sys.stdin.buffer)
