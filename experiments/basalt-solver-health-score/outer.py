#!/usr/bin/env python3
"""MIT. Finite180s outer observation; pure scoring child only."""
import time
START=time.monotonic()
import hashlib,json,os,signal,subprocess,sys,uuid
from pathlib import Path
HERE=Path(__file__).resolve().parent
os.sched_setaffinity(0,{4})
root=Path('/tmp/walkthu-basalt-solver-health-score');root.mkdir(exist_ok=True)
out=root/str(uuid.uuid4());out.mkdir();child=out/'child';child.mkdir()
argv=[sys.executable,str(HERE/'run.py'),'--output',str(child)]
with (out/'stdout.txt').open('w') as stdout,(out/'stderr.txt').open('w') as stderr:
    p=subprocess.Popen(argv,stdout=stdout,stderr=stderr,start_new_session=True,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'})
    timed=False
    try:p.wait(timeout=max(0,170-(time.monotonic()-START)))
    except subprocess.TimeoutExpired:
        timed=True;os.killpg(p.pid,signal.SIGTERM)
        try:p.wait(timeout=2)
        except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);p.wait(timeout=2)
try:os.killpg(p.pid,0);absent=False
except ProcessLookupError:absent=True
terminal=None
try:terminal=json.loads((out/'stdout.txt').read_text().splitlines()[-1])
except (ValueError,IndexError):pass
record={'schema':'walkthu-basalt-solver-health-outer/v1','argv':argv,'python':sys.version,'actual_affinity':sorted(os.sched_getaffinity(0)),'exit_code':p.returncode,'timed_out':timed,'process_group_absent':absent,'whole_cap_s':180,'child_terminal':terminal,'persisted_wall_lower_bound_s':time.monotonic()-START,'contention':'CPU4 only, other agents on other cores/shared memory possible; not latency qualification'}
record['passed']=p.returncode==0 and not timed and absent and terminal is not None and terminal['within_execution_cap'] and record['persisted_wall_lower_bound_s']<180
with (out/'outer.json').open('w') as stream:json.dump(record,stream,indent=2);stream.write('\n');stream.flush();os.fsync(stream.fileno())
post=time.monotonic()-START
print(json.dumps({'external_output':str(out),'passed':record['passed'] and post<180,'actual_post_write_wall_s':post,'within_whole_cap':post<180,'process_group_absent':absent,'outer_sha256':hashlib.sha256((out/'outer.json').read_bytes()).hexdigest()}),flush=True)
sys.exit(0 if record['passed'] and post<180 else 1)
