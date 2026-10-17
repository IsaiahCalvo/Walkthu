"""MIT. Source/metadata-only freeze; sealed protocol/case bodies are NOT opened here."""
from pathlib import Path
import ast,hashlib,json,re
H=Path(__file__).resolve().parent;ROOT=Path('/workspace/scratch/indoor-runtime');BASE=Path('/workspace/scratch/native-basalt-jni-external')
def pin(p):
 p=Path(p);h=hashlib.sha256()
 with p.open('rb')as f:
  for b in iter(lambda:f.read(1024**2),b''):h.update(b)
 return {'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':h.hexdigest()}
for p in H.glob('*.py'):ast.parse(p.read_bytes())
seen=set()
def visit(p):
 p=Path(p).absolute()
 if p in seen:return
 seen.add(p)
 if p.suffix not in ['.ts','.mts','.js','.mjs']:return
 for target in re.findall(r'(?:from\s*|import\s*)[\'\"]([^\'\"]+)[\'\"]',p.read_text()):
  if target.startswith('node:'):continue
  if not target.startswith(('/','.')):raise ValueError('explicit-local-import-only:'+target)
  q=Path(target)if target.startswith('/')else p.parent/target
  choices=[q,Path(str(q)+'.ts'),Path(str(q)+'.mts'),Path(str(q)+'.mjs'),Path(str(q)+'.d.mts'),q/'index.ts']
  match=next((v for v in choices if v.is_file()),None)
  if match is None:raise ValueError('unresolved-source-import:'+str(q))
  visit(match)
for p in H.glob('*.ts'):visit(p)
seen.update(p for p in H.iterdir()if p.suffix in ['.py','.md']or p.name in ['provider-port.json','typing-correction.json'])
prior=json.loads((ROOT/'experiments/native-high-detail-profile/config-budget-ablation/longer20hz/carry-post/plan.json').read_bytes());tools={k:pin(prior['tools'][k]['path'])for k in ['node','esbuild','tsc']}
seen.update(Path(x['path'])for x in tools.values())
typescript=ROOT/'node_modules/typescript/lib';seen.add(typescript/'_tsc.js');seen.update(typescript.glob('*.d.ts'))
seen.update((ROOT/'node_modules/@types/node').rglob('*.d.ts'));seen.update((ROOT/'node_modules/undici-types').rglob('*.d.ts'))
reaper=pin(ROOT/'experiments/go-webview-vio-bridge/reaping.py');seen.add(Path(reaper['path']))
runtime=BASE/'gnu-601-runtime-v1/receipt.json';raw=runtime.read_bytes();assert hashlib.sha256(raw).hexdigest()=='768c92b6bbddded5b3c55016efad53765b984184bafba2a25455f19ba8501044';r=json.loads(raw)
prep=json.loads((BASE/'gnu-601-preparation-v2/receipt.json').read_bytes());build=json.loads((BASE/'gnu-601-thin-build-v1/receipt.json').read_bytes())
def sealed(p,value):
 p=Path(p);assert p.is_file()and p.stat().st_size==value['bytes'];return {'path':str(p),'realpath':str(p.resolve()),'bytes':value['bytes'],'sha256':value['sha256']}
protocol=BASE/'gnu-601-runtime-v1/source-paced-consumer.log';log={'path':str(protocol),'realpath':str(protocol.resolve()),'bytes':protocol.stat().st_size,'sha256':r['phases'][0]['log_sha256']}
case=sealed(prep['case_path'],prep['case']);elf=sealed(build['elf_path'],build['elf']);receipt=pin(runtime)
plan={'schema':'walkthu-GNU601-health-post-plan/v1','released':False,'frames':601,'estimatorExecution':False,'GTRead':False,'pins':[pin(p)for p in sorted(seen)],'dataPins':[receipt,case,log,elf],'runtimeReceipt':receipt,'case':case,'protocolLog':log,'elf':elf,'tools':tools,'reaper':reaper,'nodeTypeRoots':str(ROOT/'node_modules/@types'),'prefixes':[1,8,32,128,300],'controls':{'whole_s':120,'work_s':100,'forecast_bytes':512*1024**2,'expected_tests':24},'analyze':{'whole_s':180,'work_s':160,'forecast_bytes':768*1024**2},'independentFrontendKeysAvailable':False,'source_only_freeze':True,'sealedProtocolOrCaseBodiesReadDuringFreeze':False,'physicalAccuracy':None,'nativeQualified':False}
prior=BASE/'gnu-601-post-controls-v1/receipt.json';log=BASE/'gnu-601-post-controls-v1/authored-controls.log';bundle=BASE/'gnu-601-post-controls-v1/bundle-controls.log'
assert pin(prior)['sha256']=='b1214a730741d770fec57b3b2877dd31463286c7ddc84f8af8107ccdb349d2e9'
plan.update(controls_prior_charge_s=26.400,prior_controls=pin(prior),prior_control_log=pin(log))
plan['pins'].extend([pin(prior),pin(log),pin(bundle),pin(BASE/'gnu-601-post-controls-v2/receipt.json')])
(H/'plan.json').write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'source_plan_sha256':pin(H/'plan.json')['sha256'],'source_pins':len(seen),'sealed_bodies_read':False,'released':False}))
