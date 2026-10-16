"""MIT. Software/source metadata only. No sensors, images, GT, modules or tools executed."""
from pathlib import Path
import hashlib,json
HERE=Path(__file__).resolve().parent
PARENT=HERE.parent
ROOT=PARENT.parent.parent

def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def pin(path):
 path=Path(path);return {'path':str(path),'realpath':str(path.resolve()),'bytes':path.stat().st_size,'sha256':sha(path)}
def main():
 original=PARENT/'results/public-first/candidate-plan.json';old=json.loads(original.read_text());inputs=[]
 # Reuse immutable selected runtime/artifact fingerprints; current broad hashes
 # are deferred to admission. Repository software is pinned at its actual path.
 for p in old['inputs']:
  inputs.append(pin(p['path'])if Path(p['path']).is_relative_to(ROOT)else p)
 for p in [PARENT/'producer-owner.cjs',PARENT/'results/producer-fix/receipt.json',original,*[p for p in HERE.iterdir()if p.is_file()and p.name!='plan.json']]:inputs.append(pin(p))
 manifest=json.loads((PARENT/'results/preflight-final/manifest.json').read_text());manifestPin=json.loads((PARENT/'results/preflight-final/assets-receipt.json').read_text())['assetManifest']
 inputs.append(manifestPin)
 if manifest['planSha256']!=sha(original)or manifestPin['sha256']!=sha(PARENT/'results/preflight-final/manifest.json'):raise ValueError('same-completed-public-assets')
 plan={**old,'schema':'walkthu-provided-public-negative-only/v1','selection':'provided-public-fixed-negatives/v1','counts':{'empty':1,'frozen':2},'expectedTransactions':3,'expectedControls':5,'whole_s':120,'execution_s':90,'control_s':120,'executionCpu':3,'controlNodeHeapMiB':384,'controlMemoryProjectionBytes':402653184,'controlSharedMemoryWatch':True,'executionTree':str(ROOT),'sourceImages':old['sourceImages'][:2],'inputs':list({p['path']:p for p in inputs}.values()),'parentCandidatePlan':pin(original),'assetsManifest':manifestPin,'assetSourcePlanSha256':manifest['planSha256'],'reusedAlgorithmBundle':True,'priorSourceRepairControls':pin(PARENT/'results/producer-fix/receipt.json'),'prefixComparison':'not applicable; no nominal/prefix replay','historicalPrefixPostComparison':'101/101 exact; original in-stage comparison not executed','concurrentLoad':'must record actual admitted load; no quiet-host or phone claim','controlsUnrun':True,'browserUnrun':True,'runtimeAdmission':'parent resource handoff plus same .5s15GiB shared guard/OOM counters; exact passed current5-control receipt; strict inherited source/module/asset/disk guards','requiredNegativeOutcome':{'empty':{'expectedSourceRejections':1,'expectedCandidates':0,'expectedFinitePoseOutputs':0},'frozen':{'expectedSourceRejections':1,'expectedCandidates':0,'expectedFinitePoseOutputs':1}},'pagePulse':'start/real realm/timeOrigin, every observed gap contributes to retained max/stats, compact phase transitions <=128; no clock reset/gap exclusion; endpoints not causal attribution'}
 (HERE/'plan.json').write_text(json.dumps(plan,indent=2)+'\n');print(sha(HERE/'plan.json'))
if __name__=='__main__':main()
