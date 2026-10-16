"""Bounded one-job original frontend build; immutable existing backend reuse."""
import argparse,hashlib,json,os,signal,subprocess,time
from pathlib import Path


def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
 parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args()
 root=Path(args.external).resolve();here=Path(__file__).resolve().parent;base=Path('/workspace/scratch/basalt-runtime-external')
 source=[here/'CMakeLists.txt',here/'public_vio.cpp',base/'source/src/utils/keypoints.cpp',base/'source/include/basalt/optical_flow/frame_to_frame_optical_flow.h',base/'authored-build/backend/libbasalt_headless_subset.a']
 hashes={str(p):sha(p)for p in source};results=here/'results';results.mkdir(exist_ok=True)
 start=time.monotonic();configure=[str(base/'tools-venv/bin/cmake'),'-S',str(here),'-B',str(root/'build'),'-G','Ninja','-DCMAKE_MAKE_PROGRAM='+str(base/'tools-venv/bin/ninja'),'-DBASALT='+str(base),'-DNATIVE='+str(root/'native-prefix'),'-DCMAKE_BUILD_TYPE=Release']
 with(results/'configure.log').open('w')as log:configured=subprocess.run(configure,stdout=log,stderr=subprocess.STDOUT,timeout=60)
 command=[str(base/'tools-venv/bin/cmake'),'--build',str(root/'build'),'--target','basalt_public','-j1'];code=None
 if configured.returncode==0:
  with(results/'build.log').open('w')as log:
   child=subprocess.Popen(command,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
   try:code=child.wait(timeout=max(1,900-(time.monotonic()-start)))
   except subprocess.TimeoutExpired:
    os.killpg(child.pid,signal.SIGTERM)
    try:child.wait(timeout=3)
    except subprocess.TimeoutExpired:os.killpg(child.pid,signal.SIGKILL);child.wait()
    code=124
 result={'configure_command':configure,'configure_exit':configured.returncode,'build_command':command,'build_exit':code,'build_wall_s':time.monotonic()-start,'budget_s':900,'jobs':1,'frozen_inputs_sha256':hashes,'inputs_unchanged':all(sha(Path(p))==digest for p,digest in hashes.items()),'new_source_algorithm_changes':False,'reused_backend_source_and_binary':'authored-stage exact source/math with two metadata observers'}
 (results/'build.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result))
 return 0 if configured.returncode==code==0 and result['inputs_unchanged']else 1


if __name__=='__main__':raise SystemExit(main())
