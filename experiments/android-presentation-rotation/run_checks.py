"""Ordinary focused actual sampler/consumer checks; CPU0, no camera/backend/Gradle."""
import time
START=time.monotonic()
import hashlib,json,os,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1]
sys.path.insert(0,str(ROOT/'experiments/basalt-geometric-residual-observer/negative-replay'))
from owned_runner import Runner
OUTPUT=Path(sys.argv[1]);NODE=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
JAVA=Path('/usr/lib/jvm/java-21-openjdk-amd64/bin/java')
MODULE=ROOT/'apps/mobile/modules/walkthu-indoor-capture'
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def main():
    os.sched_setaffinity(0,{0});OUTPUT.mkdir(exist_ok=False)
    receipt={'status':'pending','commands':[],'budget_s':300,'cpu_affinity':[0],'shared_host_contention':True,'timing_qualification':False,'camera_backend_Gradle_or_hardware_executed':False}
    runner=Runner(OUTPUT,START,300,receipt);runner.save()
    paths=[MODULE/'android/src/main/java/expo/modules/walkthuindoorcapture/CaptureContracts.kt',MODULE/'android/src/main/java/expo/modules/walkthuindoorcapture/IndoorCaptureView.kt',MODULE/'android/controls/CaptureContractsControls.kt',MODULE/'android/controls/PresentationRotationControls.kt',ROOT/'apps/mobile/src/features/capture/indoor-capture-controller.ts',ROOT/'apps/mobile/src/features/capture/indoor-capture-controller.test.ts',HERE/'profile.test.ts',HERE/'vitest.config.ts',HERE/'run_checks.py']
    source={str(p):sha(p)for p in paths};receipt['source_pins']=source
    def verify():
        for p,d in source.items():
            if sha(p)!=d:raise ValueError('source changed:'+p)
    try:
        acquisition=Path('/workspace/scratch/walkthu-android-kotlin-tools/acquisition/9fc68a6b-6bfd-4f0a-9bae-ccfedb0f5f52/receipt.json')
        if sha(acquisition)!='3cbb85b1136cd87ee160078d508283c09113aca05ffd6ae8bcaff0bcb8058ff3':raise ValueError('cached Kotlin acquisition receipt')
        tools=json.loads(acquisition.read_bytes());jars=[];receipt['tool_pins']={str(JAVA):sha(JAVA),str(NODE):sha(NODE)}
        for artifact in tools['artifacts']:
            p=Path(artifact['path']);digest=sha(p)
            if digest!=artifact['observed_sha256']:raise ValueError('cached Kotlin tool changed')
            jars.append(p);receipt['tool_pins'][str(p)]=digest
        stdlib=next(p for p in jars if p.name=='kotlin-stdlib-2.1.20.jar');classes=OUTPUT/'classes'
        runner.run([JAVA,'-Xmx512m','-cp',os.pathsep.join(map(str,jars)),'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler','-jvm-target','17','-no-stdlib','-no-reflect','-classpath',stdlib,'-d',classes,*[p for p in paths[:4] if p.name!='IndoorCaptureView.kt']],'compile-real-helper-and-controls',100)
        runner.run([JAVA,'-Xmx128m','-cp',os.pathsep.join([str(classes),str(stdlib)]),'expo.modules.walkthuindoorcapture.CaptureContractsControlsKt'],'existing-helper-controls',15)
        existing=json.loads((OUTPUT/'existing-helper-controls.log').read_bytes())
        if existing['checks']!=81 or existing['failed']!=0:raise ValueError('existing81 helper controls required')
        runner.run([JAVA,'-Xmx128m','-cp',os.pathsep.join([str(classes),str(stdlib)]),'expo.modules.walkthuindoorcapture.PresentationRotationControls'],'presentation-sampler-controls',15)
        controls=json.loads((OUTPUT/'presentation-sampler-controls.log').read_bytes())
        if controls['checks']!=27 or controls['failed']!=0:raise ValueError('all27 new sampler assertions required')
        # Set actual isolated root as cwd; no package install/cache changes.
        cwd_exec='import os,sys;os.chdir(sys.argv[1]);os.execv(sys.argv[2],sys.argv[2:])'
        runner.run([sys.executable,'-B','-c',cwd_exec,ROOT,NODE,ROOT/'node_modules/vitest/vitest.mjs','run','--config',HERE/'vitest.config.ts','--maxWorkers=1','--reporter=json','--outputFile='+str(OUTPUT/'vitest.json')],'controller-prior-profile-tests',90)
        tests=json.loads((OUTPUT/'vitest.json').read_bytes());receipt['vitest_counts']={k:tests[k]for k in ('numTotalTests','numPassedTests','numFailedTests')}
        if not tests['success'] or tests['numPassedTests']!=94 or tests['numFailedTests']!=0:raise ValueError('all94 controller/prior/profile cases required')
        runner.run([sys.executable,'-B','-c',cwd_exec,ROOT/'apps/mobile',NODE,ROOT/'node_modules/typescript/bin/tsc','--noEmit'],'mobile-types',60)
        runner.run([sys.executable,'-B','-c',cwd_exec,ROOT,NODE,ROOT/'node_modules/eslint/bin/eslint.js','--config',ROOT/'apps/web/eslint.config.mjs','--no-ignore','--max-warnings=0',*paths[4:6]],'scoped-controller-lint',30)
        verify();receipt.update(status='passed',sources_unchanged=True,existing_helper_checks=81,new_sampler_checks=27)
    except BaseException as error:receipt.update(status='failed',error=type(error).__name__+': '+str(error))
    finally:
        receipt['no_child_running']=all(c.get('cleanup_complete') is True for c in receipt['commands']);receipt['within_budget']=time.monotonic()-START<=300
        if not receipt['no_child_running'] or not receipt['within_budget']:receipt['status']='failed'
        runner.save();print(json.dumps({'status':receipt['status'],'post_receipt_wall_s_lower_bound':time.monotonic()-START,'no_child_running':receipt['no_child_running'],'final_same_process_exit_tail':'unmeasured'}))
    return 0 if receipt['status']=='passed' and time.monotonic()-START<=300 else 1
if __name__=='__main__':raise SystemExit(main())
