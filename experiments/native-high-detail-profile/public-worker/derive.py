#!/usr/bin/env python3
"""MIT. Immutable research transport reuse, distinct provided-source authority."""
from pathlib import Path
import hashlib,json,difflib,subprocess
H=Path(__file__).resolve().parent;R=H.parents[2];BASE='c14e3fe8'
sha=lambda b:hashlib.sha256(b).hexdigest()
def read(p):return subprocess.check_output(['git','show',BASE+':'+p],cwd=R,timeout=10)
items={'client.mjs':'experiments/original-flow-packaged-replay/client.mjs','telemetry.mjs':'experiments/original-flow-packaged-replay/telemetry.mjs','journal.mjs':'experiments/basalt-frontend-pipeline/worker-source-v3/journal.mjs','inbox.cjs':'experiments/basalt-frontend-pipeline/worker-source-v3/inbox.cjs','producer-owner.cjs':'experiments/original-flow-packaged-replay/producer-owner.cjs','retirement.mjs':'experiments/original-flow-packaged-replay/grid32/node-kernel/negative-retirement-v2/retirement.mjs'}
files=[]
for name,p in items.items():
 old=read(p);s=old.decode()
 for a,b in [('walkthu-provided-public-flow-runtime/v1','walkthu-high-detail-provided-flow-runtime/v1'),('walkthu-provided-public-flow-worker/v1','walkthu-high-detail-provided-flow-worker/v1'),('walkthu-provided-public-flow-progress/v1','walkthu-high-detail-provided-flow-progress/v1'),('provided-TUMVI-room1-calibration-no-phone-authority','provided-TUMVI-room1-calibration-no-phone-authority/high-detail-v1')]:s=s.replace(a,b)
 if name=='client.mjs':
  s=s.replace('tail=null,lastComplete=0;', 'tail=null,lastComplete=0,actualGenericAdmission=null;')
  s=s.replace("throw Error('native-worker-ready-contract');", "throw Error('native-worker-ready-contract');actualGenericAdmission=boundedData(ready.actualGenericAdmission,32768);if(actualGenericAdmission.status!=='actual-created-before-first-frame')throw Error('actual-generic-create-admission');")
  s=s.replace('    waitDurable,', '    waitDurable,actualGenericAdmission,')
 (H/name).write_text(s);files.append({'path':p,'target':name,'baselineSha256':sha(old),'derivedSha256':sha(s.encode()),'diff':''.join(difflib.unified_diff(old.decode().splitlines(True),s.splitlines(True)))})
(H/'transport-derivation.json').write_text(json.dumps({'baselineCommit':BASE,'scope':'transport/lifecycle only, no numerical change','files':files},indent=2)+'\n')
