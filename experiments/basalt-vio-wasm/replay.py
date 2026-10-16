"""Original MIT five fixed authored cases. Only aggregates leave external workspace; no truth input."""
import argparse,copy,hashlib,json,math,shutil,time
from pathlib import Path
from prepare import HERE,sha
from build import run
FIELDS=['target_ns','consumed_imu_ns','capture_id','source_clock','clock_epoch','frame_epoch','frame','units',
 'sensor_to_host_mapping','native_build','physical_up_qualification','support_count','persistent_ids',
 'source_valid','support_lost','synthetic_support_eligible','native_qualified_position','finite','revision']

def rows(path):
 if path.stat().st_size>16*1024*1024:raise ValueError('row-file-size-cap')
 return [json.loads(line) for line in path.read_text().splitlines() if line.strip()]

def position_difference(a,b):return math.sqrt(sum((x-y)**2 for x,y in zip(a,b)))
def quaternion_difference(a,b):return min(max(abs(x-y) for x,y in zip(a,b)),max(abs(x+y) for x,y in zip(a,b)))
def rotation_difference(a,b):
 na=math.sqrt(sum(x*x for x in a));nb=math.sqrt(sum(x*x for x in b))
 if not na or not nb:return math.inf
 dot=min(1.,max(0.,abs(sum(x*y for x,y in zip(a,b))/(na*nb))))
 return math.degrees(2*math.acos(dot))

def compare(reference,candidate,prefix=False):
 violations=0;positions=[];position_components=[];rotations=[];components=[]
 if len(reference)!=len(candidate):violations+=1
 for left,right in zip(reference,candidate):
  violations+=sum(left.get(name)!=right.get(name) for name in FIELDS)
  if right.get('sensor_to_host_mapping') is not None or right.get('native_qualified_position') is not False:violations+=1
  emission=right.get('emission_steady_ns');receipt=right.get('receipt_steady_ns')
  if type(emission) is not int or type(receipt) is not int or emission<0 or receipt<emission:violations+=1
  for name in ['target_ns','consumed_imu_ns']:
   if type(right.get(name)) is not int or not 0<=right[name]<=2**63-1:violations+=1
  valid=lambda value,n:isinstance(value,list) and len(value)==n and all(type(x) in [int,float] and math.isfinite(x) for x in value)
  if left.get('finite') and right.get('finite'):
   if not all(valid(row.get('position'),3) and valid(row.get('quaternion_wxyz'),4) for row in [left,right]):violations+=1;continue
   p=position_difference(left['position'],right['position']);q=quaternion_difference(left['quaternion_wxyz'],right['quaternion_wxyz'])
   positions.append(p);position_components.append(max(abs(x-y) for x,y in zip(left['position'],right['position'])));components.append(q);rotations.append(rotation_difference(left['quaternion_wxyz'],right['quaternion_wxyz']))
 pmax=max(positions,default=None);pcmax=max(position_components,default=None);rmax=max(rotations,default=None);qmax=max(components,default=None)
 numeric=bool(positions) and (pcmax<=1e-10 and qmax<=1e-10 if prefix else pmax<=1e-3 and rmax<=.01)
 return {'reference_states':len(reference),'candidate_states':len(candidate),'contract_or_category_violations':violations,
  'numeric_pairs':len(positions),'max_position_component_difference_authored_m':pcmax,'max_translation_difference_authored_m':pmax,'max_rotation_difference_degrees':rmax,
  'max_sign_invariant_quaternion_component_difference':qmax,'prefix_control':prefix,'passed':violations==0 and numeric}

def coverage(expected,candidate):
 targets=[row.get('target_ns') for row in candidate]
 mismatch=sum(left!=right for left,right in zip(expected,targets))
 missing=max(0,len(expected)-len(targets));extra=max(0,len(targets)-len(expected))
 duplicates=len(targets)-len(set(targets))
 return {'expected_output_queries':len(expected),'emitted_output_queries':len(targets),'missing_output_queries':missing,
  'extra_output_queries':extra,'duplicate_output_targets':duplicates,'source_target_mismatches':mismatch,
  'passed':not(missing or extra or duplicates or mismatch)}

def controls(stereo):
 metadata=stereo[0];events=stereo[1:];targets=[row['t_ns'] for row in events if row['type']=='camera']
 if len(targets)!=121:raise ValueError('fixed-camera-count')
 target=targets[60];lookahead=next(row['t_ns'] for row in events if row['type']=='imu' and row['t_ns']>target)
 prefix=[metadata,*[row for row in events if row['t_ns']<=lookahead]]
 future=copy.deepcopy(stereo);camera=0
 for row in future[1:]:
  if row['type']=='camera':
   camera+=1
   if camera>61:row['observations']=[[] for _ in row['observations']]
  elif row['t_ns']>lookahead:row['accel'][0]+=.25
 if [row for row in prefix]!=[row for row in future if 't_ns' not in row or row['t_ns']<=lookahead]:raise ValueError('mutated-causal-prefix')
 return prefix,future,{'prefix_queries':61,'consumed_boundary_ns_exact':str(lookahead),
  'target_to_lookahead_ms':(lookahead-target)/1e6,'future_camera_observations':'removed-after-query-61','future_imu_accel_x_added':.25}

def pending_execution(path):
 prior=json.loads(path.read_text()) if path.exists() else None
 history=[*prior.get('previous_runs',[]),{key:value for key,value in prior.items() if key!='previous_runs'}] if prior else []
 path.write_text(json.dumps({'phase':'pending-preflight','passed':False,'cases':{},'previous_runs':history},indent=2)+'\n')
 return history

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--cache',required=True);parser.add_argument('--external',required=True);parser.add_argument('--stage2',action='store_true');args=parser.parse_args()
 cache=Path(args.cache).resolve();root=Path(args.external).resolve()
 execution=root/('execution-stage2.json' if args.stage2 else 'execution.json');case_root=root/('cases-stage2' if args.stage2 else 'cases')
 previous_runs=pending_execution(execution)
 build=json.loads((root/('build-stage2.json' if args.stage2 else 'build.json')).read_text())
 if args.stage2 and build['stage_protocol_sha256']!=sha(HERE/'protocol-stage2.md'):raise ValueError('stage2 protocol changed')
 if not build['completed_estimator']:raise ValueError('actual full estimator build has not completed')
 if any(sha(HERE/name)!=build['source_freeze'][name] for name in ['runtime.cjs','exception-imports.txt']):raise ValueError('compiled host/import contract changed')
 if build['protocol_sha256']!=sha(HERE/'protocol.md') or build['module']['sha256']!=sha(root/'basalt-vio.wasm'):raise ValueError('build/protocol hash mismatch')
 calibration=cache/'source/data/tumvi_512_ds_calib.json';config=cache/'source/data/tumvi_512_config.json'
 if sha(calibration)!='6286c43a43b2cce8f4c3974765106a8da13c357b888d4a5c44f085616e96a04c' or sha(config)!='3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d':raise ValueError('fixed calibration/config changed')
 native_manifest=json.loads((HERE.parent/'basalt-runtime/authored/results/replay.json').read_text())
 for mode in ['stereo','mono','empty']:
  for suffix,key in [('events','input_sha256'),('output','output_sha256')]:
   if sha(cache/'authored-data'/(mode+'-'+suffix+'.jsonl'))!=native_manifest['cases'][mode][key]:raise ValueError('pinned authored '+suffix+' changed: '+mode)
 inputs={mode:rows(cache/'authored-data'/(mode+'-events.jsonl')) for mode in ['stereo','mono','empty']}
 prefix,future,definition=controls(inputs['stereo']);inputs['stereo-prefix']=prefix;inputs['stereo-future']=future
 staged={};total=0
 for name,data in inputs.items():
  directory=case_root/name;directory.mkdir(parents=True,exist_ok=True)
  event=directory/'events.jsonl'
  if name in ['stereo','mono','empty']:
   shutil.copyfile(cache/'authored-data'/(name+'-events.jsonl'),event)
  else:
   original_lines=[line for line in (cache/'authored-data/stereo-events.jsonl').read_text().splitlines(keepends=True) if line.strip()]
   if name=='stereo-prefix':event.write_text(''.join(original_lines[:len(data)]))
   else:event.write_text(''.join(line if before==after else json.dumps(after,separators=(',',':'))+'\n' for line,before,after in zip(original_lines,inputs['stereo'],data)))
  shutil.copyfile(calibration,directory/'calibration.json');shutil.copyfile(config,directory/'config.json')
  total+=sum(path.stat().st_size for path in directory.iterdir() if path.is_file())
  staged[name]={'directory':directory,'input_sha256':sha(event),'input_bytes':event.stat().st_size,
   'camera_queries':sum(row.get('type')=='camera' for row in data),'imu_events':sum(row.get('type')=='imu' for row in data)}
 if total>32*1024*1024:raise ValueError('selected-input-cap')
 freeze={str(path.relative_to(HERE)):sha(path) for path in sorted(HERE.rglob('*')) if path.is_file() and 'results' not in path.parts and '__pycache__' not in path.parts}
 out={'scope':'authored exact-clock full-estimator WASM/native parity and prefix controls only','protocol_sha256':sha(HERE/'protocol.md'),
  'previous_runs':previous_runs,'source_freeze':freeze,'module_sha256':sha(root/'basalt-vio.wasm'),'ground_truth_read':False,'native_qualified_positions':0,
  'build_stage':2 if args.stage2 else 1,'runtime_budget_s':120,'prefix_definition':definition,'cases':{},'passed':False}
 start=time.monotonic();outputs={}
 try:
  for name,info in staged.items():
   remaining=120-(time.monotonic()-start)
   if remaining<=0:out['failure']='runtime-budget';break
   directory=info['directory'];(directory/'output.jsonl').unlink(missing_ok=True)
   result=run(['node',str(HERE/'runtime.cjs'),str(root/'basalt-vio.wasm'),str(directory),'/run/events.jsonl','/run/calibration.json','/run/config.json','/run/output.jsonl'],root/(('stage2-' if args.stage2 else '')+name+'-runtime.log'),min(30,remaining))
   entry={key:value for key,value in info.items() if key!='directory'};entry['runtime']=result;out['cases'][name]=entry
   expected=[row['t_ns'] for row in inputs[name] if row.get('type')=='camera'];entry['coverage']=coverage(expected,[])
   path=directory/'output.jsonl'
   if path.exists():entry['output_sha256']=sha(path);entry['output_bytes']=path.stat().st_size
   if path.exists():entry['coverage']=coverage(expected,rows(path))
   if result['exit_code']==0 and path.exists():
    outputs[name]=rows(path);entry['emitted_states']=len(outputs[name]);entry['finite_states']=sum(row.get('finite') is True for row in outputs[name]);entry['eligible_states']=sum(row.get('synthetic_support_eligible') is True for row in outputs[name])
    if name in ['stereo','mono','empty']:
     reference=cache/'authored-data'/(name+'-output.jsonl');entry['native_reference_sha256']=sha(reference);entry['parity']=compare(rows(reference),outputs[name])
     if name=='empty' and entry['eligible_states']!=0:entry['parity']['passed']=False
    elif 'stereo' in outputs:entry['prefix_comparison']=compare(outputs['stereo'][:61],outputs[name][:61],True)
   execution.write_text(json.dumps(out,indent=2)+'\n')
  out['passed']=len(out['cases'])==5 and all(entry['runtime']['exit_code']==0 and entry['coverage']['passed'] and entry.get('parity',entry.get('prefix_comparison',{})).get('passed',False) for entry in out['cases'].values())
 finally:
  out['wall_s']=time.monotonic()-start;out['source_unchanged']=all(sha(HERE/name)==digest for name,digest in freeze.items())
  if not out['source_unchanged']:out['passed']=False
  execution.write_text(json.dumps(out,indent=2)+'\n');print(json.dumps(out))
 return 0 if out['passed'] else 2
if __name__=='__main__':
 try:raise SystemExit(main())
 except Exception as error:
  import sys
  if '--external' in sys.argv:
   root=Path(sys.argv[sys.argv.index('--external')+1]);root.mkdir(parents=True,exist_ok=True)
   (root/('execution-stage2-preflight-failure.json' if '--stage2' in sys.argv else 'execution-preflight-failure.json')).write_text(json.dumps({'stage':'execution-preflight-or-unexpected-exception','error':str(error),'qualification':False},indent=2)+'\n')
  raise
