#!/usr/bin/env python3
"""MIT. Postterminal opaque hash/metadata seal, no row parsing/selection or estimator rerun."""
from pathlib import Path
import hashlib,json,sys
H=Path(__file__).resolve().parent
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def pin(p):
 p=Path(p).absolute();return {'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}
receipt=Path(sys.argv[1]);r=json.loads(receipt.read_text());assert r['action']=='runtime'and r['sourcePreGuard']is True and r['sourcePostGuard']is True and r['cleanup']=={'remaining_owned':[],'group_absent':True}and r['noNewOOM']is True
plan=json.loads((H/'plan.json').read_text());assert sha(H/'plan.json')==r['planSha256'];folder=receipt.parent/'runtime';summary=json.loads((folder/'summary.json').read_text());contexts={};cases={}
for c in summary['cases']:
 admission=c.get('actualGenericAdmission');rate=c['rate'];scope={'sourceClock':'TUMVI-author-common-nanoseconds','clockEpoch':'room1-author-export-1','frameEpoch':'high-detail-public-'+('source20Hz'if rate=='source20Hz'else'authored10Hz')+'-world-v1'}
 if admission and rate not in contexts:
  contexts[rate]={'authority':'provided-TUMVI-room1-calibration-no-phone-authority/high-detail-v1','sourceStep':c['step'],'owner':{**scope,'worldEpoch':scope['frameEpoch'],'reactorHandle':admission['registration']['handle'],'artifactSha256':plan['artifacts']['backend.wasm']['sha256']},'declaration':{'profileId':'provided-room1-DS480-native-floor-'+rate,'profileRestartKey':admission['context']['profile_restart_key'],'allowUnmeasuredExperimentalModel':True,'allowConfiguredGravityZUpAssumption':True,'lineagePolicy':'rolling-four-mature-sets-v1'}}
 p=folder/c['name']/'raw.jsonl';cases[c['name']]={'expected':c['expectedFrames'],'completed':min(c['completed'],c['acknowledged']),'rawRowsRetained':c.get('inbox',{}).get('rawRowsWritten'),'wholeCaseStatus':c['status'],'rows':pin(p)if p.is_file()and p.stat().st_size else None}
seal={'protocol':'high-detail-provided-public-sealed-output/v1','sourceWholeStatus':r['status'],'sourceReceipt':pin(receipt),'summary':pin(folder/'summary.json'),'sourcePlan':pin(H/'plan.json'),'contexts':contexts,'cases':cases,'fixedSchedules':plan['fixSchedules'],'GTRead':False,'estimatorRerun':False,'selection':'all8 fixedcases; post only acknowledged prefix, unconfirmed retained tail unknown, no outcome-selected rows'}
out=folder/'post-seal.json';out.write_text(json.dumps(seal,indent=2)+'\n');print(json.dumps({'path':str(out),'sha256':sha(out),'sourceWholeStatus':r['status']}))
