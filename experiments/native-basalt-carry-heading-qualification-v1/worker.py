# SPDX-License-Identifier: MIT
"""Source-only choices -> two XY fixes -> actual VIO/camera-axis maps seal -> post-only metrics."""
import hashlib,importlib.util,json,math,os,statistics,subprocess,sys,time
from pathlib import Path
H=Path(__file__).resolve().parent;M=1024**2

def identity(p):
 p=Path(p);h=hashlib.sha256();n=0
 with p.open('rb')as f:
  for b in iter(lambda:f.read(M),b''):h.update(b);n+=len(b)
 return {'path':str(p.absolute()),'realpath':str(p.resolve()),'bytes':n,'sha256':h.hexdigest()}
def exact(pin):
 if identity(pin['path'])!=pin:raise ValueError('pinned-input-body-or-alias-drift')
def write(p,v):
 b=(json.dumps(v,sort_keys=True,allow_nan=False,separators=(',',':'))+'\n').encode()
 if len(b)>16*M:raise ValueError('bounded-phase-output')
 with p.open('xb')as f:f.write(b);f.flush();os.fsync(f.fileno())
 return identity(p)
def stats(v):
 if not v:return {'count':0,'rmse':None,'median':None,'p95':None,'max':None,'fractionsAtOrBelowM':{str(t):None for t in [.1,.25,.5,1,2,5]}}
 s=sorted(v);return {'count':len(s),'rmse':math.sqrt(sum(x*x for x in s)/len(s)),'median':statistics.median(s),'p95':s[max(0,math.ceil(.95*len(s))-1)],'max':s[-1],'fractionsAtOrBelowM':{str(t):sum(x<=t for x in s)/len(s)for t in [.1,.25,.5,1,2,5]}}
def execute(p,out,stage):
 r={'schema':'walkthu-GNU-carry-heading-worker/v1','stage':stage,'status':'pending','child_exit':1,'source_unchanged':False,'steps':[],'estimator_executed':False,'reference_oracle_access_started':False,'reference_metric_access_started':False,'GT_orientation_parsed_or_used':False,'physical_up_qualified':False,'physical_floor_qualified':False}
 def save():(out/'worker.json').write_text(json.dumps(r,indent=2)+'\n')
 def sources():
  for path,v in p['pins'].items():exact({'path':path,**v})
 def command(name,argv,cap):
  row={'name':name,'argv':argv,'status':'started','exit_code':None};r['steps'].append(row);save();at=time.monotonic()
  with(out/(name+'.txt')).open('xb')as f:
   c=subprocess.Popen(argv,cwd=p['cwd'],stdout=f,stderr=subprocess.STDOUT);row['pid']=c.pid;save()
   try:code=c.wait(timeout=cap)
   finally:
    row['observed_wall_s']=time.monotonic()-at
    if c.poll()is not None:row['exit_code']=c.returncode
    save()
  if code!=0 or row['observed_wall_s']>=cap:raise ValueError('phase-child-failed-or-observed-late:'+name)
  row['status']='passed';save()
 def imported(path,name):
  # Every project input has already been byte-verified before this import.
  spec=importlib.util.spec_from_file_location(name,path);mod=importlib.util.module_from_spec(spec);sys.modules[name]=mod;spec.loader.exec_module(mod);return mod
 def reference(targets,phase):
  # Mark the actual factory access before even the first reference hash/open.
  r['reference_'+phase+'_access_started']=True;save();ref=p['reference'];exact(ref)
  helper=imported(H/'reference_positions.py','position_only_reference_helper')
  with Path(ref['path']).open()as f:
   r['reference_'+phase+'_opened']=True;save();answers,meta=helper.positions_at_lines(f,targets)
  exact(ref);r['reference_'+phase+'_metadata']=meta;save();return answers
 save()
 try:
  sources()
  if stage=='actual':
   exact(p['prior_metric_receipt']);prior=json.loads(Path(p['prior_metric_receipt']['path']).read_bytes());exact(p['prior_metric_tool']);pt=json.loads(Path(p['prior_metric_tool']['path']).read_bytes())
   if prior['status']!='passed'or pt['actual_tool_exit']!=0:raise ValueError('existing-complete-metric-evidence-required')
  for job in p['stages'][stage]['commands']:command(job['name'],job['argv'],job['cap_s'])
  meta=json.loads((out/'bundle.meta.json').read_bytes());known={v['realpath']for v in p['pins'].values()}
  for file in meta['inputs']:
   if str((Path(p['cwd'])/file).resolve())not in known:raise ValueError('unadmitted-actual-bundle-source')
  r['actual_bundle_inputs']=len(meta['inputs'])
  if stage=='controls':
   node=(out/'node-controls.txt').read_text()
   if '\n# tests 18\n'not in node or '\n# pass 18\n'not in node or '\n# fail 0\n'not in node:raise ValueError('all18-authored-heading-controls-required')
   r['authored_tests']=18
  else:
   # All original601 raw proofs, actual runtime/close/tool identities and model
   # bindings are checked before the source-only selection or any GT access.
   root=Path(p['root_input_helper']).parent;sys.path.insert(0,str(root));reader=imported(p['root_input_helper'],'position_fix_actual_raw_inputs');prepared=reader.prepare(p['raw_inputs']);rows=prepared['rows']
   if len(rows)!=601:raise ValueError('complete601-source-proof-required')
   exact(p['raw_inputs']['decisions']);decisions=[json.loads(line)for line in Path(p['raw_inputs']['decisions']['path']).read_text().splitlines()]
   if len(decisions)!=601:raise ValueError('all601-old-AND-decisions')
   owner=hashlib.sha256(json.dumps({'scope':prepared['scope'],'proofHashes':prepared['proof']['hashes']},sort_keys=True).encode()).hexdigest()
   scope={'owner':owner,'sourceClock':prepared['scope']['source_clock'],'clockEpoch':prepared['scope']['clock_epoch'],'frameEpoch':prepared['scope']['frame_epoch']}
   source=[]
   for i,(row,d)in enumerate(zip(rows,decisions)):
    if d['index']!=i or row['index']!=i:raise ValueError('exact-source-decision-ordinal')
    eligible=d['eligible']is True
    if eligible:
     c=d['candidate']
     if not row['source_pose_validated']or row['initialized']is not True or row['position']!=[c['xM'],c['yM'],c['upM']]or row['quaternion_wxyz']!=c['quaternionWxyz']:raise ValueError('AND-position-or-quaternion-not-exact-admitted-raw')
    source.append({**scope,'index':i,'sourceNs':row['source_ns'],'eligible':eligible,'position':row['position']if eligible else None,'quaternionWxyz':row['quaternion_wxyz']if eligible else None})
   exact(p['raw_inputs']['calibration']);cal=json.loads(Path(p['raw_inputs']['calibration']['path']).read_bytes())['value0']
   if len(cal['T_imu_cam'])!=1:raise ValueError('exact-provided-cam0-model')
   q=cal['T_imu_cam'][0];camera_to_imu=[q[k]for k in ['qw','qx','qy','qz']]
   source_input={'schema':'walkthu-carry-heading-source-input/v1','rows':source,'scope':scope,'imuFromCameraWxyz':camera_to_imu,'rawProof':prepared['proof'],'GTOrientationUsed':False}
   source_pin=write(out/'source-input.json',source_input)
   command('seal-source-selection',[*p['node_prefix'],str(out/'experiment.cjs'),'select',source_pin['path'],source_pin['sha256'],str(out/'selection-seal.json')],20)
   selection_pin=identity(out/'selection-seal.json');selection=json.loads((out/'selection-seal.json').read_bytes());r['selection_seal_before_reference']=selection_pin;save()
   if selection['selection']['first']!=33 or selection['selection']['second']!=173:raise ValueError('fixed33-173-source-selection')
   truth=reference([int(source[i]['sourceNs'])for i in [33,173]],'oracle')
   fixes=[]
   for index in [33,173]:
    t=truth[int(source[index]['sourceNs'])]
    if t is None:raise ValueError('UNKNOWN-required-two-position-reference-bracket-unavailable')
    fixes.append({'index':index,'referenceX':t['x'],'referenceY':t['y']})
   engine_input={**source_input,'fixes':fixes,'selection':selection_pin};engine_pin=write(out/'engine-input.json',engine_input)
   command('shipped-engine-and-camera-axis-baseline',[*p['node_prefix'],str(out/'experiment.cjs'),'engine',engine_pin['path'],engine_pin['sha256'],str(out/'engine-predictions.json')],30)
   prediction_pin=identity(out/'engine-predictions.json');pred=json.loads((out/'engine-predictions.json').read_bytes())
   seal_pin=write(out/'prediction-completion-seal.json',{'schema':'walkthu-carry-heading-prediction-seal/v1','source':source_pin,'selection':selection_pin,'engineInput':engine_pin,'predictions':prediction_pin,'queries':601,'futureTruthNotRead':True,'oracleXYPositions':2,'GTOrientationUsed':False})
   r['prediction_sealed_before_metric_reference']=seal_pin;save()
   all_truth=reference([int(row['sourceNs'])for row in source],'metric');private=[]
   errors={'vio':[],'camera-axis':[]};common={'vio':[],'camera-axis':[]};estimates={'vio':0,'camera-axis':0};post={'vio':0,'camera-axis':0};missing={'vio':0,'camera-axis':0}
   for i in range(601):
    values={'vio':pred['maps'][i]['xy'],'camera-axis':pred['baseline'][i]['xy']};t=all_truth[int(source[i]['sourceNs'])];e={}
    for name,xy in values.items():
     if xy is not None:estimates[name]+=1
     if i>173 and xy is not None:post[name]+=1
     if i>173 and xy is not None and t is None:missing[name]+=1
     e[name]=math.hypot(xy[0]-t['x'],xy[1]-t['y'])if i>173 and xy is not None and t is not None else None
     if e[name]is not None:errors[name].append(e[name])
    if all(v is not None for v in e.values()):
     for name in common:common[name].append(e[name])
    private.append({'index':i,'postSecond':i>173,'referenceAvailable':t is not None,'errorXYM':e})
   angles=[d['angleRad']for d in pred['discrepancy']if d['angleRad']is not None];ordered=sorted(angles)
   discrepancy={'queries':601,'known':len(angles),'unknown':601-len(angles),'units':'radians','median':statistics.median(angles)if angles else None,'p95':ordered[max(0,math.ceil(.95*len(angles))-1)]if angles else None,'max':max(angles)if angles else None,'scope':'declared-camera-optical-axis-versus-rig-net-source-XY-displacement-not-human-heading'}
   aggregate={'schema':'walkthu-camera-axis-versus-map-positions/v1','queriesPerMap':601,'firstSourceOrdinal':33,'secondSourceOrdinal':173,'futureQueriesPerMap':427,'forcedFixesExcluded':True,'maps':{name:{'estimatedQueries':estimates[name],'unknownQueries':601-estimates[name],'postSecondEstimated':post[name],'postSecondUnknown':427-post[name],'postSecondMissingReference':missing[name],'ownAvailableErrorXYM':stats(errors[name]),'commonIntersectionErrorXYM':stats(common[name])}for name in errors},'commonFutureReferenceQueries':len(common['vio']),'cameraAxisVsRigNetTranslation':discrepancy,'prefixChecks':pred['prefixChecks'],'physicalUp':None,'physicalPhoneOrHumanHeadingQualified':False,'GTOrientationUsed':False,'futureFit':False,'policy':pred['policy']}
   exact(selection_pin);exact(prediction_pin);exact(seal_pin);sources();repeated=reader.prepare(p['raw_inputs'])
   if repeated!=prepared:raise ValueError('original601-proof-postguard')
   raw=write(out/'private-error-trace.json',private);summary=write(out/'aggregate.json',aggregate)
   r.update(queries=601,source_proof_pre_post_held=True,source_input=source_pin,selection_seal=selection_pin,prediction_seal=seal_pin,private_error_trace=raw,aggregate=summary)
  sources();r.update(status='passed',child_exit=0,source_unchanged=True)
 except BaseException as e:r.update(status='failed',error_type=type(e).__name__,error='position-fix-phase-failed-see-private-owned-logs')
 save();print(json.dumps({'receipt':str(out/'worker.json'),'sha256':identity(out/'worker.json')['sha256']}),flush=True);return r['child_exit']
