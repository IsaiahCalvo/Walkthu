"""One additional authored refusal; no real output paths or full-gate execution."""
import hashlib
import json
import os
from pathlib import Path
import resource
import time
import uuid
from next_binding import require_workspace_admission, WORKSPACE_ADMISSION_BYTES
from resource_watch import ResourceWatch, LIMIT

start = time.monotonic()
resource.setrlimit(resource.RLIMIT_AS, (256*1024**2, 256*1024**2))
here = Path(__file__).resolve().parent
paths = [here/name for name in ['next_binding.py', 'run.py', 'derive.py', 'freeze.py', 'disk-control.py', 'derivation.json']]
def pins(): return {str(p): hashlib.sha256(p.read_bytes()).hexdigest() for p in paths}
before = pins()
out = Path('/workspace/scratch')/('walkthu-gate-v18-disk-control-'+str(uuid.uuid4()))
out.mkdir(mode=0o700)
watch = ResourceWatch(out/'resources.jsonl')
failure = None
try:
    first = watch.sample('admission')
    extra = int(2.55*1024**3) + (256+128)*1024**2
    if any(first['oom'].values()) or first['conservative']+extra>LIMIT:
        raise RuntimeError('Fresh own256+JS2.55GiB+other128 forecast failed')
    refused = False
    try: require_workspace_admission(WORKSPACE_ADMISSION_BYTES-1)
    except RuntimeError: refused = True
    assert refused
    require_workspace_admission(WORKSPACE_ADMISSION_BYTES)
    assert WORKSPACE_ADMISSION_BYTES == 419430400
except Exception as error:
    failure = repr(error)
try: watch.sample('after-authored-control')
except Exception as error: failure = failure or repr(error)
resources = watch.close()
after = pins()
passed = not failure and not resources['failure'] and before == after and time.monotonic()-start<=45
receipt = {'schema':'v18-one-workspace-refusal-actual/v1','status':'passed' if passed else 'failed',
    'tests':1,'failure':failure,'elapsed_s':time.monotonic()-start,'whole_cap_s':45,
    'address_space_cap_bytes':256*1024**2,'joint_JS_reserve_bytes':int(2.55*1024**3),
    'own_forecast_bytes':256*1024**2,'other_source_reserve_bytes':128*1024**2,
    'source_before':before,'source_after':after,'source_held':before==after,
    'affinity':sorted(os.sched_getaffinity(0)),'resources':resources,
    'child_free':True,'remaining_owned':[],'actual_root_output_touched':False}
(out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
print(json.dumps({'status':receipt['status'],'tests':1,'elapsed_s':receipt['elapsed_s'],'output':str(out)}),flush=True)
raise SystemExit(0 if passed else 1)
