"""Original causal CSV retention/staged-input adapter; no estimator or truth reader."""
import hashlib,math,statistics,time
from pathlib import Path
PERIODS={'source-200-baseline':None,'retained-100':10000000,'retained-20':50000000}

def sha(path):
 digest=hashlib.sha256()
 with Path(path).open('rb')as stream:
  while block:=stream.read(1048576):digest.update(block)
 return digest.hexdigest()
def source_time(token):
 if not token or not token.isdigit()or(len(token)>1 and token[0:1]==b'0'):raise ValueError('Canonical source ns required')
 value=int(token)
 if value>9223372036854775807:raise ValueError('Source int64 overflow')
 return value
def summary(times):
 gaps=[b-a for a,b in zip(times,times[1:])]
 return {'count':len(times),'interval_count':len(gaps),'minimum_interval_ms':min(gaps)/1e6 if gaps else None,'median_interval_ms':statistics.median(gaps)/1e6 if gaps else None,'maximum_interval_ms':max(gaps)/1e6 if gaps else None,'observed_source_rate_hz':(len(times)-1)*1e9/(times[-1]-times[0])if len(times)>1 else None,'gaps_above20ms':sum(g>20000000 for g in gaps)}

def retain(source,destination,indices,case):
 if case not in PERIODS:raise ValueError('Unknown frozen retention case')
 source,destination,indices=map(Path,[source,destination,indices]);cap=64*1024*1024
 if source.stat().st_size>cap:raise ValueError('Frozen source CSV cap')
 if destination.exists()or indices.exists():raise ValueError('Fresh owned files required')
 before=sha(source);start=time.monotonic();all_times=[];retained=[];last=None;period=PERIODS[case];source_index=0;read_bytes=0
 try:
  with source.open('rb')as reader,destination.open('xb')as writer,indices.open('xb')as ordinal:
   ordinal.write(b'#source_index,t_ns\n')
   for line in reader:
    read_bytes+=len(line)
    if read_bytes>cap:raise ValueError('Growing source CSV cap')
    if time.monotonic()-start>30:raise TimeoutError('Adapter30s deadline')
    if not line.strip()or line.lstrip().startswith(b'#'):writer.write(line);continue
    values=line.rstrip(b'\r\n').split(b',')
    if len(values)!=7:raise ValueError('Seven-field IMU source row required')
    t=source_time(values[0])
    if all_times and t<=all_times[-1]:raise ValueError('Nonmonotonic source IMU')
    if not all(math.isfinite(float(v))for v in values[1:]):raise ValueError('Nonfinite source vector')
    all_times.append(t)
    if last is None or period is None or t-last>=period:
     writer.write(line);ordinal.write(f'{source_index},{t}\n'.encode('ascii'));retained.append(t);last=t
    source_index+=1
    if source_index>500000:raise ValueError('Original candidate IMU row cap')
   if not all_times:raise ValueError('Empty source IMU')
  if sha(source)!=before:raise ValueError('Source changed during retention')
 except Exception:
  # Keep only newly created partial artifacts as explicit failure evidence; never reuse them.
  raise
 return {'case':case,'source_csv_sha256':before,'retained_csv_sha256':sha(destination),'retained_index_time_list_sha256':sha(indices),'source_samples':len(all_times),'retained_samples':len(retained),'dropped_samples':len(all_times)-len(retained),'minimum_retention_ns':period,'source_intervals':summary(all_times),'retained_intervals':summary(retained),'raw_row_bytes_preserved':True,'raw_time_mapping':'identity-no-retimestamping','adapter_wall_s':time.monotonic()-start}

def camera_selection(index):
 path=Path(index)
 if path.stat().st_size>64*1024*1024:raise ValueError('Camera CSV cap')
 times=[];selected=[]
 with path.open('rb')as stream:
  for line in stream:
   if not line.strip()or line.startswith(b'#'):continue
   fields=line.rstrip(b'\r\n').split(b',')
   if len(fields)!=2:raise ValueError('Camera source cardinality')
   t=source_time(fields[0]);name=Path(fields[1].decode('ascii'))
   if name.is_absolute()or len(name.parts)!=1 or name.suffix!='.png':raise ValueError('Unsafe camera filename')
   if times and t<=times[-1]:raise ValueError('Nonmonotonic camera source')
   times.append(t)
   if len(times)>20000:raise ValueError('Original candidate camera row cap')
   if not selected or t-selected[-1]>=125000000:selected.append(t)
 if not times:raise ValueError('Empty camera source')
 return times,selected

def stage(dataset,root,case):
 dataset,root=Path(dataset).resolve(),Path(root).resolve()
 if root.exists():raise ValueError('Fresh stage directory required')
 source_cam=dataset/'mav0/cam0';source_imu=dataset/'mav0/imu0/data.csv'
 if not(source_cam/'data').is_dir()or not(source_cam/'data.csv').is_file():raise ValueError('Missing source camera')
 (root/'mav0/cam0').mkdir(parents=True);(root/'mav0/imu0').mkdir()
 (root/'mav0/cam0/data').symlink_to(source_cam/'data',target_is_directory=True)
 (root/'mav0/cam0/data.csv').symlink_to(source_cam/'data.csv')
 record=retain(source_imu,root/'mav0/imu0/data.csv',root/'retained-index-times.csv',case)
 record['camera_index_sha256']=sha(source_cam/'data.csv');record['camera_image_directory_target']=str(source_cam/'data')
 record['candidate_root_scope']='cam0-index-and-images-plus-retained-imu-only-no-GT'
 return record

def image_identity(dataset,selected,manifest):
 """Hash only the identical selected source images; manifest never enters candidate API."""
 dataset=Path(dataset);wanted=set(selected);count=0;total=0
 with (dataset/'mav0/cam0/data.csv').open('rb')as source,Path(manifest).open('xb')as out:
  for line in source:
   if not line.strip()or line.startswith(b'#'):continue
   token,name=line.rstrip(b'\r\n').split(b',');t=source_time(token)
   if t not in wanted:continue
   name=name.decode('ascii');relative=Path(name)
   if relative.is_absolute()or len(relative.parts)!=1:raise ValueError('Unsafe image identity path')
   p=dataset/'mav0/cam0/data'/name
   if p.is_symlink()or not p.is_file():raise ValueError('Regular original source image required')
   size=p.stat().st_size;digest=sha(p);out.write(f'{t},{name},{size},{digest}\n'.encode('ascii'));count+=1;total+=size
 if count!=len(selected):raise ValueError('Selected image identity coverage')
 return {'selected_images':count,'source_image_bytes_hashed':total,'selected_image_manifest_sha256':sha(manifest)}
