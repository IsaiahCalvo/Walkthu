"""Executed authored pixel fixtures before public access; all raw files external."""
import argparse,csv,hashlib,json,os,signal,subprocess,time
from pathlib import Path
import cv2
import numpy as np


def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()


def execute(command,log,timeout=10):
 start=time.monotonic()
 with log.open('w')as output:
  child=subprocess.Popen(command,stdout=output,stderr=subprocess.STDOUT,start_new_session=True)
  try:code=child.wait(timeout=timeout)
  except subprocess.TimeoutExpired:
   os.killpg(child.pid,signal.SIGTERM)
   try:child.wait(timeout=2)
   except subprocess.TimeoutExpired:os.killpg(child.pid,signal.SIGKILL);child.wait()
   code=124
 return {'command':command,'exit_code':code,'wall_s':time.monotonic()-start,'external_log_sha256':sha(log)}


def main():
 parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args();root=Path(args.external).resolve();here=Path(__file__).resolve().parent
 if root==here.parents[1]or here.parents[1]in root.parents:raise ValueError('External test prefix required')
 base=Path('/workspace/scratch/basalt-runtime-external');binary=root/'build/basalt_public';folder=root/'authored-fixtures';folder.mkdir(exist_ok=True)
 cases={};selftest=execute([str(binary),'--self-test',str(base/'source/data/tumvi_512_ds_calib.json')],folder/'projection.log');self_summary=json.loads((folder/'projection.log').read_text());assert selftest['exit_code']==0 and self_summary['authored_checks']==31
 image=np.random.default_rng(20261016).integers(0,65536,(512,512),dtype=np.uint16)
 for name,missing in [('long-prestart-imu',None),('missing-first-image',0),('missing-second-image',1),('consumed-imu-gap',None)]:
  data=folder/name;(data/'mav0/cam0/data').mkdir(parents=True,exist_ok=True);(data/'mav0/imu0').mkdir(parents=True,exist_ok=True)
  targets=[3_002_500_000+i*50_000_000 for i in range(4 if name=='consumed-imu-gap'else 2)]
  with(data/'mav0/cam0/data.csv').open('w')as out:
   out.write('#timestamp,filename\n')
   for i,t in enumerate(targets):
    out.write(f'{t},{t}.png\n')
    if i!=missing:assert cv2.imwrite(str(data/f'mav0/cam0/data/{t}.png'),np.roll(image,i,axis=1)if name=='consumed-imu-gap'else image)
  with(data/'mav0/imu0/data.csv').open('w')as out:
   out.write('#timestamp,wx,wy,wz,ax,ay,az\n')
   for t in range(1_000_000_000,targets[-1]+10_000_000,5_000_000):
    if name=='consumed-imu-gap'and 3_060_000_000<=t<3_100_000_000:continue
    out.write(f'{t},0,0,0,0,0,9.81\n')
  output=data/'poses.jsonl';status=data/'status.json';run=execute([str(binary),str(data),'mono','nominal',str(base/'source/data/tumvi_512_ds_calib.json'),str(base/'source/data/tumvi_512_config.json'),str(output),str(status)],data/'runtime.log')
  summary=json.loads(status.read_text())if status.exists()else None
  assert summary is not None
  rows=[json.loads(line)for line in output.read_text().splitlines()if line.strip()]
  if name=='consumed-imu-gap':assert run['exit_code']==0 and len(rows)==4 and all(r['maximum_consumed_imu_gap_ns']==45_000_000 and r['support_lost']and not r['synthetic_support_eligible']for r in rows[2:])
  elif missing is None:assert run['exit_code']==0 and len(rows)==2 and summary['repeated_transformed_pixel_queries']==1
  else:assert run['exit_code']==3 and summary['source_integrity_lost']and len(rows)==missing
  assert all(not row['native_qualified_position']for row in rows)
  if name!='consumed-imu-gap':assert all(not row['synthetic_support_eligible']for row in rows)
  lookahead=[(row['consumed_imu_ns']-row['target_ns'])/1e6 for row in rows]
  assert all(value==2.5 for value in lookahead)
  cases[name]={'execution':run,'status':summary,'parsed_output_rows':len(rows),'observed_source_lookahead_ms':{'count':len(lookahead),'max':max(lookahead)if lookahead else None},'output_sha256':sha(output)}
 result={'selftest':selftest,'selftest_aggregate':self_summary,'cases':cases,'all_passed':True,'public_sensor_rows_read':False,'native_qualified_positions':0,'candidate_wall_s_sum':selftest['wall_s']+sum(c['execution']['wall_s']for c in cases.values())+json.loads((here/'results/native-tests-initial.json').read_text())['candidate_wall_s_sum']+.309613114,'binary_sha256':sha(binary),'opencv_fixture_version':cv2.__version__,'numpy_fixture_version':np.__version__}
 (here/'results/native-tests.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'all_passed':True,'cases':len(cases),'authored_projection_calibration_checks':31,'candidate_wall_s_sum':result['candidate_wall_s_sum']}))


if __name__=='__main__':main()
