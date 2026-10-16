# SPDX-License-Identifier: MIT
from pathlib import Path
import json,hashlib
HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent.parent

def pin(p):
 p=Path(p);return{'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def main():
 old=json.loads((HERE.parent/'worker-source-v3/plan.json').read_text());paths={p['path']:p for p in old['inputs']}
 for p in HERE.iterdir():
  if p.is_file()and p.name!='plan.json':paths[str(p)]=pin(p)
 for folder in[ROOT/'experiments/original-flow-native-runtime',ROOT/'experiments/native-worker-vio',ROOT/'packages/shared/src/indoor']:
  for p in folder.iterdir():
   if p.is_file()and p.suffix in['.mjs','.ts','.cjs','.json']:paths[str(p)]=pin(p)
 for name in['original-flow-native-fixtures.ts','indoor-capture-controller.ts']:
  p=ROOT/'apps/mobile/src/features/capture'/name;paths[str(p)]=pin(p)
 config=Path('/workspace/scratch/basalt-runtime-external/source/data/tumvi_512_config.json');paths[str(config)]=pin(config)
 plan={'schema':'walkthu-original-flow-native-worker-method/v1','executionTree':str(ROOT),'inputs':list(paths.values()),'runtime':old['runtime'],'config':pin(config),'factoryDependencyCommit':'7794e3a','counts':{'authored160x120':2,'authored240square':2},'allTransactions':4,'authority':'authored-native-wire-profile-not-physical-observations','whole_s':180,'initMs':5000,'rpcMs':900,'frameMs':1000,'watchdogMs':1001,'uiGateMs':250,'oldParity':'failed','geometricVerification':None,'nativeQualified':False,'publicOrGTRead':False,'appOrAssetsPromoted':False,'factoryProtocol':'walkthu-original-flow-native-runtime/v1','workerTransport':'walkthu-original-flow-native-worker/v1','profileResolutionMaximum':[320,240],'outputBudgetBytes':134217728}
 (HERE/'plan.json').write_text(json.dumps(plan,indent=2)+'\n');print(hashlib.sha256((HERE/'plan.json').read_bytes()).hexdigest())
if __name__=='__main__':main()
