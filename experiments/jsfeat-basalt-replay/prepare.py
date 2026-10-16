"""Deterministic camera-only staging; never opens IMU or reference truth."""
import argparse,csv,json
from pathlib import Path
import cv2,numpy as np


def select(rows):
 selected=[]
 if len(rows)>20000:raise ValueError('Camera source index cap')
 for index,(text,name) in enumerate(rows):
  if not text.isdecimal() or Path(name).name!=name or not name.endswith('.png'):raise ValueError('Invalid camera index')
  t=int(text)
  if index and t<=previous:raise ValueError('Nonmonotonic camera index')
  previous=t
  if not selected or t-int(selected[-1]['source_ns'])>=125_000_000:selected.append({'source_ns':text,'source_camera_index':index,'file':name})
 if len(selected)>1500:raise ValueError('Whole-sequence selected-image disk cap; no truncation')
 return selected


def transform(image):
 if image.dtype!=np.uint16 or image.shape!=(512,512):raise ValueError('Expected uint16 512x512 source')
 resized=cv2.resize(image.astype(np.float64),(160,120),interpolation=cv2.INTER_AREA)
 return np.clip(np.floor(resized/256),0,255).astype(np.uint8)


def main():
 p=argparse.ArgumentParser();p.add_argument('dataset');p.add_argument('output');a=p.parse_args();root=Path(a.dataset);out=Path(a.output);out.mkdir(parents=True,exist_ok=False)
 with (root/'mav0/cam0/data.csv').open()as f:rows=list(csv.reader(line for line in f if line.strip()and not line.startswith('#')))
 chosen=select(rows)
 with (out/'images.gray8').open('xb')as pixels,(out/'camera.jsonl').open('x')as index:
  for row in chosen:
   image=transform(cv2.imread(str(root/'mav0/cam0/data'/row['file']),cv2.IMREAD_UNCHANGED));pixels.write(image.tobytes());index.write(json.dumps(row)+'\n')
 print(json.dumps({'source_queries':len(rows),'selected_queries':len(chosen),'opencv_version':cv2.__version__,'numpy_version':np.__version__}))
if __name__=='__main__':main()
