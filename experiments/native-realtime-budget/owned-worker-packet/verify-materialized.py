# SPDX-License-Identifier: MIT
# Post-packaging file/metadata verification only. No module/browser execution.
from pathlib import Path
import argparse,hashlib,json,re

def require_helper_in_emitted_worker(text):
 for marker in ['worker-noncanonical-clone-array-keys','worker-noncanonical-clone-property']:
  assert marker in text,'missing-emitted-owned-helper:'+marker
 assert re.search(r'function\s+ownReceivedWorkerPacket[\w$]*\s*\(',text),'missing-emitted-helper-definition'
 assert re.search(r'\.process\(\s*ownReceivedWorkerPacket[\w$]*\(\s*data[\w$]*\.packet\s*\)\s*\)',text),'missing-emitted-owned-process-call'

def verify(out,plan_path,processing_sha):
 sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();plan=json.loads(plan_path.read_text());receipt=json.loads((out/'receipt.json').read_text());assert receipt['plan_sha256']==sha(plan_path)and receipt['status']=='passed'and receipt['exit_code']==0 and receipt['source_unchanged']and not receipt['remaining_owned']and not receipt['remaining_groups']
 assert plan['processingSha256']==processing_sha and plan['sourceCount']==20
 folder=out/'assets';report=json.loads((folder/'assets.json').read_text());assets=folder/'apk-assets/walkthu-generic-flow-assets';manifest=json.loads((assets/'manifest.json').read_text());assert report['manifestSha256']==sha(assets/'manifest.json')
 mimes={'native-worker.html':'text/html; charset=utf-8','native-host.js':'application/javascript','native-worker.js':'application/javascript','frontend.wasm':'application/wasm','backend.wasm':'application/wasm','backend-host.js':'application/javascript','config.json':'application/json','THIRD-PARTY-NOTICES.txt':'text/plain; charset=utf-8','LICENSES.txt':'text/plain; charset=utf-8'}
 assert set(manifest['files'])==set(mimes)and {p.name for p in assets.iterdir()}==set(mimes)|{'manifest.json'}
 for name,row in manifest['files'].items():
  p=assets/name;assert not p.is_symlink()and p.is_file()and p.stat().st_size==row['bytes']and sha(p)==row['sha256']and row['mime']==mimes[name]
  if name.endswith('.wasm'):assert p.read_bytes()[:8]==b'\0asm\1\0\0\0'
 assert sum(row['bytes']for row in manifest['files'].values())==report['totalAssetBytes']<=16*1024**2
 for name,expected in {'frontend.wasm':'fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9','backend.wasm':'321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516','backend-host.js':'dc47a7674c5568e907a3eac73933000a588c2afdf8c52434e7a1b1f80e3102b8'}.items():assert manifest['files'][name]['sha256']==expected
 known={str(Path(row['path']).resolve()):row for row in plan['inputs']};actual={str(Path(row['path']).resolve()):row for row in report['inputs']}
 for path,row in actual.items():assert path in known and row['bytes']==known[path]['bytes']and row['sha256']==known[path]['sha256'],path
 for name in ['runtime.mjs','owned-worker-packet.mjs','contract.mjs']:
  path=str((Path(plan['cwd'])/'experiments/basalt-generic-native-worker/native-worker-host'/name).resolve());assert path in actual,'helper/anchor-not-in-actual-bundler-inputs:'+name
 require_helper_in_emitted_worker((assets/'native-worker.js').read_text())
 return {'schema':'owned-worker-packet-emitted-bundle-check/v1','status':'helper-inclusion-verified-target-unrun','processingSha256':processing_sha,'manifestSha256':sha(assets/'manifest.json'),'bodyCount':9,'totalAssetBytes':report['totalAssetBytes'],'actualMaterializerInputs':len(actual),'allActualInputsAdmitted':True,'helperRuntimeContractInActualBundleInputs':True,'ownedHelperDefinitionAndProcessCallEmitted':True,'moduleOrBrowserExecuted':False,'nativeQualified':False,'physicalAccuracy':None,'throughput':None}
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',required=True);p.add_argument('--plan',required=True);p.add_argument('--processing-sha256',required=True);a=p.parse_args();print(json.dumps(verify(Path(a.output),Path(a.plan),a.processing_sha256)))
