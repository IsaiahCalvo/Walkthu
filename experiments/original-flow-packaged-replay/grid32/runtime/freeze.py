"""MIT. Provided-public Grid32 assets/runtime freeze. No sensor rows or target executed."""
from pathlib import Path
import ast,hashlib,json
HERE=Path(__file__).resolve().parent;GRID=HERE.parent;BASE=GRID.parent;ROOT=BASE.parent.parent

def pin(p):
 p=Path(p);return{'path':str(p),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'realpath':str(p.resolve())}
def main():
 old=json.loads((BASE/'plan.json').read_text());proof=GRID/'build-launch/results/header-fixed/inner-receipt.json';receipt=json.loads(proof.read_text())
 if receipt['status']!='compiled-unexecuted-grid32'or not(receipt['preGuard']and receipt['postGuard']and receipt['noNewOOM'])or any(x['status']!='passed'or x['cleanup']!={'remaining_owned':[],'group_absent':True}for x in receipt['commands']):raise ValueError('completed-actual-header-compiled-closure')
 artifacts={**old['artifacts'],'frontend':receipt['artifact']}
 for p in artifacts.values():
  now=pin(p['path'])
  if any(now[k]!=p[k]for k in ['bytes','sha256']):raise ValueError('current-artifact-bytes')
 paths={x['path']for x in old['inputs']if x['path']!=old['artifacts']['frontend']['path']}
 paths.update(str(p)for p in HERE.iterdir()if p.is_file()and p.name!='plan.json')
 paths.update(str(p)for p in[GRID/'configuration.mjs',GRID/'plan.json',GRID/'build-launch/plan.json',proof,GRID/'build-launch/results/header-fixed/outer-receipt.json',BASE/'producer-owner.cjs',BASE/'producer.py',BASE/'resources.py',BASE/'negatives/browser-pulse.cjs'])
 inputs=[pin(p)for p in sorted(paths)]+[artifacts['frontend']]
 usability=pin('/workspace/scratch/indoor-public-tracking-usability/experiments/public-tracking-usability/plan.json')
 if usability['sha256']!='b8b86d8c42091c252e47010c0bb0580227d8b50c371b348c8e8472a93addcbd4':raise ValueError('unchanged-four-usability-schedules')
 plan={**old,'schema':'walkthu-provided-public-grid32-packaged-plan/v1','executionTree':str(ROOT),'expectedControls':0,'inputs':inputs,'artifacts':artifacts,'compiledClosure':pin(proof),'compiledClosureOuter':pin(GRID/'build-launch/results/header-fixed/outer-receipt.json'),'gridBuildPlan':pin(GRID/'plan.json'),'profileProtocol':'walkthu-provided-public-flow-grid32-profile/v1','assetsProtocol':'walkthu-provided-public-flow-grid32-worker-assets/v1','frontendGrid':32,'backendGridFileUnchanged':40,'backendConfigValueUnchanged':7,'independentNegativePlanUnchanged':'eb8e1563e1eb5864b919898ee996f55b686765f62770d801ef35d7e642d408ce','actual4fbdNativeBundleUnchanged':True,'materializationProjectedBytes':536870912,'materializationEstimateScope':'Node heap256MiB +native esbuild/helper estimate, not aggregate hard cap or reservation','runtimeProjectionScope':{'twoWasm512MiBCaps':1073741824,'threeJsIsolate256MiBCapsNodeMainWorker':805306368,'nativeChromePythonHelperEstimate':536870912,'totalBytes':2415919104,'notHardAggregateQuotaOrReservation':True},'caseWholeMs':{'nominal':180000,'prefix':180000,'empty':30000,'frozen':30000},'heartbeatIncludesSetupInitProcessingDrainAndTail':True,'postsealedUsability':{'sourcePlan':usability,'schedules':[[0,50],[33,100],[33,150],[33,200]],'allFourReportedForEachNominalAndPrefix':True,'unexecutedPrefixTapsRemainUnexecuted':True,'zeroMapOutputsReported':True,'estimatorNeverSeesGT':True},'noTargetExecutionAtFreeze':True,'sourcePreparedBeforeGrid32PublicOutputs':True}
 for p in HERE.glob('*.py'):ast.parse(p.read_text(),filename=str(p))
 (HERE/'plan.json').write_text(json.dumps(plan,indent=2)+'\n');print(hashlib.sha256((HERE/'plan.json').read_bytes()).hexdigest())
if __name__=='__main__':main()
