#!/usr/bin/env python3
"""MIT. Pin immutable source/tools/artifacts before any Worker/module execution."""
from pathlib import Path
import hashlib,json,sys
H=Path(__file__).resolve().parent
sha=lambda b:hashlib.sha256(b).hexdigest()
def pin(p):
 p=Path(p).absolute();b=p.read_bytes();return {'path':str(p),'realpath':str(p.resolve()),'bytes':len(b),'sha256':sha(b)}
node='/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node'
artifacts={
 'frontend.wasm':{**pin('/tmp/walkthu-native-high-detail-profile-external/high-detail-build-620cf7f5-4406-4470-85af-c44ca38d0785/frontend.wasm'),'mime':'application/wasm'},
 'backend.wasm':{**pin('/tmp/walkthu-basalt-generic-context-external/build-9f2bdb4e-cb39-4f60-92e0-2cf570ac6851/generic/reactor.wasm'),'mime':'application/wasm'},
 'backend-host.js':{**pin('/tmp/walkthu-basalt-generic-context-external/source-9a714e43-0617-41c9-a930-55b4ba4bed14/host-binary.js'),'mime':'application/javascript'},
 'config.json':{**pin('/workspace/scratch/basalt-runtime-external/source/data/tumvi_512_config.json'),'mime':'application/json'}}
assert artifacts['frontend.wasm']['sha256']=='37d3fec8ccde71938291191f99b03271a0fca393a4d5af0257d9150bc8d232c1'
assert artifacts['backend.wasm']['sha256']=='321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516'
assert artifacts['backend-host.js']['sha256']=='dc47a7674c5568e907a3eac73933000a588c2afdf8c52434e7a1b1f80e3102b8'
assert artifacts['config.json']['sha256']=='3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d'
licenses=[{**pin('/workspace/scratch/native-worker-vio-external/assets/d82245f8-8f95-4702-a218-8fdd366af841/build/apk-assets/walkthu-vio-assets/LICENSES.txt'),'label':'Exact assembled Basalt/dependency/WASI toolchain primary licenses'}]
for name in ['BASALT-LICENSE.txt','OPENCV-LICENSE.txt','FAST-NOTICE.txt']:
 licenses.append({**pin(H/'variant/experiments/basalt-frontend-pipeline'/name),'label':name})
assert licenses[0]['sha256']=='13cd3d3a2cb2f2c20f9489958df1da2bdb108728b307af5db9fb5a228f87ffc1'
inputs=[pin(p)for p in sorted(H.rglob('*'))if p.is_file()and p.name not in ['plan.json','source-freeze.json']and 'results'not in p.parts and '__pycache__'not in p.parts]
inputs += [pin(H.parents[1]/'original-flow-packaged-replay'/name)for name in ['stage.py','resources.py']]
tools=[pin(node),pin(sys.executable),pin('/workspace/scratch/indoor-runtime/node_modules/esbuild/lib/main.js'),pin('/workspace/scratch/indoor-runtime/node_modules/@esbuild/linux-x64/bin/esbuild')]
cases=[{'name':f'authored-{w}x{h}-{kind}','resolution':[w,h],'kind':kind,'expectedFrames':1 if kind=='empty'else 2}for w,h in [(480,480),(480,360)]for kind in ['nominal','empty','frozen']]
plan={'protocol':'high-detail-current-profile-worker-plan/v1','status':'source-frozen-ALL-RUNTIME-UNRUN','executionTree':str(H.parents[2]),'baselineCommit':'116e0d94','scope':'new namespace only; not app assets/defaults or hardware acquisition','artifacts':artifacts,'licenses':licenses,'tools':tools,'inputs':inputs,'memory':{'physicalEngineeringEstimateBytes':1610612736,'nodeHeapMiB':256,'workerOldHeapMiB':256,'workerYoungHeapMiB':64,'WasmMaximumBytesEach':536870912,'wasmModules':2,'limitMeaning':'estimate only; Node/Worker heap limits are per-isolate, WASM outside heap; no hard aggregate quota or reservation','samplePeriodSeconds':.5,'sharedAnonShmemKernelLimitBytes':16106127360,'newOomPermitted':False},'disk':{'tmpReserveBytes':536870912,'overlayReserveBytes':134217728,'maximumOutputBytes':134217728,'fileLimitBytes':33554432,'scope':'sampled aggregate checks pre/during/post; transient unsampled growth not quota'},'stages':{'controls':{'expected':7,'wholeSeconds':60,'childSeconds':30},'materialize':{'wholeSeconds':60,'childSeconds':40,'moduleExecution':False},'smoke':{'wholeSeconds':120,'childSeconds':90,'requiresSeparateResourceHandoff':True}},'runtimeGates':{'rpcMilliseconds':900,'initializationMilliseconds':5000,'oneOutstandingFrame':True,'maximumFrameWireBytes':524288,'maximumFrameImuRecords':64,'maximumFeatures':512,'ID0Preserved':True,'currentProfileReconstructed':True,'ui250Milliseconds':'NOT ASSESSED; Node only, no UI claim'},'smoke':{'cases':cases,'positiveFrames':4,'negativeFrames':6,'totalFrames':10,'worlds':6,'expectedRejectedInputs':4,'emptyExpectation':'generic backend-failed RPC + actual host poisoned source-failure-reset-required + disposal + actual exit','frozenExpectation':'first real emission then exact repeated pixels at future source timestamp, same verified rejection/retirement','hardwareSamples':0,'fixtureGeometry':'source1920square→480square and1920x1440→480x360 exact integerq4; authored Camera2/raw IMU only','calibrationAuthority':'explicit developer unmeasured prior; zero physical acquisition authority','algorithmConfig':'exact unchanged baseline config7, no TUM calibration in authored frames'},'public':json.loads((H/'public-plan.json').read_text()),'noModuleExecutionDuringPreparation':True,'noAutomaticPublicExecution':True,'numericalParity':'failed','nativeQualified':False,'physicalAccuracy':None}
b=(json.dumps(plan,indent=2)+'\n').encode();(H/'plan.json').write_bytes(b);print(json.dumps({'planSha256':sha(b),'sourceInputs':len(inputs),'toolPins':len(tools),'smokeFrames':10,'publicTransactions':plan['public']['totalTransactions']}))
