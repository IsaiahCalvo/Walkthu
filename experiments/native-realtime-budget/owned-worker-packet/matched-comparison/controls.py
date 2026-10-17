# SPDX-License-Identifier: MIT
# Two strictly sequential pure groups; no assets, browser, Worker or kernel.
from pathlib import Path
import argparse, os, subprocess, sys
p=argparse.ArgumentParser();p.add_argument('--node',required=True);a=p.parse_args();here=Path(__file__).resolve().parent
commands=[[a.node,'--max-old-space-size=256','--test',str(here/'contract.test.mjs')],[sys.executable,'-B','-m','unittest','-v','test_seal_inputs.py']]
for command in commands:
 result=subprocess.run(command,cwd=here,timeout=20,env={k:v for k,v in os.environ.items()if k not in ['NODE_OPTIONS','NODE_PATH','LD_PRELOAD']})
 if result.returncode:sys.exit(result.returncode)
print('AUTHORED_MATCHED_CONTROLS_EXPECTED node=15 python=5; no runtime qualification')
