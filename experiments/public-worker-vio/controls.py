"""Future explicit lease only:38 protocol/transform assertions plus3 causal comparison controls."""
from pathlib import Path
import subprocess,sys
H=Path(__file__).resolve().parent
for cmd in [[sys.executable,str(H/'test_prepare.py')],['node','--test',str(H/'transport-v2.test.cjs'),str(H/'compare.test.cjs'),str(H.parent/'go-vio-runtime/contract.test.cjs'),str(H.parent/'go-webview-vio-bridge/bridge.test.cjs')]]:
 r=subprocess.run(cmd,check=False)
 if r.returncode:raise SystemExit(r.returncode)
