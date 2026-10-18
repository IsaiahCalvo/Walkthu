"""One bounded source/tool freeze only; no tests, data, builds or main mutations."""
import hashlib
import json
import os
from pathlib import Path
import resource
import signal
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[8]
HERE = Path(__file__).resolve().parent
NODE = Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
TSC = Path('/workspace/scratch/indoor-runtime/node_modules/typescript/lib/tsc.js')
OUT = Path(os.environ['BROWSER_GAUGE_FREEZE_EVIDENCE_DIR'])
MAX_RSS = 128 * 1024**2

def sha(path):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(65536), b''):
            h.update(chunk)
    return h.hexdigest()

def epoch(pid):
    try:
        return int(Path(f'/proc/{pid}/stat').read_text().rsplit(')',1)[1].split()[19])
    except (FileNotFoundError, ProcessLookupError):
        return None

def members(pgid):
    found = []
    for p in Path('/proc').iterdir():
        if not p.name.isdigit(): continue
        try:
            fields = (p/'stat').read_text().rsplit(')',1)[1].split()
            if int(fields[2]) == pgid:
                found.append((int(p.name), int(fields[19]), int(fields[21])*os.sysconf('SC_PAGE_SIZE')))
        except (FileNotFoundError, ProcessLookupError): pass
    return found

def pin(path):
    path = Path(path)
    return {'path':str(path),'absolute':True,'sha256':sha(path),'bytes':path.stat().st_size}

def freeze():
    os.sched_setaffinity(0,{1})
    node_version = subprocess.check_output([str(NODE),'--version'],text=True,timeout=3).strip()
    assert node_version == 'v22.23.3'
    ts_version = subprocess.check_output([str(NODE),str(TSC),'--version'],text=True,timeout=3).strip()
    identity = {'node':{**pin(NODE.resolve()),'selectedPath':str(NODE),'actualVersion':node_version},
                'typescript':{**pin(TSC.resolve()),'selectedPath':str(TSC),'actualVersion':ts_version,
                    'package':pin(TSC.parent.parent/'package.json')},
                'python':{**pin(Path(sys.executable).resolve()),'actualVersion':sys.version}}
    (OUT/'tool-identities.json').write_text(json.dumps(identity,indent=2)+'\n')
    extra = {p for p in HERE.parent.rglob('*') if p.is_file() and p.suffix in ('.py','.mjs','.ts','.tsx','.cjs') and '/results/' not in str(p)}
    extra.update({ROOT/'apps/web/src/components/viewer/indoor-tracking/camera-observations.ts',
        ROOT/'apps/web/src/components/viewer/indoor-tracking/browser-camera-frames.ts',
        ROOT/'apps/web/src/components/viewer/indoor-tracking/indoor-tracking-panel.tsx',
        ROOT/'apps/web/tsconfig.json',ROOT/'apps/web/package.json',ROOT/'package.json',ROOT/'package-lock.json',
        NODE.resolve(),TSC.resolve(),TSC.parent.parent/'package.json',Path(sys.executable).resolve()})
    produced = []
    for old,new in [('runtime-plan.json','boundary-runtime-plan.json'),('availability-focused-plan.json','boundary-focused-plan.json'),('availability-lint-plan.json','boundary-lint-plan.json'),('availability-focused-plan.json','boundary-web-types-plan.json')]:
        plan = json.loads((HERE/old).read_text())
        paths = {Path(p['path']) if p['absolute'] else ROOT/p['path'] for p in plan['pins'] if p['path'] != '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node'}
        paths.update(extra)
        plan['pins'] = [pin(p) for p in sorted(paths)]
        plan['applicationSourceCommit'] = 'ce123d66 (product code); fresh check sources recorded individually in pins'
        plan['status'] = 'FROZEN-UNRUN-requires-root-runtime-admission'
        plan['memoryAccounting'] = 'anon+shmem+kernel+file_dirty+file_writeback+unevictable/v1'
        plan['toolIdentities'] = identity
        plan['installedDependencyScope'] = 'existing source/import closures, exact package lock and tool entries; full installed transitive bodies not independently attested'
        if new=='boundary-runtime-plan.json':
            plan['expectedTests']=16
            plan['controlCount']=16
        if new=='boundary-lint-plan.json':
            plan['lintFiles'].append(str(HERE.parent/'types.ts'))
        if new=='boundary-web-types-plan.json':
            for key in ('expectedTestFiles','expectedTests','command','cachePerFileBytes','totalCacheBytes','sourceControlScope'):
                plan.pop(key,None)
            plan.update(schema='browser-gauge-full-isolated-web-types-v1',ownRssBytes=3*1024**3,
                wholeSeconds=120,workSeconds=100,
                command='Node22 --max-old-space-size=2048 tsc --noEmit --incremental false --project apps/web/tsconfig.json',
                sourceControlScope='Full isolated checkout web compiler graph, not a claim about later integrated main')
        target = HERE/new
        assert not target.exists(), 'preserve-any-prior-fresh-manifest'
        target.write_text(json.dumps(plan,indent=2)+'\n')
        produced.append({'path':str(target),'sha256':sha(target),'pins':len(plan['pins'])})
    helper = {'status':'FROZEN-UNRUN','expectedTests':7,'pins':[pin(HERE/'memory_accounting.py'),pin(HERE/'memory_accounting.test.py'),pin(Path(sys.executable).resolve())],
              'command':['/usr/bin/python3','-S',str(HERE/'memory_accounting.test.py')],
              'ownRssBytes':32*1024**2,'wholeSeconds':10,'cpu':[1],'realDataRead':False}
    target=HERE/'boundary-memory-controls-plan.json'
    assert not target.exists()
    target.write_text(json.dumps(helper,indent=2)+'\n')
    produced.append({'path':str(target),'sha256':sha(target),'pins':len(helper['pins'])})
    (OUT/'frozen-plans.json').write_text(json.dumps(produced,indent=2)+'\n')
    print(json.dumps({'plans':produced,'tools':identity},sort_keys=True))

if __name__=='__main__' and '--child' in sys.argv:
    freeze()
elif __name__=='__main__':
    started=time.monotonic()
    os.sched_setaffinity(0,{1})
    OUT.mkdir(exist_ok=False)
    pre=dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
    result={'sourceOnly':True,'testsRun':False,'outerPid':os.getpid(),'outerStartTicks':epoch(os.getpid()),'peakCombinedRssBytes':0,'knownEpochs':[],'reason':None}
    seen=set()
    with (OUT/'freeze.log').open('wb') as log:
        proc=subprocess.Popen([sys.executable,'-S',__file__,'--child'],cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
        try:
            while proc.poll() is None:
                group=members(proc.pid)
                seen.update((pid,ticks) for pid,ticks,_ in group)
                rss=sum(rss for _,_,rss in group)+int(Path('/proc/self/statm').read_text().split()[1])*os.sysconf('SC_PAGE_SIZE')
                result['peakCombinedRssBytes']=max(result['peakCombinedRssBytes'],rss)
                if rss>MAX_RSS or time.monotonic()-started>27 or (OUT/'freeze.log').stat().st_size>128*1024:
                    result['reason']='rss-time-or-output-bound'; break
                time.sleep(.02)
        finally:
            if members(proc.pid):
                os.killpg(proc.pid,signal.SIGTERM)
                deadline=time.monotonic()+1
                while members(proc.pid) and time.monotonic()<deadline: time.sleep(.02)
                if members(proc.pid): os.killpg(proc.pid,signal.SIGKILL)
            proc.wait(timeout=1)
    result.update(exitCode=proc.returncode,elapsedSeconds=time.monotonic()-started,
        knownEpochs=[{'pid':pid,'startTicks':ticks} for pid,ticks in sorted(seen)],
        knownEpochsRemaining=[{'pid':pid,'startTicks':ticks} for pid,ticks in sorted(seen) if epoch(pid)==ticks],
        remainingGroup=members(proc.pid),oomBefore=pre,
        oomAfter=dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines()))
    result['success']=result['exitCode']==0 and result['reason'] is None and not result['knownEpochsRemaining'] and not result['remainingGroup'] and result['elapsedSeconds']<=30 and all(result['oomBefore'][key]==result['oomAfter'][key] for key in ('oom','oom_kill','oom_group_kill'))
    (OUT/'receipt.json').write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps(result,sort_keys=True))
    raise SystemExit(0 if result['success'] else 1)
