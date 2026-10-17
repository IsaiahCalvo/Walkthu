"""MIT. Source-only reversible glue derivation; no compiler or estimator imports."""
from pathlib import Path
import argparse,difflib,hashlib,json
HERE=Path(__file__).resolve().parent
BASE=Path('/workspace/scratch/indoor-runtime')
GEN=Path('/tmp/walkthu-basalt-generic-context-external/source-9a714e43-0617-41c9-a930-55b4ba4bed14')
CONT=Path('/tmp/walkthu-basalt-solver-health-external/continuity-prepared-final-v1')
CACHE=Path('/workspace/scratch/basalt-runtime-external')
sha=lambda b:hashlib.sha256(b).hexdigest()
def generate(out):
 pins=json.loads((HERE/'cached-inputs.json').read_bytes())
 for p,value in pins['files'].items():
  b=Path(p).read_bytes()
  if len(b)!=value['bytes'] or sha(b)!=value['sha256']:raise ValueError('pinned-source-drift:'+p)
 out.mkdir(parents=True,exist_ok=False);records=[]
 def port(source,name,changes,append):
  raw=source.read_text();text=raw
  for a,b in changes:
   if text.count(a)!=1:raise ValueError('nonunique-source-anchor:'+name)
   text=text.replace(a,b,1)
  reverse=text
  for a,b in reversed(changes):
   if reverse.count(b)!=1:raise ValueError('nonunique-reverse-anchor:'+name)
   reverse=reverse.replace(b,a,1)
  if reverse!=raw:raise ValueError('source-not-byte-reversible')
  final=text+'\n'+append.read_text();(out/name).write_text(final)
  records.append({'source':str(source),'sha256':sha(raw.encode()),'target':name,'target_sha256':sha(final.encode()),'changes':[{'from':a,'to':b}for a,b in changes],'append':str(append),'append_sha256':sha(append.read_bytes()),'equations_byte_preserved':True,'diff':''.join(difflib.unified_diff(raw.splitlines(True),text.splitlines(True),fromfile=str(source),tofile=name))})
 port(GEN/'reactor.cpp','backend.cpp',[
  ('#include "generic_context.h"','#include "native_context_adapter.h"'),
  ('loadCalibration("/run/calibration.json", mode == "mono")','loadCalibration(wb::models()->calibrationPath(), mode == "mono")'),
  ('config.load("/run/config.json");','config.load(wb::models()->configPath());'),
  ('value["generic_context"] = current->genericContext;','value["native_context"] = current->genericContext;'),
  ('{"generic_context",current->genericContext}','{"native_context",current->genericContext}')
 ],HERE/'src/backend_batch.inc')
 front=BASE/'experiments/basalt-frontend-pipeline/wasi/frontend.cpp'
 port(front,'frontend.cpp',[
  ('#include "common.h"','#include "common.h"\n#include "model_store.hpp"'),
  ('loadCalibration("/run/calibration.json",true)','loadCalibration(wb::models()->calibrationPath(),true)'),
  ('config.load("/run/config.json");','config.load(wb::models()->configPath());'),
  ('walkthu-basalt-wasi-frontend-v1','walkthu-basalt-native-frontend-v1')
 ],HERE/'src/frontend_batch.inc')
 # Existing generic residual context adapter is copied as source, never modified.
 (out/'residual_integration.h').write_bytes((GEN/'residual_integration.h').read_bytes())
 (out/'derivation.json').write_text(json.dumps({'schema':'walkthu-native-jni-glue-derivation/v1','ports':records,'math_modified':False,'compiled':False},indent=2)+'\n')
 if any(not p.is_file()for p in [CONT/'sqrt_keypoint_vio.cpp',CONT/'bridge.cpp',CONT/'residual_bridge.cpp']):raise ValueError('cached-actual-collector-source-missing')
 roots={'WB_REPO_ROOT':BASE,'WB_CACHE':CACHE,'WB_CONT':CONT,'WB_FRONT_PORT':Path('/workspace/scratch/basalt-browser-frontend-external'),'WB_WASM_PORT':Path('/workspace/scratch/basalt-vio-wasm-external/port'),'WB_INCREMENTAL_PORT':Path('/workspace/scratch/basalt-vio-incremental-external/port')}
 (out/'inputs.cmake').write_text('\n'.join('set('+k+' "'+str(v)+'")'for k,v in roots.items())+'\n')
 return records
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);a=p.parse_args();r=generate(a.output.resolve());print(json.dumps({'generated_glue':len(r),'compiled':False,'math_changed':False}))
