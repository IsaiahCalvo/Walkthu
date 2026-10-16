# SPDX-License-Identifier: MIT
# Authored harness controls only; no application imports, browser, Worker or numerical module.
import pathlib,subprocess,sys,json,time
root=pathlib.Path(__file__).resolve().parents[2]
node='/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node'
commands=[['node-source-and-cleanup',[node,'--max-old-space-size=256','--test',str(root/'experiments/native-realtime-budget/producer.test.mjs'),str(root/'experiments/native-realtime-budget/cleanup.test.mjs')]],['python-file-budgets',[sys.executable,'-B',str(root/'experiments/native-realtime-budget/test_process_limits.py')]]]
rows=[]
for name,command in commands:
    start=time.monotonic();result=subprocess.run(command,cwd=root)
    rows.append({'stage':name,'exit_code':result.returncode,'elapsed_s':time.monotonic()-start})
    print(json.dumps({'stages':rows}),flush=True)
    if result.returncode:raise SystemExit(result.returncode)
