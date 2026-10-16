"""Future leased20s: one mechanical source-normalization check + nine authored loader/lifecycle/process tests."""
from pathlib import Path
import subprocess,sys
H=Path(__file__).resolve().parent
for command in[[sys.executable,str(H/'host_source_proof.py')],['node','--test',str(H/'startup.test.mjs'),str(H/'processes.test.cjs')]]:
 result=subprocess.run(command,check=False)
 if result.returncode:raise SystemExit(result.returncode)
