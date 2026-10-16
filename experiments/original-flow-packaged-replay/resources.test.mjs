// SPDX-License-Identifier: MIT
import test from'node:test';import assert from'node:assert/strict';import{execFileSync}from'node:child_process';import{fileURLToPath}from'node:url';
test('conservative shared memory admission fails closed on short headroom/unknown counters/new OOM',()=>{const code=`import importlib.util,pathlib,sys,copy
s=importlib.util.spec_from_file_location('r',pathlib.Path(sys.argv[1])/'resources.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
b={'memory.max':str(16*1024**3),'memory.current':str(15*1024**3),'memory.events':{'oom':0,'oom_kill':0,'oom_group_kill':0},'memory.stat':{'anon':m.ANON_LIMIT-m.PROJECTED_RUNTIME_BYTES,'shmem':0,'kernel':0}}
assert m.admit(b)['projectedRuntimeBytes']==m.PROJECTED_RUNTIME_BYTES
for change in [lambda v:v['memory.stat'].update({'anon':v['memory.stat']['anon']+1}),lambda v:v.update({'memory.max':'max'}),lambda v:v['memory.events'].pop('oom')]:
 v=copy.deepcopy(b);change(v)
 try:m.admit(v);raise AssertionError('missing resource rejected')
 except ValueError:pass
assert m.no_new_oom(b,copy.deepcopy(b))
assert m.watch_guard(b,b)
v=copy.deepcopy(b);v['memory.stat']['anon']=m.ANON_LIMIT+1
try:m.watch_guard(b,v);raise AssertionError('runtime memory admitted')
except ValueError:pass
v=copy.deepcopy(b);v['memory.events']['oom_kill']=1
try:m.no_new_oom(b,v);raise AssertionError('new OOM admitted')
except ValueError:pass
print('resource-controls-pass')
`;assert.equal(execFileSync('/workspace/scratch/rgbd-odometry-venv/bin/python',['-B','-c',code,fileURLToPath(new URL('.',import.meta.url))],{encoding:'utf8',timeout:10000}).trim(),'resource-controls-pass');});
