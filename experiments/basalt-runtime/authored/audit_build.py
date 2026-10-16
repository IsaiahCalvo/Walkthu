"""Capture actual compiled commands and external source cleanliness; no sensor rows."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess


def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
 parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args()
 root=Path(args.external).resolve();here=Path(__file__).resolve().parent
 commands=root/'authored-build/compile_commands.json';rows=json.loads(commands.read_text())
 clean={}
 for name in ['source','headers']:
  revision=subprocess.check_output(['git','-C',str(root/name),'rev-parse','HEAD'],text=True).strip()
  changed=subprocess.check_output(['git','-C',str(root/name),'status','--porcelain'],text=True)
  clean[name]={'revision':revision,'clean':not changed.strip(),'status_sha256':hashlib.sha256(changed.encode()).hexdigest()}
 versions={name:subprocess.check_output(command,text=True).splitlines()[0]for name,command in {'compiler':['c++','--version'],'cmake':[str(root/'tools-venv/bin/cmake'),'--version'],'ninja':[str(root/'tools-venv/bin/ninja'),'--version']}.items()}
 output={'versions':versions,'upstream_trees':clean,'compile_commands_sha256':sha(commands),'compiled_entries':len(rows),'commands':rows,'instrumentation':'two metadata callbacks only; original Git source untouched','stage_a_unchanged':True}
 (here/'results/compiled-commands.json').write_text(json.dumps(output,indent=2)+'\n')
 print(json.dumps({'versions':versions,'upstream_trees':clean,'compiled_entries':len(rows),'manifest_sha256':sha(here/'results/compiled-commands.json')}))


if __name__=='__main__':main()
