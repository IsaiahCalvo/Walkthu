"""Freeze current application sources for write-free types/lint; no tests run."""
import argparse,hashlib,json,subprocess,sys,uuid
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--root',type=Path,required=True);p.add_argument('--head',required=True);p.add_argument('--plan',type=Path,required=True);a=p.parse_args();root=a.root.resolve();h=Path(__file__).resolve().parent
assert not a.plan.exists()
def git(*args):return subprocess.check_output(['git',*args],cwd=root,text=True,timeout=10).strip()
def pin(path):
 path=Path(path).resolve(strict=True)
 with path.open('rb')as f:d=hashlib.file_digest(f,'sha256').hexdigest()
 return{'path':str(path),'sha256':d,'bytes':path.stat().st_size}
assert git('rev-parse','HEAD')==a.head
dirty=git('status','--porcelain','--untracked-files=all').splitlines()
assert not [line for line in dirty if not line[3:].startswith('docs/')],dirty
tracked=git('ls-files').splitlines();selected=[x for x in tracked if not x.startswith('docs/')]
# Include generated route declarations actually visible to the unchanged web tsconfig.
paths={root/x for x in selected}
for name in ['.next/types','.next/dev/types']:
 directory=root/'apps/web'/name
 if directory.exists():paths.update(x for x in directory.rglob('*')if x.is_file())
node=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node');npm=node.parent/'npm'
deps=root/'node_modules';tools=[node,npm,Path(sys.executable).resolve(),h/'prepare-types.py',h/'run-types.py',deps/'typescript/bin/tsc',deps/'typescript/lib/tsc.js',deps/'typescript/lib/_tsc.js',deps/'eslint/bin/eslint.js']
paths.update(tools)
changed=git('diff','--name-only','925a146ba066188fd36c0774db77d75f67ca7be1',a.head,'--','apps/web').splitlines();lint=[x.removeprefix('apps/web/')for x in changed if x.endswith(('.ts','.tsx','.mts','.js','.mjs','.cjs'))and(root/x).exists()]
assert lint
commands=[{'stage':'shared-lint','cwd':str(root),'argv':[str(node),str(npm.resolve()),'run','lint','-w','@walkthrough/shared']},
 {'stage':'web-types-no-incremental','cwd':str(root),'argv':[str(node),'--max-old-space-size=2048',str(deps/'typescript/bin/tsc'),'--project','apps/web/tsconfig.json','--noEmit','--incremental','false']},
 {'stage':'mobile-types-no-incremental','cwd':str(root),'argv':[str(node),'--max-old-space-size=2048',str(deps/'typescript/bin/tsc'),'--project','apps/mobile/tsconfig.json','--noEmit','--incremental','false']},
 {'stage':'changed-web-source-eslint','cwd':str(root/'apps/web'),'argv':[str(node),'--max-old-space-size=2048',str(deps/'eslint/bin/eslint.js'),'--no-cache',*lint]}]
aliases={str(root/'node_modules/@walkthrough/shared'):str((root/'node_modules/@walkthrough/shared').resolve(strict=True))};assert list(aliases.values())==[str(root/'packages/shared')]
plan={'schema':'walkthu-current-types-lint/v1','release':True,'root':str(root),'sourceHead':a.head,'sourceTrees':{x:git('rev-parse',a.head+':'+x)for x in ['apps','packages','scripts','experiments']},'pins':[pin(x)for x in sorted(paths)],'aliases':aliases,'commands':commands,'node':str(node),'output':'/tmp/walkthu-current-types-lint-'+str(uuid.uuid4()),'bounds':{'ownBytes':3*1024**3,'otherBytes':2*1024**3,'wholeSeconds':360,'executionSeconds':300},'scope':'All tracked non-documentation source bodies; inherited generated web types pinned separately, not freshly regenerated. NoEmit/nonincremental/shared lint/targeted web lint only; not full verify/build.'}
a.plan.write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'plan':str(a.plan),'sha256':pin(a.plan)['sha256'],'sourceHead':a.head,'pins':len(plan['pins']),'targetedLintFiles':lint,'output':plan['output']}))
