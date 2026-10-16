"""MIT. Finite ordinary checks; actual saved-output parity, never estimator replay."""
import time
START=time.monotonic()
import hashlib
import json
import os
from pathlib import Path
import sys
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
sys.path.insert(0,str(HERE.parent.parent/'negative-replay'))
from owned_runner import Runner
OUTPUT=Path('/tmp/walkthu-geometric-quality-typed-portable')
NODE=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
SHARED=ROOT/'packages/shared'

def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()

def main():
    os.sched_setaffinity(0,{1});OUTPUT.mkdir(exist_ok=False)
    result={'status':'pending','commands':[],'budget_s':600,'cpu_affinity':[1],'shared_host_contention':True,
        'new_backend_or_frontend_or_image_or_GT_execution':False,'source_untracked_at_launch':True,'native_qualified_positions':0}
    runner=Runner(OUTPUT,START,600,result);runner.save()
    try:
        source={str(p):sha(p) for p in (SHARED/'src/indoor').glob('basalt-geometric-quality*') if p.is_file()}
        source.update({str(p):sha(p) for p in HERE.glob('*') if p.is_file()})
        result['source_sha256']=source
        if sha(NODE)!='fde6a4bf8d0562f7751d1a2d6cb9b417c4cfe107bbcb0aa3e9a24e125e348f48':raise ValueError('Node22 pin')
        def verify():
            for p,d in source.items():
                if sha(p)!=d:raise ValueError('owned source changed:'+p)
        runner.run([sys.executable,'-B',HERE/'fixtures.py',OUTPUT/'authored.json'],'seal-authored-reference',10)
        # exec (not a shell chain) to retain actual per-command return codes.
        exec_cwd='import os,sys;os.chdir(sys.argv[1]);os.execv(sys.argv[2],sys.argv[2:])'
        runner.run([sys.executable,'-B','-c',exec_cwd,SHARED,NODE,ROOT/'node_modules/vitest/vitest.mjs','run','src/indoor/basalt-geometric-quality.test.ts','--maxWorkers=1'],'focused50',30)
        common=[NODE,ROOT/'node_modules/typescript/bin/tsc','--noEmit','--strict','--skipLibCheck','--module','ESNext','--moduleResolution','Bundler','--target','ES2017','--lib','ES2022,DOM','--types','node']
        # Explicit paths/types make these new leaves usable by the existingES2017 web consumer.
        runner.run([sys.executable,'-B','-c',exec_cwd,ROOT,*common,SHARED/'src/indoor/basalt-geometric-quality.ts',SHARED/'src/indoor/basalt-geometric-quality-packet.ts'],'ES2017-leaf-types',45)
        runner.run([ROOT/'node_modules/.bin/esbuild',SHARED/'src/indoor/basalt-geometric-quality.ts','--bundle','--platform=node','--format=esm','--target=es2017','--outfile='+str(OUTPUT/'quality.mjs')],'ES2017-parity-bundle',10)
        verify()
        runner.run([NODE,HERE/'parity.mjs',OUTPUT/'quality.mjs',OUTPUT/'authored.json',OUTPUT/'parity.json'],'sealed-authored-and-public-parity',300)
        parity=json.loads((OUTPUT/'parity.json').read_bytes())
        if parity['status']!='passed' or parity['counts']['public_queries']!=2404 or parity['counts']['public_policy_steps']!=4808 or parity['counts']['authored_policy_steps']!=88:raise ValueError('full parity required')
        verify();result.update(status='passed',source_unchanged=True,parity=parity)
    except BaseException as error:result.update(status='failed',error=type(error).__name__+': '+str(error))
    finally:
        result['no_child_running']=all(c.get('cleanup_complete') is True for c in result['commands']);result['within_budget']=time.monotonic()-START<=600
        if not result['no_child_running'] or not result['within_budget']:result['status']='failed'
        runner.save();print(json.dumps({'status':result['status'],'post_primary_publication_wall_s_lower_bound':time.monotonic()-START,'budget_s':600,'no_child_running':result['no_child_running'],'final_same_process_tail':'unmeasured'}))
    return 0 if result['status']=='passed' and time.monotonic()-START<=600 else 1

if __name__=='__main__':raise SystemExit(main())
