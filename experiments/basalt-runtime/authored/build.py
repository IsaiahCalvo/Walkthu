"""Separate bounded authored-stage build; metadata observer only, no data replay."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import signal
import subprocess
import time


def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
 parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args()
 root=Path(args.external).resolve();here=Path(__file__).resolve().parent
 if root==here.parents[2]or here.parents[2]in root.parents:raise ValueError('External prefix required')
 observer=json.loads((root/'authored-instrumented/observer.json').read_text());instrumented=Path(observer['target'])
 if sha(instrumented)!=observer['instrumented_sha256']or sha(here/'consumption-observer.patch')!=observer['patch_sha256']:raise ValueError('Observer copy changed')
 source_files=[here/name for name in ['CMakeLists.txt','generate.cpp','estimate.cpp','common.h','protocol.md','consumption-observer.patch']]+[here.parent/'headless/CMakeLists.txt',instrumented]
 hashes={str(p):sha(p)for p in source_files}
 results=here/'results';results.mkdir(exist_ok=True);start=time.monotonic()
 command=[str(root/'tools-venv/bin/cmake'),'-S',str(here),'-B',str(root/'authored-build'),'-G','Ninja','-DCMAKE_MAKE_PROGRAM='+str(root/'tools-venv/bin/ninja'),'-DBASALT_SOURCE='+str(root/'source'),'-DBASALT_HEADERS='+str(root/'headers'),'-DDEPS='+str(root/'deps'),'-DEIGEN_SOURCE='+str(root/'deps/eigen-extracted/eigen-5.0.1'),'-DSOPHUS_SOURCE='+str(root/'deps/sophus-extracted/Sophus-1.24.6'),'-DINSTRUMENTED_SOURCE='+str(instrumented),'-DCMAKE_BUILD_TYPE=Release']
 with(results/'configure.log').open('w')as log:configured=subprocess.run(command,stdout=log,stderr=subprocess.STDOUT,timeout=60)
 code=None
 build_command=[str(root/'tools-venv/bin/cmake'),'--build',str(root/'authored-build'),'--target','basalt_authored_generate','basalt_authored_estimate','-j1']
 if configured.returncode==0:
  with(results/'build.log').open('w')as log:
   process=subprocess.Popen(build_command,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
   try:code=process.wait(timeout=max(1,900-(time.monotonic()-start)))
   except subprocess.TimeoutExpired:
    try:os.killpg(process.pid,signal.SIGTERM)
    except ProcessLookupError:pass
    try:process.wait(timeout=3)
    except subprocess.TimeoutExpired:os.killpg(process.pid,signal.SIGKILL);process.wait()
    code=124
 unchanged=all(sha(Path(p))==digest for p,digest in hashes.items())
 result={'configure_command':command,'configure_exit_code':configured.returncode,'build_command':build_command,'build_exit_code':code,'wall_s':time.monotonic()-start,'phase_budget_s':900,'jobs':1,'process_group_timeout':True,'compiled_source_sha256':hashes,'compiled_sources_unchanged':unchanged,'observer':observer,'initial_checkpoint':'548490ff39d1ce569c78c0c0d99c95a6a6af8993','separate_task_not_retroactive_extension':True}
 (results/'build-outcome.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({k:v for k,v in result.items()if k not in ['compiled_source_sha256','configure_command','build_command']}))


if __name__=='__main__':main()
