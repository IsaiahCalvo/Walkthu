"""MIT. Preserve first failure and freeze only existing objects plus corrected link."""
from pathlib import Path
import hashlib,json
H=Path(__file__).resolve().parent.parent
C=H/'continuation'
OLD=Path('/tmp/walkthu-basalt-frontend-pipeline-external/wasi-frontend-build-8c444018-ae85-484c-8aca-fb78bd786766')
def pin(p):
 p=Path(p);return {'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def main():
 p=json.loads((H/'plan.json').read_text());receipt=json.loads((OLD/'receipt.json').read_text())
 if receipt['status']!='failed' or len(receipt['commands'])!=5 or any(x['exit_code'] for x in receipt['commands'][:4]) or receipt['commands'][4]['exit_code']!=1:raise ValueError('unexpected-first-attempt')
 cmd=[v.replace('@OUTPUT@/frontend.o',str(OLD/'frontend.o')).replace('@OUTPUT@/scalar-fast.o',str(OLD/'scalar-fast.o')).replace('@OUTPUT@/grid-detect.o',str(OLD/'grid-detect.o')).replace('/unit-13.o','/unit-12.o') for v in p['commands'][-1]]
 inputs=[pin(OLD/n) for n in ['frontend.o','scalar-fast.o','grid-detect.o','frontend.d','scalar-fast.d','grid-detect.d','receipt.json']]+[pin('/workspace/scratch/basalt-vio-wasm-external/unit-12.o')]
 p.update(schema='walkthu-original-basalt-wasi-frontend-exact-cache-link-v1',status='frozen-before-continuation',commands=[cmd],preserved_depfiles=[str(OLD/n) for n in ['frontend.d','scalar-fast.d','grid-detect.d']],new_target_tus=0,continuation_whole_s=180,continuation_execution_s=160,prior_failed_process_wall_s=309.55403884500265,prior_failed_candidate_wall_s=307.61174792799284,config_object_mapping='UNITS[12] maps to target unit-12.o in zero-based build.py; prior unit-13.o was system_utils and remains failed',reused_config_object=inputs[-1],preserved_inputs=inputs)
 p['known_sha256'].update({v['path']:v['sha256'] for v in inputs})
 p['sources'] += [pin(H/'plan.json')]+[pin(x) for x in sorted(C.iterdir()) if x.is_file() and x.name!='plan.json']
 (C/'plan.json').write_text(json.dumps(p,indent=2)+'\n')
 print(hashlib.sha256((C/'plan.json').read_bytes()).hexdigest())
if __name__=='__main__':main()
