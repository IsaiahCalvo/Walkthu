# SPDX-License-Identifier: MIT
"""No numerical imports or image decode. Fresh plan; originals unchanged."""
import hashlib,json,pathlib
HERE=pathlib.Path(__file__).resolve().parent
BASE=pathlib.Path('/workspace/scratch/ordinal-monocular-public320-source/experiments/ordinal-monocular-public-replay/streaming320/long601')
def sha(body):return hashlib.sha256(body).hexdigest()
def pin(path):
 p=pathlib.Path(path);body=p.read_bytes();return {'path':str(p),'realpath':str(p.resolve()),'bytes':len(body),'sha256':sha(body)}
def main():
 base=json.loads((BASE/'plan.json').read_text())
 original=(BASE/'producer.py').read_text();derived=(HERE/'producer201.py').read_text()
 assert derived.replace("COUNTS={'nominal':201}","COUNTS={'nominal':601,'prefix':301,'empty':1,'frozen':2}")==original
 inventory=json.loads((BASE/'results/actual905-v1/external-inventory.json').read_text())['files'];nominal=next(item for item in inventory if item['path'].endswith('/nominal.jsonl'))
 assert pin(nominal['path'])=={k:nominal[k]for k in ['path','realpath','bytes','sha256']}
 paths=[pathlib.Path(item['path'])for item in base['source_inputs']]+[pathlib.Path(p)for p in base['cached_runtime_input_metadata']]+[pathlib.Path(item['path'])for item in base['tools'].values()]+[pathlib.Path(item['path'])for item in base['frames'][:201]]+[pathlib.Path(base['calibration']['path']),pathlib.Path(base['camera_csv']['path']),BASE/'plan.json',BASE/'producer.py',BASE/'results/actual905-v1/completed-proof.json',BASE/'results/actual905-v1/external-inventory.json',pathlib.Path(nominal['path'])]+list(HERE.glob('*.mjs'))+list(HERE.glob('*.py'))
 plan={'schema':'walkthu-frontend-diagnostic-first201/v1','status':'source-prepared-runtime-held','JSON_is_execution_authorization':False,'pins':[pin(p)for p in sorted(set(paths))], 'frames':base['frames'][:201], 'calibration':base['calibration'],'virtual_K':base['virtual_K'],'pixel_transform_id':base['pixel_transform_id'],'processing_sha256':sha(derived.encode()),'producer_path':str(HERE/'producer201.py'),'python':base['python'],'node':base['tools']['node']['path'],'tracker_path':base['tracker_path'],'observation_adapter_path':base['observation_adapter_path'],'local_port_path':base['local_port_path'],'baseline_nominal':{k:nominal[k]for k in ['path','realpath','bytes','sha256']},'limits':{'whole_seconds':90,'work_seconds':75,'own_forecast_bytes':512*1024**2,'other_growth_bytes':6*1024**3,'memory_floor_bytes':1024**3,'tmp_reserve_bytes':512*1024**2,'output_cap_bytes':8*1024**2},'producer_derivation':{'original':pin(BASE/'producer.py'),'change':"COUNTS={'nominal':601,'prefix':301,'empty':1,'frozen':2} -> COUNTS={'nominal':201}",'exact_inverse':True},'source_scope':'Pinned full201 images/calibration/CSV, canonical frontend+adapter+port, original905 provenance, existing explicit Python/NumPy/OpenCV extension+module metadata and own source. OS/stdlib/DSO transitive closure remains unknown; no numerical or GT import during freeze. Raw sourceNs stay only in pinned public plan, no coordinates emitted.'}
 body=(json.dumps(plan,indent=2,sort_keys=True)+'\n').encode()
 with(HERE/'plan.json').open('xb')as stream:stream.write(body)
 print(json.dumps({'sha256':sha(body),'pins':len(plan['pins']),'bytes':len(body)}))
if __name__=='__main__':main()
