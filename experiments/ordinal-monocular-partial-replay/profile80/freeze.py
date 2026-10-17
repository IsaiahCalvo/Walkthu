# SPDX-License-Identifier: MIT
"""Freeze independently declared80 profile; original60 data/source stays unchanged."""
import hashlib,json,pathlib
H=pathlib.Path(__file__).resolve().parent
B=H.parent
F=B.parent/'visual-features'
def digest(path):
 h=hashlib.sha256()
 with path.open('rb')as f:
  for b in iter(lambda:f.read(1048576),b''):h.update(b)
 return h.hexdigest()
def pin(path):
 p=pathlib.Path(path);return{'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':digest(p)}
def main():
 base=json.loads((B/'plan.json').read_text());proof=json.loads((H/'controls-proof.json').read_text());assert proof['actual_exit']==0 and proof['tests']==5 and proof['pass']==5
 assert pin(proof['receipt']['path'])==proof['receipt'];r=json.loads(pathlib.Path(proof['receipt']['path']).read_text());assert r['status']=='passed'and r['source_pre_post_final_held']and not r['remaining_owned']and not any(r['oom_deltas'].values())
 for p in base['pins']:assert pin(p['path'])==p,'original60-input-source-changed'
 assert(H/'producer.py').read_bytes()==(B/'producer.py').read_bytes()
 paths=[pathlib.Path(p['path'])for p in base['pins']]+[B/'plan.json',B/'results/actual305-v2/completed-proof.json',B/'results/actual305-v2/receipt.json',B/'results/actual305-v2/external-inventory.json',pathlib.Path(proof['receipt']['path'])]+list(H.glob('*.py'))+list(H.glob('*.js'))+list(H.glob('*.mjs'))+list(H.glob('*.cjs'))+list(H.glob('*.json'))
 inv=json.loads((B/'results/actual305-v2/external-inventory.json').read_text())['files'];prior=next(x for x in inv if x['path'].endswith('/nominal.jsonl'));assert pin(prior['path'])['sha256']==prior['sha256'];paths.append(pathlib.Path(prior['path']))
 declaration={'id':'visual-feature-individual-support-quota80-v1','qualification':'individual-software-correspondences-not-geometry-or-acquisition','cohortRetentionIsDiagnostic':True,'geometryMustIndependentlyQualifyEveryPose':True}
 processing={'declaration':declaration,'futurePoolTarget':80,'trackerSha256':pin(H/'tracker.js')['sha256'],'observationAdapterSha256':pin(H/'feature-observations.js')['sha256'],'localPortSha256':pin(H/'local-feature-port.cjs')['sha256'],'producerSha256':pin(H/'producer.py')['sha256']}
 plan={**base,'schema':'walkthu-partial80-pipeline-first201/v1','pins':[pin(p)for p in sorted(set(paths))],'processing_sha256':hashlib.sha256(json.dumps(processing,separators=(',',':')).encode()).hexdigest(),'processingDeclaration':declaration,'processingIdentityInputs':processing,'producer_path':str(H/'producer.py'),'tracker_path':str(H/'tracker.js'),'observation_adapter_path':str(H/'feature-observations.js'),'local_port_path':str(H/'local-feature-port.cjs'),'prior_actual60_nominal':prior,'scope':'Same FIRST201 camera0 plusfresh101/empty/frozen, unchangedactualpublicK/pixels/allpertrackandgeometrygates. Separatelyversionedindividualquota80profile, source/inverse/authored5qualified. Initialseedmax80anddetectorunchanged. Original60sources/proofs remainpinned. Rawcoordinatesexternalonly; noGT/offsetfit/survey/phone/default/UI/QR change.'}
 body=(json.dumps(plan,indent=2)+'\n').encode()
 with(H/'plan.json').open('xb')as f:f.write(body)
 print(json.dumps({'sha256':hashlib.sha256(body).hexdigest(),'pins':len(plan['pins']),'processing_sha256':plan['processing_sha256']}))
if __name__=='__main__':main()
