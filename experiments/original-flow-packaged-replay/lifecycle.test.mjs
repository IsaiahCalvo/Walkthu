// SPDX-License-Identifier: MIT
import test from'node:test';import assert from'node:assert/strict';import{execFileSync}from'node:child_process';import path from'node:path';import{fileURLToPath}from'node:url';
const here=path.dirname(fileURLToPath(import.meta.url)),python='/workspace/scratch/rgbd-odometry-venv/bin/python';
test('fresh subreaper cleans owned detached TERM-ignoring descendant after leader exit',()=>{const code=`import ctypes,importlib.util,pathlib,subprocess,sys,os,time
spec=importlib.util.spec_from_file_location('stage',pathlib.Path(sys.argv[1])/'stage.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
assert ctypes.CDLL(None).prctl(36,1,0,0,0)==0
p=subprocess.Popen([sys.executable,'-c',"import os,signal,time; pid=os.fork(); signal.signal(signal.SIGTERM,signal.SIG_IGN); os._exit(0) if pid else None; time.sleep(30)"],start_new_session=True)
p.wait(timeout=2)
r=m.cleanup(p)
assert r=={'remaining_owned':[],'group_absent':True},r
print('owned-cleanup-pass')
`;assert.equal(execFileSync(python,['-B','-c',code,here],{timeout:10000,encoding:'utf8'}).trim(),'owned-cleanup-pass');});
test('actual producer sampler matches native integer centre-floor on authored uint16 coordinate ramp',()=>{const code=`import importlib.util,pathlib,sys,numpy as np
p=pathlib.Path(sys.argv[1])/'producer.py';s=importlib.util.spec_from_file_location('sampler',p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
a=(np.arange(512*512,dtype=np.uint32)%65536).astype(np.uint16).reshape(512,512);v=m.transform(a)
assert v.shape==(240,240) and v.dtype==np.uint8
for y,x in [(0,0),(13,237),(239,239),(120,120)]:
 iy=((2*y+1)*512)//480;ix=((2*x+1)*512)//480
 assert int(v[y,x])==int(a[iy,ix])//256
try:m.transform(a[:511]);raise AssertionError('invalid source shape accepted')
except ValueError:pass
print('native-sampler-pass')
`;assert.equal(execFileSync(python,['-B','-c',code,here],{timeout:10000,encoding:'utf8',env:{...process.env,OPENBLAS_NUM_THREADS:'1',OMP_NUM_THREADS:'1'}}).trim(),'native-sampler-pass');});
