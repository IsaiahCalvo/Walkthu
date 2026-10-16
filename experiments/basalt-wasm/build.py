"""Serial bounded native/WASI component compilation, external outputs only."""
from pathlib import Path
import argparse, hashlib, json, subprocess, time, os, signal, tarfile

def verify_dependencies(cache):
 pins=[('eigen','eigen-5.0.1','e9c326dc8c05cd1e044c71f30f1b2e34a6161a3b6ecf445d56b53ff1669e3dec'),('sophus','Sophus-1.24.6','3f3098bdac2c74d42a921dbfb0e5e4b23601739e35a1c1236c2807c399da960c')]
 result=[]
 for name,folder,expected in pins:
  archive=cache/'deps'/(name+'.tar.gz')
  if hashlib.sha256(archive.read_bytes()).hexdigest()!=expected:raise ValueError('Pinned dependency archive changed')
  directory=cache/'deps'/(name+'-extracted');count=0
  with tarfile.open(archive,'r:gz')as tar:
   for member in tar:
    if not member.isfile():continue
    target=(directory/member.name).resolve()
    if directory.resolve()not in target.parents or not member.name.startswith(folder+'/'):raise ValueError('Dependency path')
    if hashlib.sha256(tar.extractfile(member).read()).digest()!=hashlib.sha256(target.read_bytes()).digest():raise ValueError('Dependency extraction changed')
    count+=1
  result.append({'name':name,'archive_sha256':expected,'regular_files_verified':count})
 return result

def main():
 p=argparse.ArgumentParser();p.add_argument('--external',required=True);p.add_argument('--source-cache',required=True);args=p.parse_args()
 root=Path(args.external).resolve();cache=Path(args.source_cache).resolve();here=Path(__file__).resolve().parent;repo=here.parents[1]
 if root==repo or repo in root.parents:raise ValueError('Build stays outside Git')
 for folder,pin in [('source','0f3b2b52c807f70ff4e2973ce253c73329eea7bc'),('headers','aa441ba3e51050c47ba1902537792a2e4db7e43d')]:
  if subprocess.check_output(['git','-C',str(cache/folder),'rev-parse','HEAD'],text=True).strip()!=pin or subprocess.check_output(['git','-C',str(cache/folder),'status','--porcelain'],text=True):raise ValueError('Upstream source pin/cleanliness')
 dependencies=verify_dependencies(cache)
 includes=[cache/'headers/include',cache/'deps/eigen-extracted/eigen-5.0.1',cache/'deps/sophus-extracted/Sophus-1.24.6']
 common=['-std=c++17','-O1','-DEIGEN_DONT_PARALLELIZE',*[v for path in includes for v in ['-I',str(path)]],str(here/'component.cpp')]
 tool=root/'toolchain/wasi-sdk-27.0-x86_64-linux/bin/clang++'
 exports=['bp_scratch','bp_reset','bp_accept','bp_predict','bp_value','bp_watermark_decimal']
 commands=[['g++',*common,'-DNATIVE_MAIN','-o',str(root/'component-native')],[str(tool),*common,'-fno-exceptions','-mexec-model=reactor','-Wl,--export-memory','-Wl,--initial-memory=16777216',*[f'-Wl,--export={s}' for s in exports],'-o',str(root/'component.wasm')]]
 for name in ['component-native','component.wasm']:(root/name).unlink(missing_ok=True)
 start=time.monotonic();out={'scope':'actual unchanged Basalt preintegration component, original CABI/guards only; authored input; no VIO/device qualification','dependencies':dependencies,'serial_compilers':1,'budget_s':600,'builds':[]}
 for i,command in enumerate(commands):
  log=root/f'compile-{i}.log';before=time.monotonic()
  with log.open('w')as stream:
   process=subprocess.Popen(command,stdout=stream,stderr=subprocess.STDOUT,start_new_session=True)
   try:code=process.wait(timeout=max(1,600-(time.monotonic()-start)))
   except subprocess.TimeoutExpired:
    os.killpg(process.pid,signal.SIGKILL);code=process.wait();out['timed_out']=True
  out['builds'].append({'command':command,'exit_code':code,'duration_s':time.monotonic()-before,'log_sha256':hashlib.sha256(log.read_bytes()).hexdigest()})
  if code!=0:break
 out['duration_s']=time.monotonic()-start
 out['source_sha256']=hashlib.sha256((here/'component.cpp').read_bytes()).hexdigest()
 for name in ['component-native','component.wasm']:
  path=root/name
  if path.exists():out[name]={'bytes':path.stat().st_size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}
 (root/'build.json').write_text(json.dumps(out,indent=2)+'\n');print(json.dumps(out))
 return 0 if len(out['builds'])==2 and all(x['exit_code']==0 for x in out['builds']) else 1
if __name__=='__main__':raise SystemExit(main())
