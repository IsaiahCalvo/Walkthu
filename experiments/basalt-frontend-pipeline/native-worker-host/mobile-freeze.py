# SPDX-License-Identifier: MIT
from pathlib import Path
import json,hashlib
HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent.parent

def pin(p):
 p=Path(p);return{'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def main():
 old=json.loads((HERE/'plan.json').read_text());paths={v['path']:pin(v['path'])for v in old['inputs']}
 for p in HERE.iterdir():
  if p.is_file()and p.name not in['mobile-plan.json']:paths[str(p)]=pin(p)
 for folder in[ROOT/'apps/mobile/modules/walkthu-vio-assets',ROOT/'experiments/original-flow-native-runtime',ROOT/'experiments/native-worker-vio']:
  for p in folder.rglob('*'):
   if p.is_file()and p.suffix in['.mjs','.mts','.ts','.tsx','.json','.kt','.gradle']:paths[str(p)]=pin(p)
 license=Path('/workspace/scratch/native-worker-vio-external/assets/d82245f8-8f95-4702-a218-8fdd366af841/build/apk-assets/walkthu-vio-assets/LICENSES.txt');paths[str(license)]=pin(license)
 for name in['BASALT-LICENSE.txt','OPENCV-LICENSE.txt','FAST-NOTICE.txt']:
  p=HERE.parent/name;paths[str(p)]=pin(p)
 p=ROOT/'apps/mobile/src/features/capture/original-flow-native-source.ts';paths[str(p)]=pin(p)
 plan={'schema':'walkthu-original-flow-native-mobile-delivery/v2','executionTree':str(ROOT),'inputs':list(paths.values()),'runtime':old['runtime'],'factoryDependency':'7794e3a+fca9213','module':'WalkthuOriginalFlowAssets','nativeAssetsProtocol':'walkthu-original-flow-native-worker-assets/v1','oldModuleUnchanged':True,'oldQRDefaultsUnchanged':True,'pureControls':28,'controlWhole_s':120,'materializationWhole_s':60,'initMs':5000,'rpcMs':900,'frameMs':1000,'watchdogMs':1001,'uiGateMs':250,'noPublicInputsOrGT':True,'nativeQualified':False,'numericalParity':'failed','geometricVerification':None,'workerSmokeProof':'d273c41','progressContract':'bounded32-worker-plus64-combined-per-active-rpc metadata-only per-realm, no source values; receipt and actual completion remain separate','retirementContract':'actual ABI disposal and Worker termination request are independent; closed transport can receive owned witness; failed ABI never becomes successful disposal','lifetime':'pending-start→actualcontrollerclose→bridgeclose→assetstop; allfailed-disposal-rejected'}
 (HERE/'mobile-plan.json').write_text(json.dumps(plan,indent=2)+'\n');print(hashlib.sha256((HERE/'mobile-plan.json').read_bytes()).hexdigest())
if __name__=='__main__':main()
