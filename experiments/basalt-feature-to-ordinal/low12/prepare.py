# SPDX-License-Identifier: MIT
"""Freeze an exact cross-component ablation, not a new support/spread policy."""
import hashlib,importlib.util,json,pathlib,sys,shutil
H=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('se2_source_preparation',H.parent/'prepare.py');helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
base=json.loads((H.parent/'plan-replay.json').read_text());old=H.parents[1]/'ordinal-monocular-low-support'
spec=importlib.util.spec_from_file_location('existing_qualified_low12_derivation',old/'derive.py');derive=importlib.util.module_from_spec(spec);spec.loader.exec_module(derive);derive.verify()
paths=set();journals={}
for c in base['cases']:
 p=pathlib.Path('/tmp/indoor-basalt-ordinal-9a82ee67-42c8-4a64-8e9c-aff35595f07f')/(c['name']+'.jsonl');journals[c['name']]=helper.pin(p);paths.add(p)
for p in H.iterdir():
 if p.suffix in ['.mjs','.py','.md']:helper.closure(p,paths)
helper.closure(old/'tracker.mjs',paths)
for name in ['derive.py','controls-proof.json','control-seals.json','results/controls12-v1/receipt.json','results/controls12-v1/stdout']:paths.add(old/name)
for row in json.loads((old/'control-seals.json').read_text())['pins']:
 if helper.pin(row['path'])!=row:raise ValueError('existing-qualified-controls-source-changed')
 paths.add(pathlib.Path(row['path']))
for p in [pathlib.Path(base['node']),pathlib.Path(base['python']),pathlib.Path(sys.executable),pathlib.Path(shutil.which('bash')),pathlib.Path(shutil.which('timeout')),H.parent/'plan-replay.json',H.parent/'results/actual305-v1/receipt.json',H.parent/'results/actual305-v1/completed-proof.json']:paths.add(p)
plan={k:v for k,v in base.items()if k not in ['pins','limits','module','frontend_files','driver_path','public_backend_path','mode']}
plan.update({'schema':'walkthu-SE2-existing12-sealed305/v1','mode':'cross','driver_path':str(H/'driver.mjs'),'public_backend_path':str(old/'tracker.mjs'),'journals':journals,'featureOrImageChanges':False,'newNumericalChanges':False,'geometryTreatment':'EXACT-existing-experimental12; canonical24 outputs inherited sealed SE2 original305','invariance':'existing derive.verify() exact inverse PASS before freeze; no source edits/threshold sweep','sourceQualification':'all sealed input fields exact; prior image/module qualification inherited, no pixel/module/GT execution'})
plan['pins']=[helper.pin(p)for p in sorted(paths)];plan['limits']={**base['limits'],'own_forecast_bytes':1024**3,'whole_seconds':180,'work_seconds':160,'output_cap_bytes':24*1024**2}
dest=H/'plan-cross.json';helper.save(dest,plan);print(json.dumps({'path':str(dest),'sha256':helper.sha(dest),'pins':len(plan['pins']),'bytes':sum(p['bytes']for p in plan['pins']),'existing_two_count_only_derivation':'passed','limits':plan['limits']}))
