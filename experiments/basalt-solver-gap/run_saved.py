"""MIT. Fixed sealed601x4 leaf-only evaluation, no estimator or new data."""
import time
START=time.monotonic()
import hashlib,json,os,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1]
sys.path.insert(0,str(ROOT/'experiments/basalt-geometric-residual-observer/negative-replay'))
from owned_runner import Runner
NODE=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
OUTPUT=Path(sys.argv[1])
CONTROLS=Path('/tmp/walkthu-basalt-solver-gap-checks-v5')
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def main():
    os.sched_setaffinity(0,{1});OUTPUT.mkdir(exist_ok=False)
    receipt={'schema':'walkthu-basalt-solver-gap-saved-checks-v1','status':'pending','commands':[],'budget_s':300,'cpu_affinity':[1],
      'shared_host_contention':True,'timing_qualification':False,'estimator_frontend_images_GT_or_new_datasets':False,'native_qualified_positions':0}
    runner=Runner(OUTPUT,START,300,receipt);runner.save()
    files=[p for p in HERE.iterdir() if p.is_file()]
    files+=[ROOT/'packages/shared/src/indoor/basalt-geometric-quality.ts',ROOT/'packages/shared/src/indoor/basalt-geometric-quality-packet.ts']
    pins={str(p):sha(p) for p in files};receipt['source_pins']=pins
    (OUTPUT/'source-pins.json').write_text(json.dumps(pins,indent=2)+'\n');runner.save()
    def verify():
        for p,d in pins.items():
            if sha(p)!=d:raise ValueError('source changed:'+p)
    try:
        controls=json.loads((CONTROLS/'receipt.json').read_bytes())
        if controls['status']!='passed' or controls.get('no_child_running') is not True:raise ValueError('actual current authored controls/types required')
        # The source set may grow only by orchestration files since controls; all tested source bytes must match.
        for p,d in controls['source_pins'].items():
            if sha(p)!=d:raise ValueError('tested source bytes changed:'+p)
        receipt['controls_receipt_sha256']=sha(CONTROLS/'receipt.json')
        runner.run([NODE,HERE/'evaluate.mjs',CONTROLS/'policy.mjs',OUTPUT,OUTPUT/'source-pins.json'],'sealed2404-leaf-only',240)
        summary=json.loads((OUTPUT/'summary.json').read_bytes())
        if summary['status']!='passed' or summary['queries']!=2404 or summary['prefixQueries']!=404:raise ValueError('allqueries and causal prefixes required')
        verify();receipt.update(status='passed',source_unchanged=True,summary=summary)
    except BaseException as e:receipt.update(status='failed',error=type(e).__name__+': '+str(e))
    finally:
        receipt['no_child_running']=all(c.get('cleanup_complete') is True for c in receipt['commands']);receipt['within_budget']=time.monotonic()-START<=300
        if not receipt['no_child_running'] or not receipt['within_budget']:receipt['status']='failed'
        runner.save();print(json.dumps({'status':receipt['status'],'post_receipt_wall_s_lower_bound':time.monotonic()-START,'no_child_running':receipt['no_child_running'],'final_same_process_tail':'unmeasured'}))
    return 0 if receipt['status']=='passed' and time.monotonic()-START<=300 else 1
if __name__=='__main__':raise SystemExit(main())
