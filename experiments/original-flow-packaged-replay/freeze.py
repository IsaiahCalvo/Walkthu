"""MIT. Source-only protocol closure before public-profile outputs. No sensor rows parsed."""
from pathlib import Path
import hashlib,json,os
HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent

def pin(path):
 p=Path(path);return {'path':str(p),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'realpath':str(p.resolve())}
def main():
 os.sched_setaffinity(0,{2})
 old=json.loads((ROOT/'experiments/basalt-frontend-pipeline/plan.json').read_text());prior=json.loads((ROOT/'experiments/basalt-frontend-pipeline/worker-source-v3/plan.json').read_text())
 sources=[p for p in HERE.iterdir()if p.is_file()and p.name!='plan.json']
 sources += [ROOT/p for p in ['experiments/native-worker-vio/bridge-client.mjs','experiments/native-worker-vio/data.mjs','experiments/basalt-frontend-pipeline/wasi/host.js','experiments/basalt-frontend-pipeline/wasi/client.mjs','experiments/basalt-frontend-pipeline/wasi/frontend.cpp','experiments/basalt-frontend-pipeline/lifecycle/host-binary.js','experiments/basalt-frontend-pipeline/rolling/provider.ts','experiments/basalt-frontend-pipeline/worker-source-v3/module-loader.mjs','experiments/basalt-frontend-pipeline/worker-source-v3/journal.mjs','experiments/basalt-frontend-pipeline/worker-source-v3/inbox.cjs','experiments/public-worker-vio/retirement.mjs','experiments/original-flow-native-runtime/retirement.mjs','experiments/jsfeat-device-profiles/frontend.mjs','experiments/jsfeat-device-profiles/producer.py','experiments/native-worker-vio/public-observer-check/producer.py','experiments/visual-features/tracker.js','experiments/visual-features/feature-observations.js','experiments/visual-features/vendor/jsfeat-selected.cjs','experiments/basalt-frontend-pipeline/run.py']]
 runtime={k:v for k,v in old['runtime'].items()if k in ['python','node','opencv','numpy','calibration','config','cameraIndex','imuIndex']}
 artifacts={'frontend':{'path':'/tmp/walkthu-basalt-frontend-pipeline-external/wasi-frontend-link-9c8d5796-89fc-477a-ad3f-5867df381317/frontend.wasm','bytes':3271389,'sha256':'fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9'},'backend':{'path':'/tmp/walkthu-basalt-frontend-pipeline-external/lifecycle-build-c81d530c-8814-41d6-a4a9-15f65312b179/reactor.wasm','bytes':4658684,'sha256':'659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701'}}
 runtime={k:{**pin(v['path'])}for k,v in runtime.items()}
 license_path=Path('/tmp/walkthu-basalt-frontend-pipeline-external/worker-assets-0ec541bf-2ee4-4af1-8080-82f5b12da267/assets/apk-assets/walkthu-original-flow-assets/LICENSES.txt');license_pin=pin(license_path)
 inputs=[pin(p)for p in sources];inputs += list(runtime.values())+list(artifacts.values())+[license_pin]
 for p in ['/workspace/Walkthu/node_modules/esbuild/lib/main.js','/workspace/Walkthu/node_modules/@esbuild/linux-x64/bin/esbuild','/workspace/Survey/node_modules/playwright/package.json','/workspace/Survey/node_modules/playwright-core/package.json','/workspace/.cache/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-linux64/chrome-headless-shell']:
  inputs.append(pin(p))
 plan={'schema':'walkthu-provided-public-packaged-plan/v1','executionTree':str(ROOT),'counts':{'nominal':201,'prefix':101,'empty':1,'frozen':2},'expectedTransactions':305,'expectedControls':18,'whole_s':600,'execution_s':570,'control_s':120,'materialization_s':60,'maxFileBytes':33554432,'maxOutputBytes':134217728,'diskReserveBytes':536870912,'initMs':5000,'processMs':900,'frameMs':1000,'watchdogMs':1001,'uiGateMs':250,'journalMs':5000,'sourceCadence':'original provided20Hz; not measuredAndroid cadence','resolution':[240,240],'sampling':'native floor-centre nearest; sourceuint16//256','sourceProfile':'providedDS; noAndroid source/model facts','maxIterationsConfigValue':7,'maxActualAttempts':8,'inputImuHash':'SHA256(JSON.stringify(actual header.imu after parse)) before stringbridge; checked againWorker and acrossprefix','prefixPairs':101,'nativeParity':'failed','geometricVerification':None,'nativeQualified':False,'GTRead':False,'runtime':runtime,'artifacts':artifacts,'licenses':license_pin,'inputs':inputs,'sourceImages':prior['sourceImages'],'runtimeFingerprintLimit':'selected executables/native modules/current WASM bodies; not full OS or historical build attestation','original4fbdUnchanged':True,'sourcePreparedBeforePublicRows':True}
 (HERE/'plan.json').write_text(json.dumps(plan,indent=2)+'\n');print(hashlib.sha256((HERE/'plan.json').read_bytes()).hexdigest())
if __name__=='__main__':main()
