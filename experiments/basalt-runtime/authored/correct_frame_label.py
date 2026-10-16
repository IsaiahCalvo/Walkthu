"""Metadata-only incremental rebuild within the SAME authored stage900s budget."""
import argparse
import hashlib
import json
from pathlib import Path
import os
import signal
import subprocess
import time


def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
 parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args()
 root=Path(args.external).resolve();here=Path(__file__).resolve().parent;results=here/'results'
 initial=results/'build-outcome.json';build=json.loads(initial.read_text())
 if build['build_exit_code']!=0 or not build['compiled_sources_unchanged']:raise ValueError('Completed initial build required')
 source=here/'estimate.cpp';old=sha(source)
 if old!=build['compiled_source_sha256'][str(source)]:raise ValueError('Original source changed')
 text=source.read_text();before='Basalt-local-world-to-IMU-body-T_world_imu';after='Basalt-local-world-from-IMU-body-T_world_imu'
 if text.count(before)!=1:raise ValueError('Unique original frame label required')
 remaining=900-build['wall_s']
 if remaining<=0:raise ValueError('Original stage budget exhausted')
 source.write_text(text.replace(before,after));new=sha(source)
 command=[str(root/'tools-venv/bin/cmake'),'--build',str(root/'authored-build'),'--target','basalt_authored_estimate','-j1']
 start=time.monotonic()
 with(results/'metadata-correction-build.log').open('w')as log:
  child=subprocess.Popen(command,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
  try:code=child.wait(timeout=remaining)
  except subprocess.TimeoutExpired:
   os.killpg(child.pid,signal.SIGTERM)
   try:child.wait(timeout=3)
   except subprocess.TimeoutExpired:os.killpg(child.pid,signal.SIGKILL);child.wait()
   code=124
 duration=time.monotonic()-start
 ready=dict(build);ready['initial_build_outcome_sha256']=sha(initial);ready['initial_wall_s']=build['wall_s'];ready['metadata_correction_wall_s']=duration;ready['wall_s']+=duration
 ready['metadata_correction']={'old_frame_label':before,'new_frame_label':after,'old_source_sha256':old,'new_source_sha256':new,'command':command,'exit_code':code,'reason':'T_world_imu maps IMU body coordinates INTO local world; no estimator math/threshold changed'}
 ready['compiled_source_sha256']=dict(build['compiled_source_sha256']);ready['compiled_source_sha256'][str(source)]=new
 ready['compiled_sources_unchanged']=all(sha(Path(path))==digest for path,digest in ready['compiled_source_sha256'].items())
 ready['build_exit_code']=code
 (results/'ready-build-outcome.json').write_text(json.dumps(ready,indent=2)+'\n')
 print(json.dumps({'initial_wall_s':build['wall_s'],'metadata_correction_wall_s':duration,'total_build_wall_s':ready['wall_s'],'exit_code':code,'sources_unchanged':ready['compiled_sources_unchanged']}))


if __name__=='__main__':main()
