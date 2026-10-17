#!/usr/bin/env python3
"""Reconstruct canonical full metadata from the original Git-pinned plan and exact JSON edits."""
import argparse,copy,hashlib,json,pathlib

def canonical(value):return (json.dumps(value,indent=2,sort_keys=True)+'\n').encode()
def reconstruct(base_bytes,delta):
 if hashlib.sha256(base_bytes).hexdigest()!=delta['base_plan_sha256']:raise RuntimeError('base-plan-sha256')
 value=json.loads(base_bytes)
 for item in delta['operations']:
  keys=item['path'];parent=value
  if not keys:raise RuntimeError('root-replacement-prohibited')
  for key in keys[:-1]:parent=parent[key]
  key=keys[-1];op=item['op']
  if op=='add':
   if key in parent:raise RuntimeError('add-already-present')
   parent[key]=copy.deepcopy(item['value'])
  elif op in ['replace','remove']:
   if key not in parent or parent[key]!=item['old']:raise RuntimeError('old-value-mismatch')
   if op=='remove':del parent[key]
   else:parent[key]=copy.deepcopy(item['value'])
  else:raise RuntimeError('unknown-edit')
 data=canonical(value)
 if hashlib.sha256(data).hexdigest()!=delta['new_plan_sha256']:raise RuntimeError('reconstructed-plan-sha256')
 return data

def main():
 a=argparse.ArgumentParser();a.add_argument('--base',required=True);a.add_argument('--delta',required=True);a.add_argument('--expected-delta-sha256',required=True);a.add_argument('--plan',required=True);args=a.parse_args()
 delta_bytes=pathlib.Path(args.delta).read_bytes()
 if hashlib.sha256(delta_bytes).hexdigest()!=args.expected_delta_sha256:raise RuntimeError('delta-sha256')
 data=reconstruct(pathlib.Path(args.base).read_bytes(),json.loads(delta_bytes));actual=pathlib.Path(args.plan).read_bytes()
 if actual!=data:raise RuntimeError('external-plan-not-exact-reconstruction')
 print(json.dumps({'status':'passed','canonical_plan_sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data),'execution_scope':'metadata reconstruction only; no JS/native/data evaluation'}),flush=True)
if __name__=='__main__':main()
