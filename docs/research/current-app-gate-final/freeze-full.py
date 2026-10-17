"""Create a new exact source/dependency plan; does not launch verification."""
import argparse, hashlib, json, os, subprocess, sys, uuid
from pathlib import Path

q=argparse.ArgumentParser();q.add_argument('--root',required=True,type=Path)
q.add_argument('--main',required=True,type=Path);q.add_argument('--copy',required=True,type=Path)
q.add_argument('--output',required=True,type=Path);q.add_argument('--release',action='store_true')
q.add_argument('--other-future-bytes',required=True,type=int);q.add_argument('--head',required=True);a=q.parse_args()
assert a.other_future_bytes>=128*1024**2 and not a.output.exists()
root=a.root.resolve();h=Path(__file__).resolve().parent
assert root.is_relative_to('/dev/shm') and a.output.resolve().is_relative_to('/dev/shm')
APP_BASE=a.head
protected=['apps','packages','scripts','experiments','package.json','package-lock.json']
def git(path,*args):return subprocess.check_output(['git',*args],cwd=path,text=True,timeout=15).strip()
def sha(path):
    with Path(path).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def pin(path):return {'path':str(path),'sha256':sha(path)}
assert not git(root,'status','--porcelain','--untracked-files=all')
trees={p:git(root,'rev-parse','HEAD:'+p)for p in protected}
assert trees['apps']==git(a.main,'rev-parse','HEAD:apps')
assert trees['packages']==git(a.main,'rev-parse','HEAD:packages')
assert git(root,'rev-parse','HEAD')==a.head
assert git(root,'rev-parse','HEAD:apps')==git(root,'rev-parse',APP_BASE+':apps')
# DB fixtures read supabase/migrations outside the old supervisor's tree list.
# Pin every tracked checkout body, including those migrations and root configs.
# Fresh generated receipts remain external/untracked and cannot replace inputs.
files=git(root,'ls-files').splitlines()
assert 'experiments/iphone-motion-check/package.json'in files
assert 'experiments/go-vio-runtime/contract.cjs'in files
records=[{'path':p,'sha256':sha(root/p),'bytes':(root/p).stat().st_size}for p in files]
copy=json.loads((a.copy/'receipt.json').read_bytes())
assert copy['status']=='passed'and sha(a.copy/'dependencies.json')==copy['dependencyManifestSha256']
a.output.mkdir(mode=0o700)
manifest=a.output/'source-files.json';manifest.write_text(json.dumps(records,indent=2)+'\n')
node=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
assert subprocess.check_output([str(node),'--version'],text=True,timeout=5).strip()=='v22.23.3'
plan={'schema':'walkthu-isolated-full-gate/v1','release':a.release,'root':str(root),
  'app_base':APP_BASE,'source_head':git(root,'rev-parse','HEAD'),'trees':trees,
  'command':['npm','run','verify:lint'],'workers':1,'node_options':'--max-old-space-size=2048',
  'own_future_bytes':3*1024**3,'other_future_bytes':a.other_future_bytes,
  'tmp_admission_bytes':512*1024**2,'output_admission_bytes':1024**3,'output_filesystem':'/dev/shm','actual_copy_phase_bounds':copy['bounds'],'inside_margin_bytes':1024**3,'whole_cap_s':3740,'execution_cap_s':3600,
  'output':'/dev/shm/walkthu-full-gate-actual-'+str(uuid.uuid4()),'label':'isolated-shm-full-current',
  'source_manifest':pin(manifest),'dependencies':pin(a.copy/'dependencies.json'),
  'tools':{n:pin(p)for n,p in [('runner',h/'run-full.py'),('freezer',Path(__file__).resolve()),
      ('python',Path(sys.executable).resolve()),('node',node),('npm',node.parent/'npm'),
      ('supervisor',root/'scripts/check-application-gate.py')]},
  'installed_copy_receipt':pin(a.copy/'receipt.json'),
  'materialization_source_manifest':pin(a.copy/'source-materialization.json'),
  'scope':'EVERY tracked checkout body, including apps/packages/scripts/experiments/supabase migrations/root configs and iPhone package scope. All independently copied regular dependency original/target bodies and owned aliases. Existing executable /dev/shm; unchanged default Next output/config. No original generated output writes.',
  'network':'Inherited proxy/CA/auth guards retained; free official production font downloads permitted. No dependency installs, telemetry, customer uploads or fabricated fonts.'}
path=a.output/'plan.json';path.write_text(json.dumps(plan,indent=2)+'\n')
print(json.dumps({'plan':str(path),'sha256':sha(path),'release':a.release,'regular_source_files':len(records),'source_bytes':sum(r['bytes']for r in records),'source_head':plan['source_head'],'trees':trees}))
