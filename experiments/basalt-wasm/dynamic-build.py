"""Original additive component build; serial, bounded, unchanged upstream math."""
from pathlib import Path
import argparse, hashlib, importlib.util, json, os, signal, subprocess, time

def main():
 p=argparse.ArgumentParser();p.add_argument('--external',required=True);p.add_argument('--tools',required=True);p.add_argument('--source-cache',required=True);a=p.parse_args()
 here=Path(__file__).resolve().parent;repo=here.parents[1];root=Path(a.external).resolve();cache=Path(a.source_cache).resolve()
 if root==repo or repo in root.parents:raise ValueError('External build only')
 root.mkdir(parents=True,exist_ok=True)
 if any((root/n).exists()for n in ['dynamic-native','dynamic.wasm','dynamic-build.json']):raise ValueError('Use a fresh output directory')
 for name,pin in [('source','0f3b2b52c807f70ff4e2973ce253c73329eea7bc'),('headers','aa441ba3e51050c47ba1902537792a2e4db7e43d')]:
  if subprocess.check_output(['git','-C',str(cache/name),'rev-parse','HEAD'],text=True).strip()!=pin or subprocess.check_output(['git','-C',str(cache/name),'status','--porcelain'],text=True):raise ValueError('Original source pin changed')
 spec=importlib.util.spec_from_file_location('original_build',here/'build.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
 dependencies=module.verify_dependencies(cache)
 includes=[cache/'headers/include',cache/'deps/eigen-extracted/eigen-5.0.1',cache/'deps/sophus-extracted/Sophus-1.24.6']
 common=['-std=c++17','-O1','-DEIGEN_DONT_PARALLELIZE',*[v for d in includes for v in ['-I',str(d)]],str(here/'dynamic.cpp')]
 tool=Path(a.tools)/'toolchain/wasi-sdk-27.0-x86_64-linux/bin/clang++'
 archive=Path(a.tools)/'wasi-sdk-27.0-x86_64-linux.tar.gz'
 archive_hash=hashlib.sha256(archive.read_bytes()).hexdigest()
 if archive_hash!='b7d4d944c88503e4f21d84af07ac293e3440b1b6210bfd7fe78e0afd92c23bc2':raise ValueError('Official SDK archive pin changed')
 exports=['bp_scratch','bp_reset','bp_accept','bp_dynamic_predict','bp_value','bp_rotation_value','bp_watermark_decimal']
 commands=[['g++',*common,'-DDYNAMIC_NATIVE_MAIN','-o',str(root/'dynamic-native')],[str(tool),*common,'-fno-exceptions','-mexec-model=reactor','-Wl,--export-memory','-Wl,--initial-memory=16777216',*[f'-Wl,--export={s}'for s in exports],'-o',str(root/'dynamic.wasm')]]
 out={'scope':'authored nonzero gyro component only; no phone/carry/VIO','dependencies':dependencies,'budget_s':600,'serial_compilers':1,'builds':[],'source':{}}
 out['tool']={'archive_sha256':archive_hash,'compiler_sha256':hashlib.sha256(tool.read_bytes()).hexdigest(),'version':subprocess.check_output([str(tool),'--version'],text=True),'native_version':subprocess.check_output(['g++','--version'],text=True)}
 for name in ['component.cpp','dynamic.cpp','dynamic-protocol.md','dynamic-build.py','dynamic-check.cjs']:
  b=(here/name).read_bytes();out['source'][name]={'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
 start=time.monotonic()
 for i,command in enumerate(commands):
  before=time.monotonic();log=root/f'dynamic-compile-{i}.log'
  with log.open('w')as stream:
   child=subprocess.Popen(command,stdout=stream,stderr=subprocess.STDOUT,start_new_session=True)
   try:code=child.wait(timeout=max(1,600-(time.monotonic()-start)))
   except subprocess.TimeoutExpired:os.killpg(child.pid,signal.SIGKILL);code=child.wait();out['timed_out']=True
  out['builds'].append({'command':command,'exit_code':code,'duration_s':time.monotonic()-before,'log_sha256':hashlib.sha256(log.read_bytes()).hexdigest()})
  if code:break
 out['duration_s']=time.monotonic()-start
 for name in ['dynamic-native','dynamic.wasm']:
  if(root/name).exists():
   b=(root/name).read_bytes();out[name]={'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
 (root/'dynamic-build.json').write_text(json.dumps(out,indent=2)+'\n')
 print(json.dumps(out));return 0 if len(out['builds'])==2 and all(d['exit_code']==0 for d in out['builds'])else 1
if __name__=='__main__':raise SystemExit(main())
