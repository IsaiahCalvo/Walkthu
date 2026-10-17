# SPDX-License-Identifier: MIT
"""One exact authored scene, no relaxed gate. Source mirror is byte-reversible."""
import hashlib,json,os,shutil,subprocess,time
from pathlib import Path
from run import verify
H=Path(__file__).resolve().parent
M=1024**2
ANCHOR="if (Math.abs(q - (i === j ? 1 : 0)) > 1e-4) throw Error('svd-nonorthogonal');"
OBSERVER=r'''if (Math.abs(q - (i === j ? 1 : 0)) > 1e-4) {
        let maximum=0,at=[0,0];
        for(let a=0;a<n;a++) for(let b=0;b<n;b++) {
          let d=0;for(let k=0;k<n;k++) d+=m[k*n+a]*m[k*n+b];
          d=Math.abs(d-(a===b?1:0));if(d>maximum){maximum=d;at=[a,b];}
        }
        const active=Math.min(rows,cols),factor=m===u?'U':'V';
        const body=JSON.stringify({rows,cols,values});
        if(body.length>1048576) throw Error('bounded-authored-matrix');
        diagnosticWrite(new URL('../failed-authored-matrix.json',import.meta.url),body+'\n',{flag:'wx'});
        const digest=diagnosticHash('sha256').update(body+'\n').digest('hex');
        diagnosticWrite(new URL('../diagnostic.json',import.meta.url),JSON.stringify({
          schema:'walkthu-original-SVD-failed-factor/v1',originalThrowUnchanged:true,factor,rows,cols,
          firstFailingPair:[i,j],firstResidual:Math.abs(q-(i===j?1:0)),maxResidual:maximum,maxResidualPair:at,
          firstPairParticipates:factor==='V'||i<active&&j<active,
          maxPairParticipates:factor==='V'||at[0]<active&&at[1]<active,
          participatingSingularValueIndices:Array.from({length:active},(_,k)=>k),
          actualAuthoredMatrixSha256:digest,actualAuthoredMatrixBytes:body.length+1})+'\n',{flag:'wx'});
        throw Error('svd-nonorthogonal');
      }'''
PREFIX="import {writeFileSync as diagnosticWrite} from 'node:fs';\nimport {createHash as diagnosticHash} from 'node:crypto';\n"

def execute(p):
    start=time.monotonic();out=Path(p['output']);child=None
    r={'schema':'walkthu-SVD-diagnostic-worker/v1','status':'pending','child_exit':1,'source_unchanged':False,
       'actualSceneExecutions':0,'original37Rerun':False,'numericalGateLoosened':False,'source_pre_held':False,'source_post_held':False}
    def save():(out/'worker.json').write_text(json.dumps(r,sort_keys=True,indent=2)+'\n')
    def pin(path):
        b=path.read_bytes();return {'path':str(path),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
    save()
    try:
        verify(p);r['source_pre_held']=True;save()
        mirror=out/'mirror';mirror.mkdir()
        original=Path(p['algorithm'])
        for name in ['contract.mjs','initializer.mjs','fixtures.mjs','vendor/jsfeat-linalg.cjs']:
            dst=mirror/name;dst.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(original/name,dst)
            if dst.read_bytes()!=(original/name).read_bytes():raise ValueError('mirror-byte-copy')
        source=(original/'linalg.mjs').read_text()
        if source.count(ANCHOR)!=1:raise ValueError('one-exact-original-throw-anchor')
        instrumented=PREFIX+source.replace(ANCHOR,OBSERVER)
        (mirror/'linalg.mjs').write_text(instrumented)
        if instrumented.removeprefix(PREFIX).replace(OBSERVER,ANCHOR)!=source:raise ValueError('exact-instrument-removal')
        shutil.copyfile(H/'entry.mjs',out/'entry.mjs')
        tmp=out/'tmp';cache=out/'cache';tmp.mkdir();cache.mkdir()
        env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','TZ':'UTC','TMPDIR':str(tmp),'NODE_COMPILE_CACHE':str(cache)}
        with(out/'diagnostic.log').open('xb')as log:
            child=subprocess.Popen([p['node'],'--max-old-space-size=128','--max-semi-space-size=16',str(out/'entry.mjs')],env=env,cwd=out,stdout=log,stderr=subprocess.STDOUT)
            b=Path(f'/proc/{child.pid}/stat').read_text();f=b[b.rfind(')')+2:].split();r['child_identity']={'pid':child.pid,'start':f[19],'group':int(f[2])};save()
            code=child.wait(timeout=max(.001,10-(time.monotonic()-start)))
        r['actual_node_exit']=code
        if code!=0:raise ValueError('single-authored-diagnostic-failed')
        d=json.loads((out/'diagnostic.json').read_bytes());result=json.loads((out/'diagnostic-result.json').read_bytes())
        if result['actualSceneExecutions']!=1 or result['original37Rerun']is not False or result['numericalGateLoosened']is not False:raise ValueError('single-exact-original-scene-required')
        matrix=pin(out/'failed-authored-matrix.json')
        if matrix['sha256']!=d['actualAuthoredMatrixSha256']or matrix['bytes']!=d['actualAuthoredMatrixBytes']:raise ValueError('saved-same-authored-matrix')
        r.update(actualSceneExecutions=1,diagnostic=d,diagnostic_pin=pin(out/'diagnostic.json'),authored_matrix_pin=matrix,
                 diagnosis_is_not_algorithm_pass=True,mirror_removal_byte_exact=True)
        verify(p);r.update(status='passed',child_exit=0,source_unchanged=True)
    except BaseException as e:r.update(status='failed',child_exit=1,error_type=type(e).__name__,error=str(e)[:512])
    finally:
        if child is not None and child.poll()is None:
            try:child.kill();child.wait(timeout=.5)
            except BaseException:r.update(status='failed',child_exit=1,cleanup_unknown=True)
        if child is not None and Path(f'/proc/{child.pid}').exists():r.update(status='failed',child_exit=1,remaining_child_unknown=True)
        try:verify(p);r['source_post_held']=True
        except BaseException:r.update(status='failed',child_exit=1,source_unchanged=False)
        r['worker_wall_s']=time.monotonic()-start
        if r['worker_wall_s']>=12:r.update(status='failed',child_exit=1)
        save()
    b=(out/'worker.json').read_bytes();print(json.dumps({'receipt':str(out/'worker.json'),'sha256':hashlib.sha256(b).hexdigest()}),flush=True)
    return r['child_exit']if time.monotonic()-start<12 else 1
