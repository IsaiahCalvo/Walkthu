# SPDX-License-Identifier: MIT
"""Feature-only exact input freeze. Inherits image checksums; never decodes images."""
import hashlib,json,pathlib
H=pathlib.Path(__file__).resolve().parent
P=H.parent/'ordinal-monocular-partial-replay'
B=pathlib.Path('/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/backend')
def digest(path):
 h=hashlib.sha256()
 with path.open('rb')as f:
  for b in iter(lambda:f.read(1048576),b''):h.update(b)
 return h.hexdigest()
def pin(path):
 p=pathlib.Path(path);return{'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':digest(p)}
def main():
 base=json.loads((P/'plan.json').read_text());pr=json.loads((H/'controls-proof.json').read_text());assert pr['actual_exit']==0 and pr['tests']==12 and pr['pass']==12
 assert pin(pr['receipt']['path'])==pr['receipt'];r=json.loads(pathlib.Path(pr['receipt']['path']).read_text());assert r['status']=='passed'and r['source_pre_post_final_held']and not r['remaining_owned']and not any(r['oom_deltas'].values())
 actual=json.loads((P/'results/actual305-v2/completed-proof.json').read_text());assert actual['actual_tool_exit']==0 and actual['source_pre_post_final_held']and actual['negative_false_poses']==0
 inventory=json.loads((P/'results/actual305-v2/external-inventory.json').read_text())['files'];journals={}
 for name,count in [('nominal',201),('prefix',101),('empty',1),('frozen',2)]:
  item=next(x for x in inventory if x['path'].endswith('/'+name+'.jsonl'));held=pin(item['path']);assert held['bytes']==item['bytes']and held['sha256']==item['sha256'];journals[name]=held
 paths=list(H.glob('*.py'))+list(H.glob('*.mjs'))+list(H.glob('*.json'))+list(B.rglob('*.mjs'))+list(B.rglob('*.cjs'))+[P/'geometry-binding.mjs',P/'plan.json',P/'results/actual305-v2/completed-proof.json',P/'results/actual305-v2/receipt.json',P/'results/actual305-v2/external-inventory.json',pathlib.Path(pr['receipt']['path']),pathlib.Path(base['node']),pathlib.Path(base['python']),pathlib.Path('/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/normalize.mjs')]+[pathlib.Path(x['path'])for x in journals.values()]
 plan={'schema':'walkthu-low-support12-sealed305/v1','status':'source-prepared-runtime-held','JSON_is_execution_authorization':False,'pins':[pin(p)for p in sorted(set(paths))],**{k:base[k]for k in ['frames','calibration','virtual_K','pixel_transform_id','python','node','processing_sha256','cases']},'journals':journals,'public_backend_path':str(H/'tracker.mjs'),'limits':{'whole_seconds':175,'work_seconds':150,'own_forecast_bytes':1024**3,'other_growth_bytes':4*1024**3,'memory_floor_bytes':1024**3,'tmp_reserve_bytes':512*1024**2,'workspace_reserve_bytes':128*1024**2,'output_cap_bytes':32*1024**2},'geometry_declaration':json.loads((H/'predeclared-policy.json').read_text()),'scope':'Exact sealed60 feature/source input bytes FIRST201+fresh101+empty1/frozen2 into explicitly declared experimental12 fixed-map geometry. No image/frontend/GT execution; all existing frame/clock/K/frontendprocessing unchanged. Original image/module/checksum qualification inherited by prior sealed receipt and NOT rehashed in this feature-only run. Canonical24 andall60/80sources unchanged. Only minMatches/minInliers changed; allothernumerical/source/lineage/birth/next-viewgates retained. Coherent false-association ambiguity at12AND24 is a known authored adverse result, not physicalaccuracy qualification. Full OS/stdlib/transitive DSO closure unknown.'}
 body=(json.dumps(plan,indent=2)+'\n').encode()
 with(H/'plan.json').open('xb')as f:f.write(body)
 print(json.dumps({'sha256':hashlib.sha256(body).hexdigest(),'pins':len(plan['pins'])}))
if __name__=='__main__':main()
