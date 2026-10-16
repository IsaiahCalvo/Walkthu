"""MIT. Source-only closure preparation. Reuses sensor/artifact pins without reading their bodies."""
import hashlib,json
from pathlib import Path
HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent.parent
PUBLIC=HERE.parent.parent/'public-worker-vio'
def selected(file,role):
 b=file.read_bytes();return {'path':str(file),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'role':role}
def main():
 old=json.loads((PUBLIC/'source-pins.json').read_text())
 native=json.loads((HERE.parent/'source-freeze.json').read_text())
 known={e['path']:e for e in old['sources']}
 for group in ('control_inputs','runtime_source_declarations','additional_runtime_inputs'):
  for e in native[group]:known[e['path']]=e
 for file in sorted(HERE.rglob('*')):
  if file.is_file() and file.name not in ('source-pins.json','source-freeze.json') and 'results' not in file.relative_to(HERE).parts and '__pycache__' not in file.parts:
   known[str(file)]=selected(file,'owned-public-observer-source')
 provider=Path(native['provider_source_binding']);known[str(provider)]=selected(provider,'actual-shared-provider-source-'+native['provider_source_commit'][:7])
 module=json.loads((HERE/'plan.json').read_text())['module'];module['role']='module'
 pins={'status':'Frozen fixed method; no new public outputs; source controls separately recorded','execution_tree':str(HERE),'provider_source_binding':str(provider),'provider_source_commit':native['provider_source_commit'],'original_public_source_freeze_sha256':hashlib.sha256((PUBLIC/'source-pins.json').read_bytes()).hexdigest(),'sources':[known[k]for k in sorted(known)],'runtimeArtifacts':[module]+[e for e in old['runtimeArtifacts']if e['role']in('calibrationShape','config')],'toolclosure_limit':'selected tools/source/browser package descriptors; not complete OS/Chromium executable closure','cases':{'nominal':121,'prefix':60,'empty':1,'frozen':2},'native_qualified_positions':0}
 out=HERE/'source-pins.json';out.write_text(json.dumps(pins,indent=2)+'\n');print(hashlib.sha256(out.read_bytes()).hexdigest())
if __name__=='__main__':main()
