# SPDX-License-Identifier: MIT
"""Future exact executable freeze, after new assets + input seal exist.

UNRUN. This step hashes actual asset bodies; root must authorize its resource cost.
No browser/module executes here. Missing new build/seal evidence is fatal.
"""
from pathlib import Path
import argparse, hashlib, json, uuid

OLD='9d793e349e2d38d95d3e84a2857e54d97e4d119db99650a9a2872c6cf6d2d59e'
NEW='9da62b1b4069b2bbf16d877bea6d0807556cd08ce1299b2d54e95d11cfa719c7'
BASE=Path('/tmp/walkthu-native-realtime-budget-external');HERE=Path(__file__).resolve().parent
def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def pin(path):
 p=Path(path).resolve();return {'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}
def load(path,cap=2*1024**2):
 p=Path(path);assert p.stat().st_size<=cap;return json.loads(p.read_text())
def main(a):
 root=Path(a.source_root).resolve();new_assets=Path(a.new_assets).resolve();seal_path=Path(a.seal).resolve()
 assert sha(seal_path)==a.seal_sha256;seal=load(seal_path);assert seal['status']=='sealed-original-authored-inputs'and seal['packetCount']==4 and seal['profileCount']==3 and seal['packetsReconstructed']is False
 journal_path=seal_path.parent/'journal-join.json';journal=load(journal_path)
 assert journal['status']=='passed'and journal['packetsJoined']==4 and journal['casesJoined']==3 and journal['sealSha256']==a.seal_sha256
 prior=BASE/'retained-imu32-realtime-plan-cd306d65-594f-4a1f-96db-c23295329034.json';assert sha(prior)=='a7514728220e61ebeb08c2add1a8d8bb72d955b78e9798733f7f081a3afdc7d8';old=load(prior)
 materialize_plan=Path(a.new_materialize_plan).resolve();materialize=load(materialize_plan)
 receipt_path=Path(a.new_materialize_receipt).resolve();receipt=load(receipt_path)
 assert receipt['plan_sha256']==sha(materialize_plan)and receipt['status']=='passed'and receipt['exit_code']==0 and receipt['source_unchanged']and not receipt['remaining_owned']and not receipt['remaining_groups']
 helper_path=Path(a.emitted_helper_check).resolve();helper=load(helper_path)
 assert helper['status']=='helper-inclusion-verified-target-unrun'and helper['processingSha256']==NEW and helper['helperRuntimeContractInActualBundleInputs']and helper['ownedHelperDefinitionAndProcessCallEmitted']
 processing=root/'experiments/basalt-generic-native-worker/processing-source.json';assert sha(processing)==NEW
 source_manifest=load(processing);assert len(source_manifest['sources'])==20
 for row in source_manifest['sources']:
  p=root/row['path'];assert p.stat().st_size==row['bytes']and sha(p)==row['sha256']
 # Current source must remain the exact new receive-only delta. No broad source
 # override is used to make either packaged Worker claim another source identity.
 worker=root/'experiments/basalt-generic-native-worker/native-worker-host';proof=load(worker/'owned-worker-packet-source.json')
 assert sha(worker/'runtime.mjs')==proof['newRuntimeSha256']and sha(worker/'owned-worker-packet.mjs')==proof['newValidatorSha256']and sha(worker/'contract.mjs')==proof['oldDefaultContractSha256']
 inputs={r['path']:dict(r)for r in old['inputs']}
 # Rebind small orchestration source in this future freeze; old artifact/tool
 # metadata stays guarded and the supervisor will hash every record again.
 for key,row in inputs.items():
  p=Path(key)
  if key.startswith(str(root)+'/')and '/node_modules/'not in key and p.is_file()and p.stat().st_size<=256*1024:row.update(pin(p))
 for row in materialize['inputs']:inputs[row['path']]=dict(row)
 packages={};manifests={}
 artifact_hashes={'frontend.wasm':'fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9','backend.wasm':'321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516','backend-host.js':'dc47a7674c5568e907a3eac73933000a588c2afdf8c52434e7a1b1f80e3102b8'}
 for method,folder,expected_manifest,processing_hash in [('oldcopy',Path(old['assets']['directory']),old['assets']['manifestSha256'],OLD),('receiveowned',new_assets,helper['manifestSha256'],NEW)]:
  assert sha(folder/'manifest.json')==expected_manifest;manifest=load(folder/'manifest.json');assert len(manifest['files'])==9 and manifest['protocol']=='walkthu-generic-original-flow-native-worker-assets/v1'
  for name,row in manifest['files'].items():
   assert Path(name).name==name;p=folder/name;assert p.is_file()and not p.is_symlink()and p.stat().st_size==row['bytes']and sha(p)==row['sha256']
   if name in artifact_hashes:assert row['sha256']==artifact_hashes[name]
   inputs[str(p)]=pin(p)
  inputs[str(folder/'manifest.json')]=pin(folder/'manifest.json');packages[method]={'directory':str(folder),'manifestSha256':expected_manifest,'processingSha256':processing_hash};manifests[method]=manifest
 assert set(manifests['oldcopy']['files'])==set(manifests['receiveowned']['files'])
 for name,row in manifests['oldcopy']['files'].items():
  if name not in ['native-host.js','native-worker.js']:assert row==manifests['receiveowned']['files'][name],'non-runtime-asset-delta:'+name
 # Exact actual bundler metadata establishes that common input source only
 # changed at runtime ingress and the declared processing identity constant.
 reports={}
 for method in ['oldcopy','receiveowned']:
  report_path=Path(packages[method]['directory']).parent.parent/'assets.json';report=load(report_path)
  assert report['manifestSha256']==packages[method]['manifestSha256'];reports[method]={r['path']:r for r in report['inputs']};inputs[str(report_path)]=pin(report_path)
 new_helper=str(worker/'owned-worker-packet.mjs');assert set(reports['receiveowned'])-set(reports['oldcopy'])=={new_helper}
 assert not set(reports['oldcopy'])-set(reports['receiveowned'])
 runtime_path=str(worker/'runtime.mjs');software_path=str(root/'experiments/basalt-generic-native-worker/software-artifact.mjs')
 for name,before in reports['oldcopy'].items():
  after=reports['receiveowned'][name]
  if name==runtime_path:assert before['sha256']==proof['originalRuntimeSha256']and after['sha256']==proof['newRuntimeSha256']
  elif name==software_path:
   text=Path(name).read_text();assert text.count("PROCESSING_IMPLEMENTATION_SHA256='"+NEW+"'")==1
   original=text.replace("PROCESSING_IMPLEMENTATION_SHA256='"+NEW+"'","PROCESSING_IMPLEMENTATION_SHA256='"+OLD+"'").encode()
   assert hashlib.sha256(original).hexdigest()==before['sha256']and sha(name)==after['sha256']
  else:assert before==after,'unexpected-actual-bundled-source-delta:'+name
 # Real kernels require neither reconstruction nor wider capacity: all retained
 # rasters fit fd775, all raw inputs remain exact, and profile creation is actual.
 for case in seal['cases']:
  profile_path=Path(case['profile']['path']);profile=load(profile_path,65536);assert profile['resolution'][0]<=320 and profile['resolution'][1]<=240 and profile['resolution'][0]*profile['resolution'][1]<=76800
  for row in [case['profile']]+case['packets']:
   p=Path(row['path']);assert p.stat().st_size==row['bytes']and sha(p)==row['sha256'];inputs[str(p)]=pin(p)
  raw=Path(case['sourceRaw']);assert raw.stat().st_size==case['sourceRawBytes']and sha(raw)==case['sourceRawSha256'];inputs[str(raw)]=pin(raw)
 for name in ['originalReceipt','originalResult']:
  row=seal[name];assert sha(row['path'])==row['sha256'];inputs[str(Path(row['path']).resolve())]=pin(row['path'])
 for path in [prior,materialize_plan,receipt_path,helper_path,seal_path,journal_path,processing]+list(HERE.glob('*')):
  if path.is_file():inputs[str(path.resolve())]=pin(path)
 node=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node');assert sha(node)=='fde6a4bf8d0562f7751d1a2d6cb9b417c4cfe107bbcb0aa3e9a24e125e348f48';inputs[str(node)]=pin(node)
 ident=str(uuid.uuid4());output=BASE/('owned-worker-matched-'+ident);file=BASE/('owned-worker-matched-plan-'+ident+'.json')
 plan={**old,'schema':'owned-worker-exact-matched-authored-plan/v1','status':'prepared-unexecuted-await-root-lease','sourceRoot':str(root),'cwd':str(root),'order':['oldcopy','receiveowned','receiveowned','oldcopy'],'packages':packages,'seal':pin(seal_path),'journalJoin':pin(journal_path),'processingSha256':NEW,'command':[str(node),'--max-old-space-size=512',str(HERE/'run.cjs'),str(file),str(output/'actual')],'inputs':sorted(inputs.values(),key=lambda r:r['path']),'whole_s':180,'execution_s':170,'additional_reservation_bytes':275*1024**3//100,'minor_reservation_bytes':512*1024**2,'output_cap_bytes':64*1024**2,'file_cap_bytes':16*1024**2,'maxRpcMs':900,'maxInitMs':5000,'scheduledContexts':12,'scheduledProcessCalls':16,'comparisonScope':'Offline retained authored full Worker pipeline, fresh owners only; no sustained/phone/public/native claim','liveProducer':False}
 assert plan['declared_affinity']==[3,4]and plan['allowed_task_affinity']==[0,1,2,3,4]
 file.write_text(json.dumps(plan,indent=2)+'\n');supervisor=root/'experiments/native-realtime-budget/endpoint-observer/supervise.py';python='/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python'
 pointer={'plan':str(file),'sha256':sha(file),'output':str(output),'status':plan['status'],'command':['timeout','--kill-after=5s','185s','taskset','-c','3,4',python,'-B',str(supervisor),'--plan',str(file),'--sha256',sha(file),'--output',str(output)]}
 (BASE/'next-owned-worker-matched.json').write_text(json.dumps(pointer,indent=2)+'\n');print(json.dumps(pointer))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--source-root',default='/workspace/scratch/indoor-runtime');p.add_argument('--seal',required=True);p.add_argument('--seal-sha256',required=True);p.add_argument('--new-assets',required=True);p.add_argument('--new-materialize-plan',required=True);p.add_argument('--new-materialize-receipt',required=True);p.add_argument('--emitted-helper-check',required=True);main(p.parse_args())
