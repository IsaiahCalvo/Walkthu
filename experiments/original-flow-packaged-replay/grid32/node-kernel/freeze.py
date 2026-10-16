"""MIT. Source/asset and binary-section metadata only; no target execution."""
from pathlib import Path
import ast,hashlib,json,os
HERE=Path(__file__).resolve().parent;GRID=HERE.parent;BASE=GRID.parent

def pin(p):
 p=Path(p);return{'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def memories(p):
 b=Path(p).read_bytes()
 if b[:8]!=b'\0asm\x01\0\0\0':raise ValueError('actual-wasm-magic')
 def u(i):
  n=shift=0
  while True:
   q=b[i];i+=1;n|=(q&127)<<shift
   if q<128:return n,i
   shift+=7
   if shift>63:raise ValueError('bounded-wasm-metadata')
 i=8;result=[]
 while i<len(b):
  kind=b[i];size,j=u(i+1);end=j+size
  if end>len(b):raise ValueError('bounded-section')
  if kind==5:
   count,k=u(j)
   for _ in range(count):
    flags,k=u(k);minimum,k=u(k);maximum=None
    if flags&1:maximum,k=u(k)
    result.append({'minimumBytes':minimum*65536,'maximumBytes':None if maximum is None else maximum*65536,'flags':flags,'residentBytes':'UNMEASURED'})
  i=end
 return result

def main():
 browser=GRID/'runtime/plan.json';old=json.loads(browser.read_text());asset=Path('/tmp/walkthu-original-flow-packaged-replay-external/grid32-assets-0b20d6f1-0dff-429b-82a1-5cd307edc97d/assets');manifest=json.loads((asset/'manifest.json').read_text())
 if pin(asset/'manifest.json')['sha256']!='08de0cd6dc61ef1da1b76bd2c36663cf4a8121bb7b8d5c2537d9d7699ee2def1':raise ValueError('accepted-actual-assets')
 metadata={k:memories(asset/(k+'.wasm'))for k in ['frontend','backend']}
 (HERE/'memory-declarations.json').write_text(json.dumps({'scope':'actual binary section metadata, no instantiate/execute; declarations not resident usage','modules':metadata,'previousNodeMeasuredPhysicalFootprint':None},indent=2)+'\n')
 paths={p['path']for p in old['inputs']if not any(s in p['path']for s in ['playwright','chrome-headless-shell','/node_modules/esbuild','/node_modules/@esbuild'])}
 paths.update(str(p)for p in HERE.iterdir()if p.is_file()and p.name!='plan.json');paths.update(str(p)for p in[GRID/'child_usage.py',BASE/'stage.py',browser,GRID/'runtime/results/materialization/receipt.json',GRID/'runtime/results/materialization/bundle-build-receipt.json',asset/'manifest.json']);paths.update(str(asset/n)for n in manifest['files'])
 plan={**old,'schema':'walkthu-grid32-node-thread-kernel-plan/v1','runtimeRole':'Node-kernel-no-DOM-no-WebView-no-UI','browser305Status':'UNEXECUTED','assetsDir':str(asset),'assetManifest':pin(asset/'manifest.json'),'inputs':[pin(p)for p in sorted(paths)],'expectedControls':4,'controlsSource':'worker-port.test.mjs','controlsStatus':'UNRUN','engineeringPhysicalEstimateBytes':1342177280,'engineeringEstimateIsNotQuota':True,'historicalNodePhysicalMeasurements':None,'actualBinaryMemoryDeclarations':metadata,'parentOldGenerationMiB':256,'workerOldGenerationMiB':256,'workerYoungGenerationMiB':64,'workerStackMiB':8,'guestGrowthEngineeringCeilingBytes':3758096384,'requiresDenseBatchTerminal':True,'rootMetadataEngineeringAllowanceBytes':134217728,'sourceWrapperDiffLimits':['exact d883Worker script body reused unchanged','only NodeThread event/message/termination adaptation and real loopback fetch to evaluate script','actual clocks/performance/crypto/fetch/WebAssembly; no DOM or synthetic acquisition authority','no frontend/backend numerical/config/source-pixel/IMU changes'],'noTargetOrControlsRunAtFreeze':True}
 for p in HERE.glob('*.py'):ast.parse(p.read_text())
 (HERE/'plan.json').write_text(json.dumps(plan,indent=2)+'\n');print(hashlib.sha256((HERE/'plan.json').read_bytes()).hexdigest())
if __name__=='__main__':main()
