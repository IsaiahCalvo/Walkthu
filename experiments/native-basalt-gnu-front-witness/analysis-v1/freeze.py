# SPDX-License-Identifier: MIT
"""Seal actual-runtime metadata into a new postproof plan. No raw/GT body read."""
import argparse,ast,hashlib,json,sys
from pathlib import Path
H=Path(__file__).resolve().parent;BASE=H.parent;ROOT=Path('/workspace/scratch/indoor-runtime');M=1024**2
OUT=Path('/workspace/scratch/native-basalt-gnu-front-witness-external/analysis-v2')
RUNTIME=Path('/workspace/scratch/native-basalt-gnu-front-witness-external/runtime-v3')
def pin(path):
 p=Path(path);h=hashlib.sha256();n=0
 with p.open('rb')as f:
  for b in iter(lambda:f.read(M),b''):h.update(b);n+=len(b)
 return {'path':str(p.absolute()),'bytes':n,'sha256':h.hexdigest(),'realpath':str(p.resolve())}
def authenticated(path,wanted):
 b=Path(path).read_bytes()
 if hashlib.sha256(b).hexdigest()!=wanted:raise ValueError('independently-pinned-runtime-metadata')
 return json.loads(b)
def main():
 q=argparse.ArgumentParser();q.add_argument('--runtime-worker-sha256',required=True);q.add_argument('--runtime-owner-sha256',required=True);q.add_argument('--tool-observation',required=True);q.add_argument('--tool-observation-sha256',required=True);a=q.parse_args()
 if (H/'plan-v2.json').exists()or (H/'sealed-analysis-plan-v2.json').exists():raise ValueError('fresh-analysis-plan-only')
 runtime=authenticated(RUNTIME/'worker.json',a.runtime_worker_sha256);outer=authenticated(RUNTIME/'owner/receipt.json',a.runtime_owner_sha256);tool=authenticated(a.tool_observation,a.tool_observation_sha256)
 if runtime['status']!='passed'or runtime['frames']!=601 or runtime['actual_consumer_exit']!=0 or not runtime['source_unchanged']or runtime['actual_consumer_pid']<=0:raise ValueError('actual-runtime-success-required')
 if outer['job_passed']is not True or outer['inner_receipt_verified']is not True or outer['job_exit']!=0 or outer['job_cleanup']['remaining']:raise ValueError('actual-owner-success-required')
 if tool['actual_tool_exit']!=0 or tool['outer_status']!='passed'or tool['final_owned']:raise ValueError('actual-tool-and-final-owned-required')
 terminal=tool['outer_result']
 if terminal['status']!='passed'or terminal['actual_inner_exit']!=0 or terminal['publisher_exit']!=0 or terminal['final_owned']or terminal['publication']['sha256']!=a.runtime_owner_sha256 or Path(terminal['publication']['receipt']).resolve()!=(RUNTIME/'owner/receipt.json').resolve()or not terminal['publication']['job_passed']or not terminal['publication']['inner_receipt_verified']:raise ValueError('runtime-tool-to-exact-outer-receipt-join')
 rp=json.loads((BASE/'runtime-v3/plan.json').read_bytes());old=json.loads((BASE/'adapter-controls/plan-v2.json').read_bytes());pins=dict(rp['pins'])
 for path,value in old['source_pins'].items():
  # Current CLI is a deliberate serialization-only extension after the13-pass;
  # its new bytes must pass strict types in this stage before saved-file read.
  pins[path]={k:pin(path)[k]for k in ['bytes','sha256','realpath']}if path==str(BASE/'analysis-cli.ts')else value
 for path in [H/'run.py',H/'freeze.py',H/'README.md',BASE/'runtime-v3/plan.json',RUNTIME/'worker.json',RUNTIME/'owner/receipt.json',Path(a.tool_observation)]:pins[str(path.absolute())]={k:pin(path)[k]for k in ['bytes','sha256','realpath']}
 for path in H.glob('*.py'):ast.parse(path.read_text(),filename=str(path))
 protocol={**runtime['protocol'],'path':str(RUNTIME/'protocol.jsonl')}
 sealed={'schema':'walkthu-GNU-v2-sealed-analysis-plan/v1','estimatorExecution':False,'GTRead':False,'frames':601,'prefixes':[1,8,32,128,300],'emitRawVerified':True,'sourcePins':pins,'runtimeReceipt':pin(RUNTIME/'worker.json'),'runtimeOuterReceipt':pin(RUNTIME/'owner/receipt.json'),'runtimeToolObservation':pin(a.tool_observation),'case':rp['case'],'elf':rp['elf'],'protocolLog':protocol}
 (H/'sealed-analysis-plan-v2.json').write_text(json.dumps(sealed,indent=2)+'\n');sp=pin(H/'sealed-analysis-plan-v2.json');pins[sp['path']]={k:sp[k]for k in ['bytes','sha256','realpath']}
 node=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node');tsc=ROOT/'node_modules/typescript/lib/tsc.js';esbuild=ROOT/'node_modules/esbuild/bin/esbuild'
 jobs=[{'name':'strict-types','argv':[str(node),'--max-old-space-size=384',str(tsc),'--noEmit','--strict','--skipLibCheck','--target','ES2022','--module','commonjs','--moduleResolution','node','--esModuleInterop','--types','node','--typeRoots',str(ROOT/'node_modules/@types'),'--lib','ES2022,DOM',str(BASE/'analysis-core.ts'),str(BASE/'analysis-cli.ts')],'cap_s':45},
 {'name':'bundle','argv':[str(esbuild),str(BASE/'analysis-cli.ts'),'--bundle','--platform=node','--target=node22','--format=cjs','--outfile='+str(OUT/'analysis.cjs'),'--metafile='+str(OUT/'tests.meta.json')],'cap_s':15},
 {'name':'analysis','argv':[str(node),'--max-old-space-size=384',str(OUT/'analysis.cjs'),sp['path'],sp['sha256'],str(OUT/'results')],'cap_s':120}]
 p={'schema':'walkthu-GNU-v2-post-runtime-owned-analysis/v1','output':str(OUT),'cwd':str(ROOT),'source_pins':pins,'entry_sha256':pin(H/'run.py')['sha256'],'commands':jobs,'whole_s':180,'budgets_s':[155,10,10,5],'cpu':3,'node_heap_MiB':384,'own_forecast_bytes':512*M,'output_cap_bytes':192*M,'GT_or_estimator_execution':False,'raw_reference_access':False,'actual_sealed_saved_protocol_read':True,'prefixes':sealed['prefixes'],'prefix_records':469,'all601_raw_hook_required':True,'runtime_metadata_independently_authenticated':True}
 (H/'plan-v2.json').write_text(json.dumps(p,indent=2)+'\n');print(json.dumps({'owner_plan_sha256':pin(H/'plan-v2.json')['sha256'],'sealed_analysis_plan_sha256':sp['sha256'],'source_pins':len(pins),'actual_saved_rows_or_GT_read':False}))
if __name__=='__main__':main()
