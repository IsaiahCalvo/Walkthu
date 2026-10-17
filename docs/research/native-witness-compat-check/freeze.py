"""Source/metadata freeze only. No Node/tests/compiler. Every inherited pin rechecked at run."""
import ast,hashlib,json,os,resource,subprocess,sys,uuid
from pathlib import Path
resource.setrlimit(resource.RLIMIT_AS,(256*1024**2,256*1024**2))
H=Path(__file__).resolve().parent;R=Path('/workspace/scratch/indoor-witness-compat-scope');ROOT=Path('/workspace/scratch/indoor-runtime');M=1024**2
BASE=Path('/workspace/scratch/indoor-current-app-gate-v19-external/root-20261017T0718/plan.json');BASESHA='b3eb1c4f74c1052f461c93623c5748811c2fe83253910d98a926345b345fb446'
TREES=['apps','packages','package.json','package-lock.json','experiments/native-worker-vio','experiments/visual-features','experiments/original-flow-native-runtime','experiments/basalt-frontend-pipeline','experiments/public-worker-vio','experiments/go-webview-vio-bridge','experiments/go-vio-runtime','experiments/native-auxiliary-adapter','experiments/basalt-generic-context','experiments/basalt-generic-native-worker','experiments/basalt-native-quality','experiments/native-worker-host']
def git(*a):return subprocess.check_output(['git','-c','core.preloadIndex=false','-c','index.threads=1','-C',str(R),*a],text=True,timeout=20).strip()
def pin(f):
 f=Path(f);a=f.stat()
 with f.open('rb')as s:d=hashlib.file_digest(s,'sha256').hexdigest()
 b=f.stat();assert(a.st_dev,a.st_ino,a.st_size,a.st_mtime_ns,a.st_ctime_ns)==(b.st_dev,b.st_ino,b.st_size,b.st_mtime_ns,b.st_ctime_ns)
 return {'realpath':str(f.resolve(strict=True)),'bytes':b.st_size,'sha256':d,'basis':'fresh-source-body'}
def main():
 raw=BASE.read_bytes();assert hashlib.sha256(raw).hexdigest()==BASESHA;base=json.loads(raw);inputs={}
 for name,v in base['inputs'].items():
  if name.startswith(tuple(str(ROOT/x)+'/'for x in('node_modules','apps/mobile/node_modules','apps/web/node_modules')))or name.startswith('/workspace/scratch/walkthu-node22-tools/'):
   f=Path(name);assert f.stat().st_size==v['bytes']and str(f.resolve(strict=True))==v['realpath'];inputs[name]={**v,'basis':'prior-sealed-installed-plan-metadata-only-reuse; mandatory-run-body-check'}
 assert git('rev-parse','HEAD')=='fbead8187e53025fa0692984ad7f8edfd0ff27f7'
 assert not git('status','--porcelain','--untracked-files=all','--',*TREES)
 for n in git('ls-files','--',*TREES).splitlines():
  f=R/n
  if f.is_file()and f.suffix in('.ts','.tsx','.mts','.js','.jsx','.mjs','.cjs','.json','.css')and not any(x in f.parts for x in('android','results','build','node_modules')):inputs[str(f)]=pin(f)
 for n in subprocess.check_output(['git','-c','core.preloadIndex=false','-c','index.threads=1','-C',str(ROOT),'ls-files','--','packages/shared/src'],text=True,timeout=20).splitlines():
  f=ROOT/n
  if f.suffix in('.ts','.tsx','.mts','.js','.mjs','.json'):inputs[str(f)]=pin(f)
 inputs[str(ROOT/'apps/web/eslint.config.mjs')]=pin(ROOT/'apps/web/eslint.config.mjs')
 for f in H.iterdir():
  if f.is_file()and f.suffix in('.py','.mjs','.json')and f.name not in ('plan.json','prepared-index.json'):inputs[str(f)]=pin(f)
 inputs[str(Path(sys.executable).resolve())]=pin(Path(sys.executable).resolve())
 node='/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node';assert node in inputs
 def command(label,argv,cap,**extra):return {'label':label,'argv':argv,'cap_s':cap,'cwd':str(R),'abort_on_failure':True,**extra}
 tests=['src/features/capture/native-basalt-witness-owned-port.test.ts','src/features/capture/native-basalt-witness-capture-port.test.ts'];commands=[command('focused-port15',[node,'--max-old-space-size=256',str(ROOT/'node_modules/vitest/vitest.mjs'),'run',*tests,'--maxWorkers','1','--no-file-parallelism','--no-cache','--reporter=default','--reporter=json','--outputFile={OUT}/focused-port15.json'],50,expected_tests=15,report='focused-port15.json')]
 commands[0]['cwd']=str(R/'apps/mobile')
 commands.append(command('production-rules-two-leaf-lint',[node,'--max-old-space-size=384',str(H/'lint.mjs'),'{OUT}'],50))
 commands.append(command('full-mobile-types',[node,'--max-old-space-size=1024',str(ROOT/'node_modules/typescript/bin/tsc'),'--noEmit','--project',str(R/'apps/mobile/tsconfig.json')],120,owned_rss_bytes=1536*M,physical_estimate_bytes=1280*M))
 p={'schema':'walkthu-native-witness-compat-focused-plan/v1','source_frozen':True,'source_root':str(R),'source_commit':git('rev-parse','HEAD'),'protected_trees':TREES,'cpu':1,'physical_estimate_bytes':1280*M,'owned_rss_bytes':512*M,'output_cap_bytes':32*M,'whole_cap_s':180,'work_cap_s':150,'receipt_schema':'native-witness-compat-focused-actual/v1','inputs':inputs,'commands':commands,'source_graph_basis':'current-main f727a3ee producer5af + exact33587 sourcefix patch as947e13e9 + fixture-only required reason fbead818; full mobile/web/shared/import namespaces materialized; actualfulltypes stillrequired','inherited_installed_plan':{'path':str(BASE),'sha256':BASESHA,'status':'identity-source only; oldfailedv19notrelabeledPASS'},'stage_envelopes':{'test_and_lint':{'forecast_bytes':512*M,'sampled_owned_cap_bytes':512*M},'full_mobile_types':{'Node_heap_MiB':1024,'forecast_bytes':1280*M,'sampled_owned_cap_bytes':1536*M}},'prospective_other_future_growth_bytes':1280*M,'other_forecast_basis':'JS maximum physical1GiB + joint source256MiB; parent serial admission still required','dynamic_DSO_and_unsealed_installed_dependency_closure':'UNKNOWN beyond pinned installed/source bodies'}
 out=Path('/workspace/scratch/native-witness-compat-check-external')/('prepared-'+uuid.uuid4().hex);out.mkdir(parents=True,mode=0o700);body=(json.dumps(p,indent=2,sort_keys=True)+'\n').encode();(out/'plan.json').write_bytes(body);index={'plan':str(out/'plan.json'),'sha256':hashlib.sha256(body).hexdigest(),'pins':len(inputs),'source_commit':p['source_commit'],'actual':'UNRUN'};(H/'prepared-index.json').write_text(json.dumps(index,indent=2)+'\n');print(json.dumps(index))
if __name__=='__main__':main()
