"""MIT. Ordinary bounded authored and sealed-row checks, with owned cleanup."""
import time
START=time.monotonic()
import hashlib,json,os,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
sys.path.insert(0,str(ROOT/'experiments/basalt-geometric-residual-observer/negative-replay'))
from owned_runner import Runner
NODE=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
OUTPUT=Path(sys.argv[1])
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def main():
    os.sched_setaffinity(0,{2});OUTPUT.mkdir(exist_ok=False)
    receipt={'schema':'walkthu-basalt-certified-continuity-checks-v1','status':'pending','commands':[],'budget_s':180,'cpu_affinity':[2],
      'shared_host_contention':True,'no_speed_qualification':True,'backend_frontend_image_or_GT_execution':False,'native_qualified_positions':0}
    runner=Runner(OUTPUT,START,180,receipt)
    files=[p for p in HERE.iterdir() if p.is_file() and p.suffix in ('.py','.ts','.mjs','.md','.json')]
    files+=[ROOT/'packages/shared/src/indoor/basalt-geometric-quality.ts',ROOT/'packages/shared/src/indoor/basalt-geometric-quality-packet.ts']
    pins={str(p):sha(p) for p in files};receipt['source_pins']=pins;runner.save()
    def verify():
        for p,d in pins.items():
            if sha(p)!=d:raise ValueError('source drift:'+p)
    try:
        runner.run([sys.executable,'-B',HERE/'fixtures.py',OUTPUT/'fixture.json'],'authored-template',10)
        runner.run([ROOT/'node_modules/.bin/esbuild',HERE/'test-entry.ts','--bundle','--platform=node','--format=esm','--target=es2017','--outfile='+str(OUTPUT/'policy.mjs')],'bundle',15)
        # The process-wide environment contains paths only; no dataset/private payload.
        os.environ.update(CERT_BUNDLE=str(OUTPUT/'policy.mjs'),CERT_FIXTURE=str(OUTPUT/'fixture.json'))
        runner.run([NODE,'--test','--test-reporter=tap',HERE/'controls.mjs'],'authored-controls',35)
        log=(OUTPUT/'authored-controls.log').read_text()
        if '# pass 19' not in log or '# fail 0' not in log:raise ValueError('all19 controls required')
        runner.run([NODE,ROOT/'node_modules/typescript/bin/tsc','--noEmit','--strict','--skipLibCheck','--module','ESNext','--moduleResolution','Bundler','--target','ES2017','--lib','ES2022,DOM','--types','node','--typeRoots',ROOT/'node_modules/@types',HERE/'policy.ts',HERE/'fixture.ts'],'types',75)
        verify();receipt.update(status='passed',source_unchanged=True)
    except BaseException as e:receipt.update(status='failed',error=type(e).__name__+': '+str(e))
    finally:
        receipt['no_child_running']=all(c.get('cleanup_complete') is True for c in receipt['commands']);receipt['within_budget']=time.monotonic()-START<=180
        if not receipt['no_child_running'] or not receipt['within_budget']:receipt['status']='failed'
        runner.save();print(json.dumps({'status':receipt['status'],'wall_s_post_receipt_lower_bound':time.monotonic()-START,'no_child_running':receipt['no_child_running'],'final_exit_tail':'unmeasured'}))
    return 0 if receipt['status']=='passed' and time.monotonic()-START<=180 else 1
if __name__=='__main__':raise SystemExit(main())
