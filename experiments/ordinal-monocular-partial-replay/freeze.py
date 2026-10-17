# SPDX-License-Identifier: MIT
"""Hash-only one-shot actual305 plan: no PNG decode, GT or numerical imports."""
import hashlib,json,pathlib
H=pathlib.Path(__file__).resolve().parent
MAIN=pathlib.Path('/workspace/scratch/indoor-runtime')
BASE=MAIN/'experiments/ordinal-monocular-continuous-replay'
F=H.parent/'visual-features'
def digest(path):
 sha=hashlib.sha256()
 with path.open('rb')as f:
  for b in iter(lambda:f.read(1048576),b''):sha.update(b)
 return sha.hexdigest()
def pin(path):
 p=pathlib.Path(path);return{'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':digest(p)}
def main():
 base=json.loads((BASE/'plan.json').read_text());proof=json.loads((H/'port-proof.json').read_text())
 lifecycle=json.loads((H/'lifecycle-proof.json').read_text());assert lifecycle['actual_exit']==0 and lifecycle['tests']==3 and lifecycle['pass']==3
 assert pin(lifecycle['receipt']['path'])==lifecycle['receipt']
 lr=json.loads(pathlib.Path(lifecycle['receipt']['path']).read_text());assert lr['status']=='passed'and lr['source_pre_post_final_held']and not lr['remaining_owned']and not any(lr['oom_deltas'].values())
 assert proof['actual_exit']==0 and proof['tests']==4 and proof['pass']==4
 receipt=json.loads(pathlib.Path(proof['receipt']['path']).read_text());assert receipt['status']=='passed'and receipt['source_pre_post_final_held']and not receipt['remaining_owned']and not any(receipt['oom_deltas'].values())
 assert pin(proof['receipt']['path'])==proof['receipt']
 for row in base['pins']:assert pin(row['path'])==row,'inherited-full201-source-changed'
 assert(H/'producer.py').read_bytes()==(BASE/'producer.py').read_bytes()
 paths=[pathlib.Path(row['path'])for row in base['pins']]+[BASE/'plan.json',H/'port-proof.json',pathlib.Path(proof['receipt']['path']),pathlib.Path(lifecycle['receipt']['path'])]+list(H.glob('*.mjs'))+list(H.glob('*.cjs'))+list(H.glob('*.py'))+list(H.glob('*.json'))+[F/'partial-tracker.js',F/'partial-tracker.d.ts',F/'partial-feature-observations.js',F/'partial-feature-observations.d.ts',F/'partial-tracker.test.js']
 geometry=json.loads((BASE/'geometry-plan.json').read_text());paths += [pathlib.Path(row['path'])for row in geometry['pins']]
 declaration={'id':'visual-feature-individual-support-v1','qualification':'individual-software-correspondences-not-geometry-or-acquisition','cohortRetentionIsDiagnostic':True,'geometryMustIndependentlyQualifyEveryPose':True}
 processing={'declaration':declaration,'futurePoolTarget':60,'trackerSha256':pin(F/'partial-tracker.js')['sha256'],'observationAdapterSha256':pin(F/'partial-feature-observations.js')['sha256'],'localPortSha256':pin(H/'local-feature-port.cjs')['sha256'],'producerSha256':pin(H/'producer.py')['sha256']}
 plan={'schema':'walkthu-partial-pipeline-first201/v1','status':'source-prepared-runtime-held','JSON_is_execution_authorization':False,'pins':[pin(p)for p in sorted(set(paths))],**{k:base[k]for k in['frames','calibration','virtual_K','pixel_transform_id','python','node','baseline_processing_sha256','baselines','counts','diagnostic_adapter_path']},'cases':[{'name':k,'count':v,'fresh_world':True}for k,v in base['counts'].items()],'processing_sha256':hashlib.sha256(json.dumps(processing,separators=(',',':')).encode()).hexdigest(),'processingDeclaration':declaration,'processingIdentityInputs':processing,'producer_path':str(H/'producer.py'),'tracker_path':str(F/'partial-tracker.js'),'observation_adapter_path':str(F/'partial-feature-observations.js'),'local_port_path':str(H/'local-feature-port.cjs'),'public_backend_path':geometry['public_backend_path'],'limits':{'whole_seconds':175,'work_seconds':150,'own_forecast_bytes':1024**3,'other_growth_bytes':4*1024**3,'memory_floor_bytes':1024**3,'tmp_reserve_bytes':512*1024**2,'workspace_reserve_bytes':128*1024**2,'output_cap_bytes':32*1024**2},'scope':'Actual same FIRST201 camera0 pixels+fresh101/empty1/frozen2. Explicit individually-filtered feature protocol with unchanged per-track gates and independently unchanged geometry. No GT/calibration fitting/favourable offset/reseed/default switch. Canonical baseline coordinates preserved externally; only pixelheader except independently held processingSHA must exactly match, feature payload comparison is measured not required. Cohort counterfactual is for current candidate cohort only. Source clocks remain provided external strings, receipt-only ordinal chronology never capture authority. Existing explicit Python/module/extension metadata pinned; full OS/stdlib/DSO closure unknown.'}
 body=(json.dumps(plan,indent=2)+'\n').encode()
 with(H/'plan.json').open('xb')as f:f.write(body)
 print(json.dumps({'sha256':hashlib.sha256(body).hexdigest(),'pins':len(plan['pins']),'processing_sha256':plan['processing_sha256']}))
if __name__=='__main__':main()
