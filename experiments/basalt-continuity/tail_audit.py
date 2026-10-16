"""Frozen exploratory unsupported-tail audit; no recovery or eligibility changes."""
import argparse,bisect,csv,hashlib,importlib.util,json,math,signal,sys,time,uuid
from pathlib import Path
import numpy as np
HERE=Path(__file__).resolve().parent
PUBLIC=Path('/workspace/scratch/indoor-basalt-public-replay/experiments/basalt-public-replay')
BASE=Path('/workspace/scratch/basalt-runtime-external')
DATA=Path('/workspace/scratch/basalt-public-replay-external/room1-extracted/dataset-room1_512_16')
RECEIPTS={'original':PUBLIC/'results/replay.json','grid11':Path('/workspace/scratch/indoor-basalt-lowres-grid/experiments/basalt-lowres-grid/results/replay.json'),'jsfeat':Path('/workspace/scratch/indoor-jsfeat-basalt-replay/experiments/jsfeat-basalt-replay/results/replay.json')}

def sha(path):
 h=hashlib.sha256()
 with Path(path).open('rb')as f:
  while block:=f.read(1024*1024):h.update(block)
 return h.hexdigest()
def scorer():
 spec=importlib.util.spec_from_file_location('original_public_scorer',PUBLIC/'evaluate.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module

CLOCK_FIELDS=['target_ns','consumed_imu_ns','maximum_consumed_imu_gap_ns','emission_steady_ns','receipt_steady_ns','revision']
def strict_clock(row):return all(type(row.get(k))is int and 0<=row[k]<=2**63-1 for k in CLOCK_FIELDS)
def strict_target(row):return type(row.get('target_ns'))is int and 0<=row['target_ns']<=2**63-1
CASE_NAMES=['original/'+n for n in ['stereo-nominal','mono-nominal','lowres-nominal','mono-empty','mono-frozen']]+[lane+'/'+n for lane in ['grid11','jsfeat']for n in ['nominal','empty','frozen']]

def audit(outputs,truth,expected,source):
 times=[r['t_ns']for r in truth];matrices=[source.pose(r)for r in truth]
 if any(a>=b for a,b in zip(times,times[1:])):raise ValueError('Nonmonotonic reference')
 def past(t):
  i=bisect.bisect_right(times,t)-1
  return matrices[i]if i>=0 and 0<=t-times[i]<=20000000 else None
 expected=set(expected);observed_targets={r['target_ns']for r in outputs if strict_target(r)};first=outputs[0]if outputs else None
 origin_ok=bool(first and strict_clock(first) and first.get('finite')and first.get('source_valid')and not first.get('support_lost')and source.temporal_ok(first,expected))
 reference=past(int(first['target_ns']))if origin_ok else None
 alignment=reference@np.linalg.inv(source.pose(first))if reference is not None else None
 names=['all_unqualified_raw_temporal_source_valid','original_loss_tail_UNQUALIFIED','feature_subset_ignoring_latch_UNQUALIFIED']
 groups={n:{'candidate_rows':0,'unscorable_rows':0,'translation_errors':[],'rotation_errors':[]}for n in names}
 counters={'outputs':len(outputs),'missing_expected_targets':len(expected-observed_targets),'unexpected_targets':len(observed_targets-expected),'nonfinite_outputs':0,'source_invalid_outputs':0,'temporal_or_order_invalid_outputs':0,'original_reported_supported':0,'original_loss_outputs':0,'graph_health_available':0,'recovered_or_newly_qualified_positions':0,'native_qualified_positions':0}
 last=None
 for row in outputs:
  if not strict_clock(row):counters['temporal_or_order_invalid_outputs']+=1;continue
  target=row['target_ns'];ordered=last is None or target>last;last=max(last,target)if last is not None else target
  if row.get('native_qualified_position'):raise ValueError('Native promotion prohibited')
  counters['original_reported_supported']+=bool(row.get('synthetic_support_eligible'));counters['original_loss_outputs']+=bool(row.get('support_lost'))
  if not row.get('finite'):counters['nonfinite_outputs']+=1;continue
  if not row.get('source_valid'):counters['source_invalid_outputs']+=1;continue
  if not ordered or not source.temporal_ok(row,expected):counters['temporal_or_order_invalid_outputs']+=1;continue
  active=[names[0]]
  if row.get('support_lost'):active.append(names[1])
  if row['current_unique_landmark_ids']>=30 and row['shared_unique_landmark_ids']>=30 and .05<=row['bbox_area_ratio']<=1:active.append(names[2])
  actual=past(target)
  for name in active:
   bucket=groups[name];bucket['candidate_rows']+=1
   if alignment is None or actual is None:bucket['unscorable_rows']+=1;continue
   estimate=alignment@source.pose(row)
   bucket['translation_errors'].append(float(np.linalg.norm(estimate[:3,3]-actual[:3,3])))
   angle=math.degrees(math.acos(float(np.clip((np.trace(estimate[:3,:3].T@actual[:3,:3])-1)/2,-1,1))))
   bucket['rotation_errors'].append(angle)
 for bucket in groups.values():
  bucket['translation_error_m']=source.statistics(bucket.pop('translation_errors'));bucket['rotation_error_degrees']=source.statistics(bucket.pop('rotation_errors'))
 return {'classification':'exploratory raw unsupported-output diagnostics; no original support/latch modified','first_emitted_origin_available':alignment is not None,'alignment':'first-emitted-origin-only-no-trajectory-scale-or-endpoint-fit','counters':counters,'groups':groups}

def freeze():
 paths=[p for p in HERE.iterdir()if p.is_file()and p.name not in ['freeze.json','README.md']]
 paths += [Path(sys.executable).resolve(),*Path(np.__file__).parent.glob('_core/_multiarray_umath*.so'),PUBLIC/'evaluate.py',PUBLIC.parent/'basalt-runtime/authored/evaluate.py',BASE/'source/src/vi_estimator/sqrt_keypoint_vio.cpp',BASE/'source/src/vi_estimator/ba_base.cpp',BASE/'source/include/basalt/vi_estimator/sqrt_keypoint_vio.h',BASE/'source/include/basalt/vi_estimator/vio_estimator.h',BASE/'authored-build/backend/libbasalt_headless_subset.a',DATA/'mav0/cam0/data.csv',DATA/'mav0/mocap0/data.csv']
 cases=[]
 for lane,receipt in RECEIPTS.items():
  record=json.loads(receipt.read_text())
  if not record['execution_integrity_ok']or not record['ground_truth_loaded_after_all_candidates']:raise ValueError('Prior completion proof missing')
  paths.append(receipt)
  for name,case in record['cases'].items():
   if case['exit_code']!=0:raise ValueError('Prior candidate did not exit0')
   output=Path(case['command'][-2]);digest=case.get('output_sha256',case.get('poses_sha256'))
   if sha(output)!=digest:raise ValueError('Prior raw output hash changed')
   paths.append(output);cases.append({'lane':lane,'name':name,'output':str(output),'original_reported_supported':case['aggregate']['diagnostic_supported']})
 (HERE/'freeze.json').write_text(json.dumps({'status':'frozen-before-unscored-numeric-tail-inspection','frozen_utc':__import__('datetime').datetime.now(__import__('datetime').timezone.utc).isoformat(),'python_version':sys.version,'numpy_version':np.__version__,'source_git_commit':'0f3b2b52c807f70ff4e2973ce253c73329eea7bc','cases':cases,'files_sha256':{str(p):sha(p)for p in paths}},indent=2)+'\n')
def verify():
 frozen=json.loads((HERE/'freeze.json').read_text())
 if {c['lane']+'/'+c['name']for c in frozen['cases']}!=set(CASE_NAMES):raise ValueError('All eleven frozen cases required')
 if any(sha(p)!=h for p,h in frozen['files_sha256'].items()):raise ValueError('Frozen source/input changed')
 return frozen

def run():
 run_id=uuid.uuid4().hex
 result={'run_id':run_id,'status':'pending','execution_integrity_ok':False,'expected_case_count':len(CASE_NAMES),'completed_case_count':0,'no_new_candidate_execution':True,'recovered_or_newly_qualified_positions':0,'native_qualified_positions':0,'cases':{n:{'status':'not-executed'}for n in CASE_NAMES}}
 folder=HERE/'results';output=folder/'tail-audit.json';runfile=folder/'runs'/run_id/'receipt.json';started=time.monotonic()
 def save():
  payload=json.dumps(result,indent=2)+'\n'
  if len(payload.encode())>1024*1024:raise ValueError('1MiB result-file cap')
  runfile.write_text(payload);output.write_text(payload)
 def expired(signum,frame):raise TimeoutError('120s offline scoring deadline')
 try:
  folder.mkdir(parents=True,exist_ok=True);runfile.parent.mkdir(parents=True,exist_ok=False)
  if output.exists():
   history=folder/'history';history.mkdir(exist_ok=True);(history/(run_id+'-prior-receipt.json')).write_bytes(output.read_bytes())
  save();signal.signal(signal.SIGALRM,expired);signal.setitimer(signal.ITIMER_REAL,120)
  frozen=verify();original=scorer();truth=original.load_truth(DATA/'mav0/mocap0/data.csv')
  if len(truth)>500000:raise ValueError('Reference row cap')
  with(DATA/'mav0/cam0/data.csv').open()as f:camera=[int(r[0])for r in csv.reader(l for l in f if l.strip()and not l.startswith('#'))]
  if len(camera)>20000 or any(a>=b for a,b in zip(camera,camera[1:])):raise ValueError('Camera index cap/order')
  retained=[]
  for t in camera:
   if not retained or t-retained[-1]>=125000000:retained.append(t)
  for case in frozen['cases']:
   key=case['lane']+'/'+case['name'];result['cases'][key]={'status':'running'};save()
   rows=[json.loads(l)for l in Path(case['output']).read_text().splitlines()if l.strip()]
   if len(rows)>20000:raise ValueError('Pose row cap')
   lowres=case['lane']!='original'or case['name'].startswith('lowres');targets=retained if lowres else camera
   if not case['name'].endswith('nominal')and case['name']!='nominal':targets=targets[:121]
   report=audit(rows,truth,targets,original)
   if report['counters']['original_reported_supported']!=case['original_reported_supported']:raise ValueError('Original support changed')
   report['status']='completed';result['cases'][key]=report;result['completed_case_count']+=1;save()
  verify();result.update(status='completed',execution_integrity_ok=True,wall_s=time.monotonic()-started,freeze_sha256=sha(HERE/'freeze.json'));save()
  if sum(p.stat().st_size for p in HERE.rglob('*')if p.is_file())>8*1024*1024:raise ValueError('Derived artifact disk cap')
  return 0
 except Exception as error:
  result.update(status='failed',execution_integrity_ok=False,error=str(error))
  for case in result['cases'].values():
   if case['status']=='running':case.update(status='failed',error=str(error))
  try:save()
  except OSError:pass
  return 1
 finally:signal.setitimer(signal.ITIMER_REAL,0)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('action',choices=['freeze','run']);a=p.parse_args()
 if a.action=='freeze':freeze()
 else:sys.exit(run())
