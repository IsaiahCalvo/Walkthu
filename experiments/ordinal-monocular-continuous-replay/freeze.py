# SPDX-License-Identifier: MIT
"""Hashes only: no numerical imports, image decoding or geometry execution."""
import hashlib,json,pathlib
HERE=pathlib.Path(__file__).resolve().parent
MAIN=pathlib.Path('/workspace/scratch/indoor-runtime')
DIAG=MAIN/'experiments/ordinal-monocular-frontend-diagnostics'
BASE=pathlib.Path('/workspace/scratch/ordinal-monocular-public320-source/experiments/ordinal-monocular-public-replay/streaming320/long601')
def sha(body):return hashlib.sha256(body).hexdigest()
def pin(path):
 p=pathlib.Path(path);body=p.read_bytes();return {'path':str(p),'realpath':str(p.resolve()),'bytes':len(body),'sha256':sha(body)}
def main():
 original_plan=json.loads((DIAG/'plan.json').read_text());base=json.loads((BASE/'plan.json').read_text())
 for held in original_plan['pins']:
  assert pin(held['path'])==held, 'canonical201-source-changed'
 producer=(HERE/'producer.py').read_text();original=(DIAG/'producer201.py').read_text()
 assert producer.replace("COUNTS={'nominal':201,'prefix':101,'empty':1,'frozen':2}","COUNTS={'nominal':201}")==original
 inventory=json.loads((BASE/'results/actual905-v1/external-inventory.json').read_text())['files']
 baselines={}
 for name,rows in [('nominal',601),('prefix',301),('empty',1),('frozen',2)]:
  item=next(item for item in inventory if item['path'].endswith('/'+name+'.jsonl'))
  held={k:item[k]for k in ['path','realpath','bytes','sha256']};assert pin(held['path'])==held
  baselines[name]={**held,'rows':rows}
 tracker=MAIN/'experiments/visual-features/continuous-tracker.js'
 declaration={'id':'visual-feature-continuous-quota60-v1','qualification':'software-processing-declaration-not-acquisition-attestation','minimumCurrentSupport':30,'futurePoolTarget':60,'initialSeedMaximum':80,'deferredUntilFutureFlow':True}
 processing={'declaration':declaration,'trackerSha256':pin(tracker)['sha256'],'producerSha256':sha(producer.encode())}
 diag_inventory=json.loads((DIAG/'results/actual201-v1/external-inventory.json').read_text())['files']
 diag=next(p for p in diag_inventory if p['path'].endswith('/diagnostics.jsonl'))
 assert pin(diag['path'])['sha256']==diag['sha256']
 paths=[pathlib.Path(p['path'])for p in original_plan['pins']]+[pathlib.Path(p['path'])for p in baselines.values()]+[tracker,tracker.with_suffix('.d.ts'),MAIN/'experiments/visual-features/continuous-tracker-actual-v1-receipt.json',MAIN/'experiments/visual-features/continuous-tracker-plan.json',pathlib.Path(diag['path']),DIAG/'results/actual201-v1/receipt.json',DIAG/'results/actual201-v1/external-inventory.json',HERE/'authored8-proof.json',HERE/'source-controls-plan.json']+list(HERE.glob('*.mjs'))+list(HERE.glob('*.py'))
 plan={'schema':'walkthu-continuous-frontend-first201/v1','status':'source-prepared-runtime-held','JSON_is_execution_authorization':False,'pins':[pin(p)for p in sorted(set(paths))],'frames':original_plan['frames'],'calibration':base['calibration'],'virtual_K':base['virtual_K'],'pixel_transform_id':base['pixel_transform_id'],'processing_sha256':sha(json.dumps(processing,separators=(',',':')).encode()),'processingIdentityInputs':processing,'processingDeclaration':declaration,'producer_path':str(HERE/'producer.py'),'python':original_plan['python'],'node':original_plan['node'],'tracker_path':str(tracker),'observation_adapter_path':original_plan['observation_adapter_path'],'local_port_path':original_plan['local_port_path'],'diagnostic_adapter_path':str(DIAG/'diagnostic-adapter.mjs'),'baseline_processing_sha256':base['processing_sha256'],'baselines':baselines,'counts':{'nominal':201,'prefix':101,'empty':1,'frozen':2},'limits':{'whole_seconds':90,'work_seconds':75,'own_forecast_bytes':512*1024**2,'other_growth_bytes':4*1024**3,'memory_floor_bytes':1024**3,'tmp_reserve_bytes':512*1024**2,'workspace_reserve_bytes':128*1024**2,'output_cap_bytes':16*1024**2},'producer_derivation':{'original':pin(DIAG/'producer201.py'),'change':"COUNTS={'nominal':201} -> COUNTS={'nominal':201,'prefix':101,'empty':1,'frozen':2}",'exact_inverse':True},'scope':'Only same FIRST201 provided camera0 pixels and fresh101/empty1/frozen2. Canonical math, pixel remap, K and thresholds unchanged. Original905/actual201 diagnostics retained. All coordinates/raw feature rows external only. Hash-only freeze reads imagebytes but does not decode/import numerical modules. Runtime stdlib/OS/transitive DSO closure unknown.'}
 body=(json.dumps(plan,indent=2)+'\n').encode()
 with(HERE/'plan.json').open('xb')as stream:stream.write(body)
 print(json.dumps({'sha256':sha(body),'pins':len(plan['pins']),'bytes':len(body),'processingSha256':plan['processing_sha256']}))
if __name__=='__main__':main()
