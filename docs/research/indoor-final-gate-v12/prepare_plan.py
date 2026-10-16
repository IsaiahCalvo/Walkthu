"""Snapshot an UNRELEASED exact full-gate plan after app source settles."""
import argparse
import ast
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

HERE=Path(__file__).resolve().parent

def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--root',required=True);p.add_argument('--node',required=True);p.add_argument('--output',required=True);p.add_argument('--label',default='mounted-full-v12');args=p.parse_args()
    start=time.monotonic();root=Path(args.root).resolve();node=Path(args.node).resolve()
    supervisor=root/'scripts/check-application-gate.py'
    source=supervisor.read_bytes()
    paths=next(ast.literal_eval(n.value) for n in ast.parse(source).body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='source_paths' for t in n.targets))
    def git(*argv):return subprocess.check_output(['git',*argv],cwd=root,text=True,timeout=max(.001,25-(time.monotonic()-start))).strip()
    if git('status','--porcelain','--untracked-files=all','--',*paths):raise RuntimeError('Commit all protected source before snapshot')
    trees={path:git('rev-parse','HEAD:'+path) for path in paths}
    version=subprocess.check_output([str(node),'--version'],text=True,timeout=5).strip()
    if not version.startswith('v22.'):raise RuntimeError('Pinned Node22 required')
    npm=Path(shutil.which('npm',path=str(node.parent)+os.pathsep+os.environ.get('PATH','')) or '').resolve()
    plan=json.loads((HERE/'plan-template.json').read_text())
    plan.update(root=str(root),label=args.label,source_commit=git('rev-parse','HEAD'),source_trees=trees)
    files={'wrapper':HERE/'run.py','monitor':HERE/'resource_watch.py','supervisor':supervisor,'node':node,'npm':npm,'python':Path(sys.executable).resolve(),'git':Path(shutil.which('git')).resolve()}
    plan['tools']={name:{'path':str(path),'sha256':sha(path)} for name,path in files.items()};plan['tools']['node']['version']=version
    plan['snapshot_limit']='Unreleased plan only. Root must settle source, authorize full execution and record exact released plan hash. No gate started.'
    with Path(args.output).open('x') as out:json.dump(plan,out,indent=2);out.write('\n')
    print(json.dumps({'plan':args.output,'sha256':sha(args.output),'release':False,'elapsed_s':time.monotonic()-start}))

if __name__=='__main__':main()
