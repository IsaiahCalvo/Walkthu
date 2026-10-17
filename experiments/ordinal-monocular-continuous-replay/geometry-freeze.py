# SPDX-License-Identifier: MIT
"""Hash-only freeze: exact existing geometry and actual sealed feature journals."""
import hashlib,json,pathlib
HERE=pathlib.Path(__file__).resolve().parent
ROOT=HERE.parents[1]
BASE=pathlib.Path('/workspace/scratch/ordinal-monocular-public320-source/experiments/ordinal-monocular-public-replay/streaming320/long601')
def sha(body):return hashlib.sha256(body).hexdigest()
def pin(path):
 p=pathlib.Path(path);b=p.read_bytes();return {'path':str(p),'realpath':str(p.resolve()),'bytes':len(b),'sha256':sha(b)}
def main():
 frontend=json.loads((HERE/'plan.json').read_text());old=json.loads((BASE/'plan.json').read_text())
 assert sha((HERE/'plan.json').read_bytes())=='16a6adde191ba165bcf40cf9acb4a3bca267f44184b7cde08750d8b0acefc6e1'
 for item in frontend['pins']:assert pin(item['path'])==item,'frontend-source-pin-changed'
 prerequisite=json.loads((HERE/'geometry-authored9-proof.json').read_text())
 assert prerequisite['passed']==9 and prerequisite['failed']==0 and prerequisite['success']is True and not prerequisite['outerPythonEpochPresent']
 receipt=json.loads((HERE/'results/actual305-v1/receipt.json').read_text());post=json.loads((HERE/'results/actual305-v1/postcheck.json').read_text())
 assert receipt['status']=='passed'and receipt['source_final_held']and receipt['source_pre_post_held']and not post['knownEpochsRemaining']
 inventory=json.loads((HERE/'results/actual305-v1/external-inventory.json').read_text())['files'];journals={}
 for name,count in [('nominal',201),('prefix',101),('empty',1),('frozen',2)]:
  row=next(p for p in inventory if p['path'].endswith('/'+name+'.jsonl'))
  item={k:row[k]for k in ['path','realpath','bytes','sha256']};assert pin(item['path'])==item
  journals[name]={**item,'rows':count}
 backend=ROOT/'experiments/ordinal-monocular-public-replay/streaming320/backend'
 oldbackend=pathlib.Path(old['public_backend_path']).parents[1]
 localcode=sorted(p for p in backend.rglob('*')if p.is_file()and p.suffix in ['.mjs','.cjs'])
 for p in localcode:assert p.read_bytes()==(oldbackend/p.relative_to(backend)).read_bytes(),'old-numerical-body-changed'
 source=(HERE/'geometry-binding.mjs').read_text();original=(BASE/'adapter.mjs').read_text()
 assert source.replace("from '../ordinal-monocular-public-replay/streaming320/backend/","from '../backend/").replace('createContinuousOrdinalInput','createPublicOrdinalInput').replace('public-room1-continuous320-first201-','public-room1-streaming320-long601-')==original
 paths=[pathlib.Path(p['path'])for p in frontend['pins']]+localcode+[backend.parent/'normalize.mjs',HERE/'plan.json',HERE/'geometry-authored9-proof.json',HERE/'geometry-controls-plan.json',HERE/'results/actual305-v1/receipt.json',HERE/'results/actual305-v1/postcheck.json',HERE/'results/actual305-v1/external-inventory.json']+[pathlib.Path(p['path'])for p in journals.values()]+[HERE/name for name in ['geometry-binding.mjs','geometry-driver.mjs','geometry-run.py','geometry-observe.py','geometry-freeze.py']]
 result={'schema':'walkthu-continuous305-sealed-geometry/v1','status':'source-prepared-runtime-held','JSON_is_execution_authorization':False,'pins':[pin(p)for p in sorted(set(paths))],'cases':[{'name':name,'count':count}for name,count in frontend['counts'].items()],'frames':frontend['frames'],'calibration':frontend['calibration'],'virtual_K':frontend['virtual_K'],'pixel_transform_id':frontend['pixel_transform_id'],'processing_sha256':frontend['processing_sha256'],'processingDeclaration':frontend['processingDeclaration'],'journals':journals,'public_backend_path':str(backend/'ordinal-monocular-streaming-tracking/tracker.mjs'),'node':frontend['node'],'python':frontend['python'],'limits':{'whole_seconds':120,'work_seconds':100,'own_forecast_bytes':768*1024**2,'other_growth_bytes':4*1024**3,'memory_floor_bytes':1024**3,'tmp_reserve_bytes':512*1024**2,'workspace_reserve_bytes':128*1024**2,'output_cap_bytes':24*1024**2},'sourceInverse':{'binding':pin(BASE/'adapter.mjs'),'numericalBodiesIdentical':len(localcode),'originalBackend':str(oldbackend)},'scope':'All305 sealed actual feature reads; actual bootstrap/PnP/map owner with unchanged bodies. No PNG decoding, no GT/favourable offset/threshold changes. Independent prefix101 and empty/frozen require0poses. Raw source/pose/coordinates stay external. Source guards read source image bytes only for original checksum parity; OS/stdlib/transitive DSO closure unknown.'}
 body=(json.dumps(result,indent=2)+'\n').encode()
 with(HERE/'geometry-plan.json').open('xb')as f:f.write(body)
 print(json.dumps({'sha256':sha(body),'pins':len(result['pins']),'numericalBodiesIdentical':len(localcode),'bytes':len(body)}))
if __name__=='__main__':main()
