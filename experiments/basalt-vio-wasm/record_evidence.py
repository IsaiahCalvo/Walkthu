"""Original MIT: persist only whitelisted aggregate build metadata and source/object/log hashes."""
import argparse,json
from pathlib import Path
from prepare import HERE,sha

def main():
 p=argparse.ArgumentParser();p.add_argument('--external',required=True);args=p.parse_args();root=Path(args.external).resolve()
 result=HERE/'results';result.mkdir(exist_ok=True)
 names=['build.json','prepared.json','prepared-before-amendment-1.json','cache-migration-1.json','budget-origin.json']
 for name in names:
  source=root/name
  if source.exists():(result/name).write_bytes(source.read_bytes())
 out={'scope':'derived build/plumbing outcomes only, no sensor/feature/pose/GT rows','source_files':{},'external_artifacts':{},'logs':{},
  'full_estimator_built':json.loads((root/'build.json').read_text()).get('completed_estimator',False),
  'estimator_replay_executed':(root/'execution.json').exists(),'physical_phone_qualification':False,
  'compiler_coordination':'one orchestration pause raced with child launch; possible core rebuild overlap retained, not universal nonoverlap'}
 for path in sorted(HERE.rglob('*')):
  if path.is_file() and 'results' not in path.parts and '__pycache__' not in path.parts:out['source_files'][str(path.relative_to(HERE))]=sha(path)
 for path in sorted(root.glob('unit-*.o')):out['external_artifacts'][path.name]={'sha256':sha(path),'bytes':path.stat().st_size}
 for name in ['exception-control.wasm','shim-control','unit-cache.json','serial-handoff.json','serial-handoff-original.json','execution.json','preflight-failure.json','execution-preflight-failure.json']:
  path=root/name
  if path.exists():out['external_artifacts'][name]={'sha256':sha(path),'bytes':path.stat().st_size}
 for path in sorted(root.glob('*.log')):out['logs'][path.name]={'sha256':sha(path),'bytes':path.stat().st_size}
 out['aggregate_files']={path.name:sha(path) for path in sorted(result.glob('*.json')) if path.name!='manifest.json'}
 (result/'manifest.json').write_text(json.dumps(out,indent=2)+'\n');print(json.dumps({'full_estimator_built':out['full_estimator_built'],'estimator_replay_executed':out['estimator_replay_executed'],'objects':len(list(root.glob('unit-*.o'))),'manifest_sha256':sha(result/'manifest.json')}))
if __name__=='__main__':main()
