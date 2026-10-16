"""MIT. Freeze a one-wrapper build/profile proposal; no compiler/SDK/artifact execution."""
from pathlib import Path
import hashlib,json,re
HERE=Path(__file__).resolve().parent
PARENT=HERE.parent
ROOT=PARENT.parent.parent
BASE=ROOT/'experiments/basalt-frontend-pipeline/wasi'

def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def pin(p):
 p=Path(p);return {'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
def main():
 oldFile=BASE/'continuation/plan.json';old=json.loads(oldFile.read_text());original=json.loads((BASE/'plan.json').read_text());source=BASE/'frontend.cpp';text=source.read_text()
 historical=next(p for p in original['sources']if p['path'].endswith('/wasi/frontend.cpp'))
 if sha(source)!=historical['sha256']:raise ValueError('actual-baseline-wrapper-source-identity')
 before='config.optical_flow_detection_grid_size==40';after='config.optical_flow_detection_grid_size==32'
 if text.count(before)!=1:raise ValueError('only-original-grid-guard')
 target=text.replace(before,after);ready='{"id_zero_preserved",true}'
 if target.count(ready)!=1:raise ValueError('actual-ready-source-anchor')
 target=target.replace(ready,'{"frontend_profile","provided-public-flow-grid32-sensitivity/v1"},{"detection_grid_size",32},'+ready)
 (HERE/'frontend.cpp').write_text(target)
 if target.replace(after,before).replace('{"frontend_profile","provided-public-flow-grid32-sensitivity/v1"},{"detection_grid_size",32},','')!=text:raise ValueError('unchanged-equations-reconstruction')
 (HERE/'wrapper-delta.json').write_text(json.dumps({'base':pin(source),'derived':pin(HERE/'frontend.cpp'),'changes':['guardgrid40→32 only','explicit ready frontend_profile/grid32 metadata'],'reverseReconstructionExact':True,'mathSourceChanged':False},indent=2)+'\n')
 retained=[p for p in old['preserved_inputs']if p['path'].endswith(('scalar-fast.o','grid-detect.o','unit-12.o','scalar-fast.d','grid-detect.d'))]
 compile=original['commands'][0].copy();compile[compile.index('-c')+1]=str(HERE/'frontend.cpp')
 link=old['commands'][0].copy();link=[('@OUTPUT@/frontend.o'if v.endswith('/frontend.o')else v)for v in link]
 common=Path('/workspace/scratch/indoor-go-webview-vio-bridge/experiments/basalt-runtime/authored/common.h')
 profiles=json.loads((PARENT/'results/preflight-final/manifest.json').read_text())['profile'];files=profiles['files'];baseConfig=json.loads(files['config.json']);frontConfig=json.loads(files['config.json']);frontConfig['value0']['config.optical_flow_detection_grid_size']=32
 if baseConfig['value0']['config.optical_flow_detection_grid_size']!=40 or baseConfig['value0']['config.vio_max_iterations']!=7:raise ValueError('exact-original-config-only')
 needle=r'"config\.optical_flow_detection_grid_size"\s*:\s*40(?=\s*[,}])'
 if len(re.findall(needle,files['config.json']))!=1:raise ValueError('single-exact-grid-field')
 frontFiles={**files,'config.json':re.sub(needle,lambda m:m.group()[:-2]+'32',files['config.json'])};fileSha=lambda f:{k:hashlib.sha256(v.encode()).hexdigest()for k,v in f.items()}
 manifest={'protocol':'walkthu-provided-public-flow-grid32-assets/draft-v1','status':'unbuilt-unadmitted-no-runtime-authority','ready':False,'profile':'provided-public-flow-grid32-sensitivity/v1','frontendArtifact':{'sha256':None,'bytes':None,'mustComeFromCompletedNewBuild':True,'rejectBaselineFd775AsGrid32':True},'backendArtifact':json.loads((PARENT/'results/public-first/candidate-plan.json').read_text())['artifacts']['backend'],'frontendFiles':frontFiles,'frontendFilesSha256':fileSha(frontFiles),'backendFiles':files,'backendFilesSha256':fileSha(files),'workerBundleSha256':None,'pageHostBundleSha256':None,'newFactoryAndTransportIdentityRequired':True,'current4fbdUnchanged':True,'numericalParity':'unqualified; baseline native affine parity failed','geometricVerification':None,'nativeQualified':False}
 (HERE/'assets-manifest.draft.json').write_text(json.dumps(manifest,indent=2)+'\n')
 licensePins=[p for p in original['sources']if Path(p['path']).name in ['BASALT-LICENSE.txt','OPENCV-LICENSE.txt','FAST-NOTICE.txt']]
 for p in licensePins:
  if pin(p['path'])['sha256']!=p['sha256']:raise ValueError('reused-source-license-identity')
 sources=[pin(p)for p in HERE.iterdir()if p.is_file()and p.name!='plan.json'];sources +=[pin(PARENT/'resources.py'),pin(PARENT/'stage.py'),pin(common),pin('/workspace/scratch/basalt-browser-frontend-external/detector-port/opencv_fast_scalar.cpp'),pin('/workspace/scratch/basalt-browser-frontend-external/detector-port/basalt_detect_entry.cpp'),pin('/workspace/scratch/basalt-runtime-external/source/src/utils/keypoints.cpp'),pin('/workspace/scratch/basalt-runtime-external/source/include/basalt/optical_flow/frame_to_frame_optical_flow.h'),pin(old['original_sdk_verifier']),pin('/workspace/scratch/indoor-go-webview-vio-bridge/experiments/basalt-vio-wasm/build.py'),pin('/workspace/scratch/indoor-go-webview-vio-bridge/experiments/basalt-vio-wasm/prepare.py'),pin('/workspace/scratch/indoor-go-webview-vio-bridge/experiments/basalt-incremental-support/results/build-plan.json')]
 observedFile=HERE/'build-launch/results/first/observed-headers.json';observed=json.loads(observedFile.read_text())
 for p in observed['dependencies']:
  current=pin(p['path'])
  if any(current[k]!=p[k]for k in ['path','realpath','bytes','sha256']):raise ValueError('actual-header-preflight-source-changed')
 explicitShims=[p for p in observed['dependencies']if '/indoor-go-webview-vio-bridge/experiments/basalt-vio-wasm/shim/tbb/'in p['path']]
 if len(explicitShims)!=6:raise ValueError('exact-six-actual-shim-namespace')
 sources+=explicitShims
 plan={'actualPreprocessorClosure':pin(observedFile),'actualPreprocessorPathCount':len(observed['dependencies']),'actualPreprocessorRealpathCount':len({p['realpath']for p in observed['dependencies']}),'newActualShimPins':explicitShims,'previousFailedBuildPlanSha256':'9094a8d2ffda0e734838e6b4b171b37cc4616efb8b7675a3822f04fac32b0377','previousFailedArtifactUnadmitted':True,'newWrapperRecompileRequired':True,'schema':'walkthu-public-grid32-wrapper-build-proposal/v1','executionTree':str(ROOT),'status':'source-frozen-unrun','compileWholeSeconds':600,'sharedCommandAllowanceSeconds':570,'executionCpu':2,'compilerAddressSpaceCapBytes':2147483648,'controllerProjectionBytes':268435456,'memoryLimitScope':{'RLIMIT_AS':'2GiB per-process virtual address limit inherited by descendants; NOT an aggregate RSS/process-tree cap','controllerProjection':'256MiB estimate, not hard limit or reservation','sampledSharedWatch':'0.5s anon+shmem+kernel/OOM guard, not delegated memory quota; unsampled growth possible','initialProjection':'necessary admission check only; requires separate resource handoff, no overlap-headroom guarantee','delegatedCgroupAvailable':False},'childUsageEvidence':{'collector':'Linux os.wait4 direct owned child','ru_maxrss_units':'Linux KiB','scope':'kernel reported child rusage, not simultaneous process-tree sum, cgroup peak or virtual-address high-water mark','status':'future-unrun; retain unknown instead of inventing RSS'},'licensePins':licensePins,'sharedAnonShmemKernelLimitBytes':16106127360,'watchSeconds':.5,'maxFileBytes':33554432,'maxOutputBytes':134217728,'diskReserveBytes':536870912,'sourcePins':sources,'oldCompleteClosurePlan':pin(oldFile),'originalCompilePlan':pin(BASE/'plan.json'),'knownLeafCount':len(old['known_sha256']),'retainedObjectsAndDepfiles':retained,'reuseOriginalFrontendObject':False,'frontendWrapperMustBeRecompiled':True,'commands':[{'name':'SDK-before','argv':['@PYTHON@',old['original_sdk_verifier']],'capSeconds':90},{'name':'new-grid32-wrapper','argv':compile,'capSeconds':360},{'name':'link-original-fast-grid-config','argv':link,'capSeconds':60},{'name':'SDK-after','argv':['@PYTHON@',old['original_sdk_verifier']],'capSeconds':90}],'SDK_namespace':old['SDK_namespace'],'SDK_archive_sha256':original['SDK_archive_sha256'],'SDK_namespace_authority':original['SDK_namespace_authority'],'reuseOnlyAfterByteVerification':True,'compileDepfileRequiresKnownSourceOrVerifiedSDK':True,'targetExportsUnchanged':True,'futurePublicSelection':{'nominal':201,'prefix':101,'empty':1,'frozen':2},'futurePublicWholeSeconds':600,'futurePublicChildSeconds':570,'futureOwnPrefixPairs':101,'sourceInputComparison':'all201 exact input/pixel/IMU/calibration/backendconfig hashes versus sealed grid40; no output-bit-equivalence expected from changedgrid','newJSAssetsAndActualModuleControlsRequiredBeforeReplay':True,'buildOrAssetsExecuted':False,'resourceHandoffRequired':True,'GTRead':False,'nativeQualified':False,'defaultPromotion':False}
 (HERE/'plan.json').write_text(json.dumps(plan,indent=2)+'\n');print(sha(HERE/'plan.json'))
if __name__=='__main__':main()
