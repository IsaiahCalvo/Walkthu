"""MIT. Freeze prospective experimental target method before Worker outputs."""
from pathlib import Path
import hashlib,json
HERE=Path(__file__).resolve().parent
BASE=HERE.parent

def pin(p):
 p=Path(p);return{'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def main():
 original=json.loads((BASE/'plan.json').read_text());receipt=BASE/'wasi/results/diagnostic/receipt.json';r=json.loads(receipt.read_text())
 if r['status']!='completed-wasi-frontend-diagnostic'or r['authored_actual_check']['successfulPackets']!=48 or r['authored_actual_check']['parityPassed']is not False:raise ValueError('actual-diagnostic-failed-parity-authority')
 refs=Path('/tmp/walkthu-basalt-frontend-pipeline-external/run-f7dec874-d722-45d7-a363-6d5109519224/basalt-nominal/raw.jsonl');images=[json.loads(row)['input']['source_image_sha256']for row in refs.read_text().splitlines()]
 if len(images)!=201:raise ValueError('all-fixed-201-source-image-identities')
 extra=[p for p in HERE.iterdir()if p.is_file()and p.name!='plan.json']+[BASE/'wasi/client.mjs',BASE/'wasi/host.js',BASE/'lifecycle/host-binary.js',BASE/'rolling/provider.ts',BASE.parent/'public-worker-vio/retirement.mjs',receipt,BASE/'wasi/results/diagnostic/source-compiler-audit.json',Path(r['artifacts']['frontend.wasm']['path'])]
 backendPins=BASE/'lifecycle/results/build/artifact-pins.json';backend=json.loads(backendPins.read_text())['reactor.wasm'];extra +=[backendPins,Path(backend['path'])]
 runtime=original['runtime'];extra +=[Path(v['path'])for v in runtime.values()]
 browserFile=Path('/opt/pw-browsers/chromium-1194/chrome-linux/chrome')
 if not browserFile.exists():
  import subprocess
  browserFile=Path(subprocess.check_output([original['runtime']['node']['path'],'-e',"process.stdout.write(require('/workspace/Survey/node_modules/playwright').chromium.executablePath())"],text=True,timeout=5))
 extra +=[Path('/workspace/.cache/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-linux64/chrome-headless-shell'),browserFile,Path('/workspace/Walkthu/node_modules/esbuild/lib/main.js'),Path('/workspace/Walkthu/node_modules/@esbuild/linux-x64/bin/esbuild'),Path('/workspace/Survey/node_modules/playwright/package.json')]
 sources={p['path']:p for p in original['sources']}
 oldInventory=json.loads((BASE/'worker/results/public-first/external-inventory.json').read_text());oldRaw={name:next(v for v in oldInventory if v['path'].endswith('/'+name+'-raw.jsonl'))for name in ['nominal','prefix','empty','frozen']}
 extra +=[Path(v['path'])for v in oldRaw.values()]+[BASE/'worker/results/public-first/publication.json']
 for p in extra:sources[str(p)]=pin(p)
 p={'schema':'walkthu-experimental-original-flow-worker-source-v3','executionTree':str(HERE.parent.parent.parent),'inputs':list(sources.values()),'runtime':runtime,'completedDiagnostic':pin(receipt),'sourceImages':images,'counts':{'nominal':201,'prefix':101,'empty':1,'frozen':2},'allTransactions':305,'oldRaw':oldRaw,'oldWholeFailureImmutable':True,'researchTransport':'public-research-loopback-inbox-v2','sourceTransport':'worker-loopback-source-get-v3','sourceFetchInsideProductDeadline':True,'durableTailRequiredBeforeACK':True,'journalWholeMs':5000,'whole_s':600,'execution_s':570,'sourceCadenceHz':20,'sourceProfile':'provided-TUMVI-DS320x240-INTER_AREA','backendSha256':'659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701','frontendSha256':'fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9','numericalParity':'failed','numericCriteriaWidened':False,'geometricHealth':None,'nativeQualified':False,'GTRead':False,'initMs':5000,'rpcMs':900,'frameMs':1000,'watchdogMs':1001,'uiGateMs':250,'positiveGates':[30,30,.05,8,3],'lineagePolicy':'rolling-four-mature-sets-v1','maximumAttempts':16,'sourceAssetControlHistoryPreserved':True}
 (HERE/'plan.json').write_text(json.dumps(p,indent=2)+'\n');print(hashlib.sha256((HERE/'plan.json').read_bytes()).hexdigest())
if __name__=='__main__':main()
