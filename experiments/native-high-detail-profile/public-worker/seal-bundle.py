#!/usr/bin/env python3
"""MIT. Exact source-only bundle admission metadata, never runtime permission."""
from pathlib import Path
import hashlib,json,sys,time
H=Path(__file__).resolve().parent
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def pin(p):
 p=Path(p).absolute();return {'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
receipt=Path(sys.argv[1]);r=json.loads(receipt.read_text());assert r['action']=='materialize'and r['status']=='passed'and r['sourcePreGuard']is True and r['sourcePostGuard']is True and r['cleanup']=={'remaining_owned':[],'group_absent':True}and r['noNewOOM']is True
p=H/'plan.json';assert sha(p)==r['planSha256'];m=Path(r['assetManifest']['path']);assert sha(m)==r['assetManifest']['sha256'];manifest=json.loads(m.read_text());assert manifest['protocol']=='high-detail-provided-public-worker-assets/v1'and manifest['planSha256']==sha(p)
for name,item in manifest['files'].items():assert Path(name).name==name and pin(m.parent/name)['sha256']==item['sha256']and(m.parent/name).stat().st_size==item['bytes']
plan=json.loads(p.read_text());known={x['path']:x for x in [*plan['sourceInputs'],plan['derivedProfiles'],*plan['artifacts'].values(),*plan['licenses']]}
for item in manifest['inputs']:
 assert item['path']in known and item['sha256']==known[item['path']]['sha256']and item['bytes']==known[item['path']]['bytes'],'actual-bundler-source-closure'
result={'protocol':'high-detail-provided-public-runtime-plan/v1','status':'UNRUN awaiting root runtime admission','sourcePlanSha256':sha(p),'sourcePlan':pin(p),'materializationReceipt':pin(receipt),'manifest':pin(m),'files':manifest['files'],'cases':plan['cases'],'totalTransactions':610,'rates':{'source20Hz':'original source indices0..200;101prefix0..100','authored10Hz':'authored selector0,2,..400;101prefix0,2,..200; no measured Android delivery'},'fixedSchedules':plan['fixSchedules'],'resource':plan['resource'],'bounds':plan['bounds'],'rootRuntimeReleaseRequired':True,'requiresRootRuntimeRelease':True,'negativeAndCleanupMandatory':True,'noGTOrNativePromotion':True,'mainApp4fUnchanged':True,'postSealedSchedulesRequired':True,'rawDataExternalOnly':True}
b=(json.dumps(result,indent=2)+'\n').encode();(H/'runtime-plan.json').write_bytes(b);print(json.dumps({'runtimePlanSha256':hashlib.sha256(b).hexdigest(),'manifestSha256':sha(m),'totalAssetBytes':manifest['totalAssetBytes'],'inputClosureFiles':len(manifest['inputs'])}))
