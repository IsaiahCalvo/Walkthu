"""Bounded unchanged-upstream estimator subset attempt, no sensor data/GT input."""
import argparse
import json
from pathlib import Path
import subprocess
import os
import signal
import time
from acquire_sources import digest,verify_extraction


def main():
 parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);parser.add_argument('--budget-seconds',type=float,default=700);parser.add_argument('--prior-attempt-seconds',type=float,default=0);args=parser.parse_args()
 if not 0<args.budget_seconds<=700 or args.prior_attempt_seconds<0 or args.budget_seconds+args.prior_attempt_seconds>700:raise ValueError('Combined headless build budget')
 root=Path(args.external).resolve();here=Path(__file__).resolve().parent
 repo=here.parents[1]
 if root==repo or repo in root.parents:raise ValueError('Build prefix must stay outside Git')
 pins=json.loads((here/'source-pins.json').read_text())
 for folder,key in [('source','basalt'),('headers','basalt_headers')]:
  actual=subprocess.check_output(['git','-C',str(root/folder),'rev-parse','HEAD'],text=True).strip()
  if actual!=pins[key]['commit']or subprocess.check_output(['git','-C',str(root/folder),'status','--porcelain'],text=True):raise ValueError('Pinned source changed')
 for name,source in {**pins['dependencies'],**pins['headless_dependencies']}.items():
  archive=root/'deps'/(name+'.tar.gz')
  if digest(archive)!=source['observed_sha256']:raise ValueError('Pinned dependency changed')
  verify_extraction(archive,root/'deps'/(name+'-extracted'),source['root'])
 start=time.monotonic();result=here/'results'
 command=[str(root/'tools-venv/bin/cmake'),'-S',str(here/'headless'),'-B',str(root/'headless-build'),'-G','Ninja','-DCMAKE_MAKE_PROGRAM='+str(root/'tools-venv/bin/ninja'),'-DBASALT_SOURCE='+str(root/'source'),'-DBASALT_HEADERS='+str(root/'headers'),'-DDEPS='+str(root/'deps'),'-DEIGEN_SOURCE='+str(root/'deps/eigen-extracted/eigen-5.0.1'),'-DSOPHUS_SOURCE='+str(root/'deps/sophus-extracted/Sophus-1.24.6'),'-DCMAKE_BUILD_TYPE=Release']
 with(result/'headless-configure.log').open('w')as log:r=subprocess.run(command,stdout=log,stderr=subprocess.STDOUT,timeout=60)
 configure_code=r.returncode;code=None
 if configure_code==0:
  with(result/'headless-build.log').open('w')as log:
   process=subprocess.Popen([str(root/'tools-venv/bin/cmake'),'--build',str(root/'headless-build'),'-j1'],stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
   try:code=process.wait(timeout=max(1,args.budget_seconds-(time.monotonic()-start)))
   except subprocess.TimeoutExpired:
    os.killpg(process.pid,signal.SIGTERM)
    try:process.wait(timeout=3)
    except subprocess.TimeoutExpired:os.killpg(process.pid,signal.SIGKILL);process.wait()
    code=124
 out={'configure_command':command,'configure_exit_code':configure_code,'build_exit_code':code,'wall_s':time.monotonic()-start,'timeout_s':args.budget_seconds,'prior_attempt_seconds':args.prior_attempt_seconds,'combined_timeout_s':args.budget_seconds+args.prior_attempt_seconds,'process_group_timeout_enforced':True,'jobs':1,'build_type':'Release override -O1 -DNDEBUG, double only, no fast-math','source_algorithm_modified':False,'target':'experimental headless estimator subset, not stock full build'}
 (result/'headless-build-outcome.json').write_text(json.dumps(out,indent=2)+'\n');print(json.dumps(out))


if __name__=='__main__':main()
