"""Original MIT actual incremental native/WASM controls and fixed replay, no truth."""
import argparse,hashlib,importlib.util,json,shutil,time,uuid
from pathlib import Path
from prepare import HERE,BASE,sha
from build import run,reuse_snapshot,matching
spec=importlib.util.spec_from_file_location('batch_replay',BASE/'replay.py');base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base)

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--cache',required=True);parser.add_argument('--external',required=True);parser.add_argument('--batch-external',required=True);parser.add_argument('--only',choices=['native','wasm']);parser.add_argument('--stage2',action='store_true');args=parser.parse_args();only=args.only;stage2=args.stage2
 cache=Path(args.cache).resolve();root=Path(args.external).resolve();previous=Path(args.batch_external).resolve()
 result=root/('execution-'+only+'.json' if only else 'execution.json');prior=json.loads(result.read_text()) if result.exists() else None
 history=[*prior.get('previous_runs',[]),{k:v for k,v in prior.items() if k!='previous_runs'}] if prior else []
 targets=[only] if only else ['native','wasm']
 case_names=[target+'-'+name for target in ['native','wasm'] for name in ['stereo','mono','empty','stereo-prefix','stereo-future']]
 control_names=[target+'-'+name for target in ['native','wasm'] for name in ['normal','bad-bias','bad-seed']]+['wasm-throw']+[target+'-parser-'+name for target in ['native','wasm'] for name in ['positive-integers','fractional-clock','integral-float-clock','fractional-id']]
 out={'run_id':str(uuid.uuid4()),'passed':False,'previous_runs':history,'phase':'pending-preflight','selected_targets':targets,'controls':{name:{'phase':'not-executed','passed':False} for name in control_names},'cases':{name:{'phase':'not-executed','passed':False,'expected_queries':61 if name.endswith('stereo-prefix') else 121} for name in case_names},'native_qualified_positions':0,'ground_truth_read':False,'protocol_sha256':sha(HERE/'protocol.md')}
 result.write_text(json.dumps(out,indent=2)+'\n')
 build_path=root/('build-stage2.json' if stage2 else 'build.json');build=json.loads(build_path.read_text())
 if stage2 and (only!='wasm' or build.get('stage')!='separate-stage2'):raise ValueError('stage2 requires explicit WASM-only completion')
 if stage2 and build.get('stage2_protocol_sha256')!=sha(HERE/'protocol-stage2.md'):raise ValueError('stage2 protocol changed')
 if stage2 and not matching(build.get('external_input_freeze',{})):raise ValueError('stage2 external input provenance changed')
 if reuse_snapshot(previous)!=build.get('reused_source_freeze'):raise ValueError('reused helper/header provenance changed')
 if not build['source_unchanged'] or (not build['completed'] and only!='native'):raise ValueError('complete unchanged selected-target build required')
 if only=='native' and not all('native-'+name in build.get('binaries',{}) for name in ['driver','controls']):raise ValueError('native binaries incomplete')
 if build['protocol_sha256']!=out['protocol_sha256']:raise ValueError('protocol changed')
 tooling_only=set() if stage2 else {'build.py','replay.py','test_lifecycle.py'}
 out['post_compile_tooling_amendments']={name:{'compiled_receipt_sha256':digest,'runtime_sha256':sha(HERE/name)} for name,digest in build['source_freeze'].items() if name in tooling_only and sha(HERE/name)!=digest}
 if any(sha(HERE/name)!=digest for name,digest in build['source_freeze'].items() if name not in tooling_only):raise ValueError('compiled source snapshot changed')
 batch_result=previous/'execution-stage2.json'
 if sha(batch_result)!='6420707de8a5a7bcf85ed9bc7f58d0acf3ef3bee9bcd10a7b87f0eb105883de8':raise ValueError('batch result changed')
 fixed=json.loads(batch_result.read_text());native_manifest=json.loads((BASE.parent/'basalt-runtime/authored/results/replay.json').read_text())
 for name,case in fixed['cases'].items():
  directory=previous/'cases-stage2'/name
  if sha(directory/'events.jsonl')!=case['input_sha256'] or sha(directory/'output.jsonl')!=case['output_sha256']:raise ValueError('fixed authored case changed')
 for name,binary in build['binaries'].items():
  if name.split('-')[0] not in targets:continue
  path=root/(name+('.wasm' if name.startswith('wasm-') else ''))
  if sha(path)!=binary['sha256']:raise ValueError('compiled binary changed')
 calibration=cache/'source/data/tumvi_512_ds_calib.json';config=cache/'source/data/tumvi_512_config.json'
 if sha(calibration)!='6286c43a43b2cce8f4c3974765106a8da13c357b888d4a5c44f085616e96a04c' or sha(config)!='3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d':raise ValueError('calibration/config changed')
 runtime_freeze={str(p.relative_to(HERE)):sha(p) for p in sorted(HERE.rglob('*')) if p.is_file() and 'results' not in p.parts and '__pycache__' not in p.parts}
 out.update(phase='running',source_freeze=runtime_freeze,build_sha256=sha(build_path),runtime_budget_s_per_target=120,predeclared_cases=5,build_stage='stage2' if stage2 else 'stage1',stage2_protocol_sha256=sha(HERE/'protocol-stage2.md') if stage2 else None)
 starts={};all_outputs={};start=time.monotonic()
 def save():result.write_text(json.dumps(out,indent=2)+'\n')
 def mark(group,name):
  out['current']={'group':group,'name':name};out[group][name].update(phase='pending',passed=False);save()
 def call(target,label,args,directory,cap=30,binary='driver'):
  starts.setdefault(target,time.monotonic());remaining=120-(time.monotonic()-starts[target])
  if remaining<=0:raise ValueError(target+' runtime budget')
  executable=root/(target+'-'+binary+('.wasm' if target=='wasm' else ''))
  command=([str(executable),*map(str,args)] if target=='native' else ['node',str(BASE/'runtime.cjs'),str(executable),str(directory),*map(str,args)])
  log=root/(out['run_id']+'-'+target+'-'+label+'.log');entry=run(command,log,min(cap,remaining));entry['log_name']=log.name
  return entry,log
 try:
  # Real authored API controls precede all fixed numerical case row reads.
  for target in targets:
   directory=root/out['run_id']/(target+'-controls-case');directory.mkdir(parents=True,exist_ok=True)
   shutil.copyfile(calibration,directory/'calibration.json');shutil.copyfile(config,directory/'config.json')
   paths=[calibration,config] if target=='native' else ['/run/calibration.json','/run/config.json']
   for mode,expected in [('normal',0),('bad-bias',-6 if target=='native' else 1),('bad-seed',-6 if target=='native' else 1)]:
    mark('controls',target+'-'+mode)
    entry,log=call(target,'control-'+mode,[*paths,mode],directory,binary='controls')
    entry['expected_exit_code']=expected;entry['passed']=entry['exit_code']==expected and not entry['timed_out']
    if mode=='normal' and entry['passed']:
     summary=next((json.loads(line) for line in reversed(log.read_text().splitlines()) if line.startswith('{')),None)
     entry['summary']=summary;entry['passed']=bool(summary and summary.get('passed') and summary.get('native_qualified_positions')==0 and summary.get('authored_control_cases')==(15 if target=='native' else 14))
    elif mode!='normal':
     marker='unsupported-cxx-exception-path:' if target=='wasm' else ('nonfinite incremental initialization bias' if mode=='bad-bias' else 'explicit pose initialization unsupported')
     entry['passed']&=marker in log.read_text()
    entry['phase']='completed' if entry['passed'] else ('timed-out' if entry['timed_out'] else 'failed');out['controls'][target+'-'+mode]=entry;save()
   if target=='wasm':
    mark('controls','wasm-throw')
    entry,log=call(target,'throw-control',[],directory,binary='throw');entry['passed']=entry['exit_code']==1 and not entry['timed_out'] and 'unsupported-cxx-exception-path:' in log.read_text();entry['phase']='completed' if entry['passed'] else ('timed-out' if entry['timed_out'] else 'failed');out['controls']['wasm-throw']=entry;save()
  if not all(out['controls'][name]['passed'] for name in control_names if '-parser-' not in name and name.split('-')[0] in targets):out['failure']='authored-controls';return 2
  # Parser controls use a valid complete tiny stream: truncating the malformed
  # fractional value would produce success, rather than another EOF failure.
  metadata=(previous/'cases-stage2/stereo/events.jsonl').read_text().splitlines()[0]
  for target in targets:
   for label,clock,feature,expected in [('positive-integers','3','3',0),('fractional-clock','3.5','3',-6 if target=='native' else 1),('integral-float-clock','3.0','3',-6 if target=='native' else 1),('fractional-id','3','3.5',-6 if target=='native' else 1)]:
    directory=root/out['run_id']/(target+'-parser-'+label);directory.mkdir(parents=True,exist_ok=True)
    raw=metadata+'\n'+ '{"type":"imu","t_ns":0,"accel":[0,0,9.81],"gyro":[0,0,0]}\n'+ '{"type":"camera","t_ns":1,"capture_id":"authored-parser","observations":[[['+feature+',20,20]],[]]}\n'+ '{"type":"imu","t_ns":'+clock+',"accel":[0,0,9.81],"gyro":[0,0,0]}\n'
    (directory/'events.jsonl').write_text(raw);shutil.copyfile(calibration,directory/'calibration.json');shutil.copyfile(config,directory/'config.json')
    args=[directory/'events.jsonl',directory/'calibration.json',directory/'config.json',directory/'output.jsonl'] if target=='native' else ['/run/events.jsonl','/run/calibration.json','/run/config.json','/run/output.jsonl']
    mark('controls',target+'-parser-'+label)
    entry,log=call(target,'parser-'+label,args,directory);entry['expected_exit_code']=expected;entry['passed']=entry['exit_code']==expected and not entry['timed_out'];entry['input_sha256']=sha(directory/'events.jsonl')
    entry['phase']='completed' if entry['passed'] else ('timed-out' if entry['timed_out'] else 'failed');out['controls'][target+'-parser-'+label]=entry;save()
  if not all(x['passed'] for name,x in out['controls'].items() if name.split('-')[0] in targets):out['failure']='parser-controls';return 2
  if only=='wasm':
   native_phase=json.loads((root/'execution-native.json').read_text())
   if not native_phase.get('selected_phase_passed') or native_phase.get('selected_targets')!=['native']:raise ValueError('passed native phase required before WASM-only')
   all_outputs['native']={}
   for name in ['stereo','mono','empty','stereo-prefix','stereo-future']:
    path=root/native_phase['run_id']/'cases/native'/name/'output.jsonl'
    if sha(path)!=native_phase['cases']['native-'+name]['output_sha256']:raise ValueError('native phase output changed')
    all_outputs['native'][name]=base.rows(path)
   out['native_phase_sha256']=sha(root/'execution-native.json')
  for target in targets:
   outputs={};all_outputs[target]=outputs
   for name in ['stereo','mono','empty','stereo-prefix','stereo-future']:
    original=previous/'cases-stage2'/name;directory=root/out['run_id']/'cases'/target/name;directory.mkdir(parents=True,exist_ok=True)
    for file in ['events.jsonl','calibration.json','config.json']:shutil.copyfile(original/file,directory/file)
    (directory/'output.jsonl').unlink(missing_ok=True)
    args=[directory/'events.jsonl',directory/'calibration.json',directory/'config.json',directory/'output.jsonl'] if target=='native' else ['/run/events.jsonl','/run/calibration.json','/run/config.json','/run/output.jsonl']
    mark('cases',target+'-'+name)
    entry,log=call(target,name,args,directory);entry['input_sha256']=sha(directory/'events.jsonl');entry['expected_queries']=fixed['cases'][name]['camera_queries']
    out['cases'][target+'-'+name]=entry
    expected=[row['t_ns'] for row in base.rows(directory/'events.jsonl') if row.get('type')=='camera'];entry['coverage']=base.coverage(expected,[])
    path=directory/'output.jsonl'
    if path.exists():
     candidate=base.rows(path);entry.update(output_sha256=sha(path),output_bytes=path.stat().st_size);entry['coverage']=base.coverage(expected,candidate)
     if entry['exit_code']==0:
      outputs[name]=candidate;entry['emitted_states']=len(candidate);entry['eligible_states']=sum(row.get('synthetic_support_eligible') is True for row in candidate)
      reference=base.rows(original/'output.jsonl');entry['batch_parity']=base.compare(reference,candidate)
      if target=='native' and name in ['stereo','mono','empty']:
       native=cache/'authored-data'/(name+'-output.jsonl')
       if sha(native)!=native_manifest['cases'][name]['output_sha256']:raise ValueError('native reference changed')
       entry['original_native_parity']=base.compare(base.rows(native),candidate)
      if target=='wasm' and name in all_outputs['native']:entry['native_incremental_parity']=base.compare(all_outputs['native'][name],candidate)
      if name in ['stereo-prefix','stereo-future'] and 'stereo' in outputs:entry['prefix_parity']=base.compare(outputs['stereo'][:61],candidate[:61],True)
      entry['ingress_consumption_violations']=sum(type(row.get('ingested_imu_ns')) is not int or row['ingested_imu_ns']<row['consumed_imu_ns'] for row in candidate)
      entry['passed']=entry['coverage']['passed'] and entry['ingress_consumption_violations']==0 and all(v['passed'] for k,v in entry.items() if k.endswith('_parity')) and (name!='empty' or entry['eligible_states']==0)
    entry['phase']='completed' if entry.get('passed') else ('timed-out' if entry['timed_out'] else 'failed');save()
  out['selected_phase_passed']=all(entry.get('passed') and entry['exit_code']==0 and not entry['timed_out'] for name,entry in out['cases'].items() if name.split('-')[0] in targets) and all(entry['passed'] for name,entry in out['controls'].items() if name.split('-')[0] in targets)
  out['passed']=only is None and out['selected_phase_passed']
 except Exception as error:
  out['failure']='runtime-or-scoring-exception';out['error']=str(error)
  current=out.get('current')
  if current:out[current['group']][current['name']].update(phase='failed',passed=False,error=str(error))
  raise
 finally:
  out['wall_s']=time.monotonic()-start;out['source_unchanged']=matching({str(HERE/name):digest for name,digest in runtime_freeze.items()}) and matching(build['reused_source_freeze']) and (not stage2 or matching(build['external_input_freeze']))
  if not out['source_unchanged']:out['passed']=False;out['selected_phase_passed']=False
  out['phase']=('completed' if only is None else 'selected-target-completed-other-target-not-executed') if out.get('selected_phase_passed') else 'failed'
  save();print(json.dumps(out))
 return 0 if out.get('selected_phase_passed') else 2
if __name__=='__main__':
 try:raise SystemExit(main())
 except Exception as error:
  import sys
  if '--external' in sys.argv:
   name='execution-'+sys.argv[sys.argv.index('--only')+1]+'.json' if '--only' in sys.argv else 'execution.json'
   path=Path(sys.argv[sys.argv.index('--external')+1])/name
   state=json.loads(path.read_text()) if path.exists() else {'passed':False}
   state.update(passed=False,phase='failed',error=str(error));path.write_text(json.dumps(state,indent=2)+'\n')
  raise
