#!/usr/bin/env python3
"""Mocks publication delays/resources through the actual production finalizer only."""
import importlib.util,pathlib,sys
sys.dont_write_bytecode=True
path=pathlib.Path(__file__).resolve().parents[1]/'api-check/run.py'
spec=importlib.util.spec_from_file_location('native_host_api_runner',path);module=importlib.util.module_from_spec(spec)
# Match the production script's local import context without replacing its helper.
sys.path.insert(0,str(path.parent))
try:spec.loader.exec_module(module)
finally:sys.path.pop(0)
assert pathlib.Path(module.verify_inputs.__code__.co_filename).resolve()==path.with_name('verification.py').resolve()

def case(failure):
 events=[];saved={};emitted=[];calls=0
 def observe():
  nonlocal calls
  calls+=1;events.append('observe')
  if calls==failure:raise RuntimeError('authored-late-cap-or-resource-change')
  return {'wall_s':float(calls),'remaining_owned':[]}
 def save(path,value):events.append(path.name);saved[path.name]=dict(value)
 def emit(value):events.append('stdout');emitted.append(dict(value))
 receipt={'status':'passed'}
 code=module.publish_checked(pathlib.Path('/authored/no-real-write'),receipt,observe,save,emit)
 return code,calls,events,saved,emitted
code,calls,events,_,_=case(None);assert code==0 and calls==4 and events[-2:]==['stdout','observe']
for failed in [2,3,4]:
 code,_,_,saved,emitted=case(failed)
 assert code==1 and saved['receipt.json']['status']=='failed' and emitted[-1]['status']=='failed'
print('PUBLICATION_CONTROLS 4/4 (after receipt, artifact, stdout; no real files/child/native)')
