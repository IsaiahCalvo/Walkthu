"""Future ROOT-approved source freeze only; never runs Node/Kotlin/SDK/Metro.
Not invoked during the exclusive guest. Exact root commit must include factory fixes.
"""
import argparse,hashlib,json,subprocess,sys
from pathlib import Path
H=Path(__file__).resolve().parent;R=Path('/workspace/scratch/indoor-runtime')
TREES=['apps','packages','scripts','package.json','package-lock.json','experiments/native-worker-vio','experiments/visual-features','experiments/original-flow-native-runtime','experiments/basalt-frontend-pipeline','experiments/public-worker-vio','experiments/go-webview-vio-bridge','experiments/native-auxiliary-adapter','experiments/basalt-generic-context','experiments/basalt-generic-native-worker','experiments/basalt-native-quality']
def read(p,expected):
 b=Path(p).read_bytes();assert hashlib.sha256(b).hexdigest()==expected;return json.loads(b)
def pin(p):
 p=Path(p);b=p.read_bytes();return {'realpath':str(p.resolve(strict=True)),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'basis':'current-source-body-at-approved-freeze'}
def git(*a):return subprocess.check_output(['git',*a],cwd=R,text=True,timeout=30).strip()
def main():
 q=argparse.ArgumentParser(description=__doc__)
 for x in ('root-commit','template-sha256','base-installed-plan','base-installed-plan-sha256','API-plan-sha256','output'):q.add_argument('--'+x,required=True)
 a=q.parse_args();assert git('rev-parse','HEAD')==a.root_commit
 assert not git('status','--porcelain','--untracked-files=all','--',*TREES),'production-source-not-clean'
 # Mandatory new source exists in the FINAL ROOT; do not use this agent's draft.
 assert 'factoryCameraBindingFailed' in(R/'apps/mobile/src/features/capture/indoor-capture-controller.ts').read_text()
 assert 'availableCapabilitiesRaw' in(R/'apps/mobile/modules/walkthu-indoor-capture/android/src/main/java/expo/modules/walkthuindoorcapture/IndoorCaptureView.kt').read_text()
 p=read(H/'plan.template.json',a.template_sha256);base=read(a.base_installed_plan,a.base_installed_plan_sha256);api=read(R/'experiments/retained-imu32/api-check/plan.json',a.API_plan_sha256)
 p.update(source_commit=a.root_commit,source_frozen=True,protected_trees=TREES,tree_ids={x:git('rev-parse','HEAD:'+x)for x in TREES},inputs={})
 # Reuse sealed installed/tool identities without claiming a fresh body read now.
 # Every selected input is actually rehashed before/after execution by run.py.
 allowed=(str(R/'node_modules')+'/',str(R/'apps/mobile/node_modules')+'/',str(R/'apps/web/node_modules')+'/', '/workspace/scratch/walkthu-node22-tools/')
 for path,v in base['inputs'].items():
  if path.startswith(allowed):
   f=Path(path);assert f.stat().st_size==v['bytes']and str(f.resolve(strict=True))==v['realpath'];p['inputs'][path]={**v,'basis':'sealed-prior-installed-plan-identity-not-fresh-body-rehash'}
 for v in api['inputs']:
  path=v['path'];f=Path(path)
  # Historical API source/helper pins are refreshed below, genuine tools retained.
  if path not in api['sources'] and f.suffix=='.jar' or path.startswith('/usr/lib/jvm/'):
   assert f.stat().st_size==v['bytes']and str(f.resolve(strict=True))==v['realpath'];p['inputs'][path]={k:v[k]for k in ('realpath','bytes','sha256')}
 current=git('ls-files','--',*TREES).splitlines()
 for name in current:
  f=R/name
  if f.suffix in ('.ts','.tsx','.mts','.js','.jsx','.mjs','.cjs','.css','.json','.kt','.gradle') and not any(x in f.parts for x in ('results','node_modules','build')):p['inputs'][str(f)]=pin(f)
 for f in H.iterdir():
  if f.is_file():p['inputs'][str(f)]=pin(f)
 for f in api['sources']:p['inputs'][f]=pin(f)
 p['inputs'][str(Path(sys.executable))]=pin(sys.executable)
 p['inputs'][str(R/'experiments/retained-imu32/api-check/plan.json')]=pin(R/'experiments/retained-imu32/api-check/plan.json')
 p['commands'][-1]['argv']=[x.replace('{output}','{OUT}')for x in api['command']['argv']]
 p['commands'][-1]['required_outputs']=api['required_output_classes']
 for c in p['commands']:
  executable=Path(c['argv'][0]);assert str(executable)in p['inputs'],'unsealed-executable:'+str(executable)
 assert not git('status','--porcelain','--untracked-files=all','--',*TREES)
 assert git('rev-parse','HEAD')==a.root_commit
 p['input_manifest_status']='frozen; fresh actual body verification mandatory at execution; dynamic DSO closure UNKNOWN'
 out=Path(a.output);assert str(out).startswith('/workspace/scratch/indoor-current-app-gate-v19-external/')and not out.exists();out.parent.mkdir(parents=True,exist_ok=True)
 body=(json.dumps(p,indent=2,sort_keys=True)+'\n').encode();out.write_bytes(body);print(json.dumps({'plan':str(out),'sha256':hashlib.sha256(body).hexdigest(),'released':False,'inputs':len(p['inputs'])}))
if __name__=='__main__':main()
