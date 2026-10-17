# SPDX-License-Identifier: MIT
"""Sealed source selection -> two position oracle taps -> engine seal -> metrics."""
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
 r={'schema':'walkthu-GNU-position-fix-worker/v1','stage':stage,'status':'pending','child_exit':1,'source_unchanged':False,'steps':[],'estimator_executed':False,'reference_oracle_access_started':False,'reference_metric_access_started':False,'GT_orientation_parsed_or_used':False,'physical_up_qualified':False,'physical_floor_qualified':False}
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
   node=(out/'node-controls.txt').read_text();py=(out/'python-controls.txt').read_text()
   if '\n# tests 13\n'not in node or '\n# pass 13\n'not in node or '\n# fail 0\n'not in node or '\nRan 4 tests in 'not in py or not py.rstrip().endswith('OK'):raise ValueError('all17-authored-controls-required')
   r['authored_tests']=17
  else:
   # All original601 raw proofs, actual runtime/close/tool identities and model
   # bindings are checked before the source-only selection or any GT access.
   root=Path(p['root_input_helper']).parent;sys.path.insert(0,str(root));reader=imported(p['root_input_helper'],'position_fix_actual_raw_inputs');prepared=reader.prepare(p['raw_inputs']);rows=prepared['rows']
   if len(rows)!=601:raise ValueError('complete601-source-proof-required')
   exact(p['raw_inputs']['decisions']);decisions=[json.loads(line)for line in Path(p['raw_inputs']['decisions']['path']).read_text().splitlines()]
   if len(decisions)!=601:raise ValueError('all601-old-AND-decisions')
   owner=hashlib.sha256(json.dumps({'scope':prepared['scope'],'proofHashes':prepared['proof']['hashes']},sort_keys=True).encode()).hexdigest();source=[]
   for i,(row,d)in enumerate(zip(rows,decisions)):
    if d['index']!=i or row['index']!=i:raise ValueError('exact-source-decision-ordinal')
    eligible=d['eligible']is True
    if eligible:
     c=d['candidate']
     if not row['source_pose_validated']or row['initialized']is not True or row['position']!=[c['xM'],c['yM'],c['upM']]:raise ValueError('AND-candidate-not-exact-admitted-raw-position')
    source.append({'index':i,'sourceNs':row['source_ns'],'owner':owner,'eligible':eligible,'position':row['position']if eligible else None})
   source_input={'schema':'walkthu-GNU-position-fix-source-input/v1','rows':source,'scope':prepared['scope'],'rawProof':prepared['proof'],'referenceOrientationUsed':False};source_pin=write(out/'source-input.json',source_input)
   command('seal-source-selection',[*p['node_prefix'],str(out/'experiment.cjs'),'select',source_pin['path'],source_pin['sha256'],str(out/'selection-seal.json')],20)
   selection_pin=identity(out/'selection-seal.json');selection=json.loads((out/'selection-seal.json').read_bytes());r['selection_seal_before_reference']=selection_pin;save()
   targets=[]
   for v in selection['selections']:
    if v['complete']:targets.extend(int(source[i]['sourceNs'])for i in [v['first'],v['second']])
   truth=reference(targets,'oracle')if targets else{};fixes={}
   for v in selection['selections']:
    key=str(v['chordM'])
    if not v['complete']:fixes[key]=None;continue
    pair=[]
    for index in [v['first'],v['second']]:
     t=truth.get(int(source[index]['sourceNs']));pair.append(None if t is None else{'index':index,'referenceX':t['x'],'referenceY':t['y']})
    fixes[key]=None if None in pair else pair
   # Only two XY values per independent chord experiment enter the engine.
   # No orientation, Z, reference trajectory or error score enters this process.
   engine_input={**source_input,'oracleFixes':fixes,'selectionSeal':selection_pin['path'],'selectionSha256':selection_pin['sha256'],'sourceInputSha256':source_pin['sha256']};engine_pin=write(out/'engine-input.json',engine_input)
   command('shipped-engine-two-position-fixes',[*p['node_prefix'],str(out/'experiment.cjs'),'engine',engine_pin['path'],engine_pin['sha256'],str(out/'engine-predictions.json')],30)
   prediction_pin=identity(out/'engine-predictions.json');pred=json.loads((out/'engine-predictions.json').read_bytes());write(out/'prediction-completion-seal.json',{'schema':'walkthu-position-only-engine-seal/v1','source':source_pin,'selection':selection_pin,'engineInput':engine_pin,'predictions':prediction_pin,'queries':601,'futureTruthNotRead':True,'oraclePositionFixesPerCase':2,'GTOrientationUsed':False})
   r['prediction_sealed_before_metric_reference']=prediction_pin;save()
   # Only after all engine outputs seal may future positions be read for scoring.
   all_truth=reference([int(row['sourceNs'])for row in source],'metric');aggregates=[];private=[]
   for case in pred['cases']:
    if 'variants'not in case:aggregates.append(case);continue
    for mode,current in case['variants'].items():
     if 'records'not in current:aggregates.append({'chordM':case['chordM'],'mode':mode,**current});continue
     forced={x['index']for x in current['acceptedFixes']};errors=[];missing=0;estimated=0;second=current['selection']['second'];post_count=601-second-1;post_estimated=0
     for row in current['records']:
      t=all_truth[int(source[row['index']]['sourceNs'])];error=None;estimate=row['pageEstimate']
      if row['estimated']:estimated+=1
      if row['index']>second and row['estimated']:post_estimated+=1
      if row['estimated']and t is None:missing+=1
      if row['estimated']and t is not None and row['index']not in forced:
       x=(estimate['xPct']-.5)*100;y=(.5-estimate['yPct'])*100;error=math.hypot(x-t['x'],y-t['y']);errors.append(error)
      private.append({'chordM':case['chordM'],'mode':mode,'index':row['index'],'estimated':row['estimated'],'referenceAvailable':t is not None,'forcedAnchor':row['index']in forced,'postSecond':row['index']>second,'errorXYM':error})
     aggregates.append({'chordM':case['chordM'],'mode':mode,'queries':601,'estimatedQueries':estimated,'unknownQueries':601-estimated,'estimatedMissingReference':missing,'postSecondQueries':post_count,'postSecondEstimatedQueries':post_estimated,'postSecondUnknownQueries':post_count-post_estimated,'postSecondScoredQueries':len(errors),'knownWithinThresholdPerAllPostSecondQueries':{str(t):sum(x<=t for x in errors)/post_count if post_count else None for t in [.1,.25,.5,1,2,5]},'twoFixAnchorsExcluded':True,'errorXYM':stats(errors),'sourceSummary':current['summary'],'prefixChecks':case['prefixChecks']})
   exact(selection_pin);exact(prediction_pin);sources();repeated=reader.prepare(p['raw_inputs'])
   if repeated!=prepared:raise ValueError('original601-proof-postguard')
   raw=write(out/'private-error-trace.json',private);aggregate=write(out/'aggregate.json',{'schema':'walkthu-position-only-map-error/v1','queries':601,'cases':aggregates,'referenceOrientationUsed':False,'extraAlignmentOrFit':False,'physicalUp':None,'physicalFloor':None,'physicalAccuracyQualified':False,'wrongFixIsCounterexampleNotNegativePass':True})
   r.update(queries=601,source_proof_pre_post_held=True,source_input=source_pin,selection_seal=selection_pin,prediction_seal=identity(out/'prediction-completion-seal.json'),private_error_trace=raw,aggregate=aggregate)
  sources();r.update(status='passed',child_exit=0,source_unchanged=True)
 except BaseException as e:r.update(status='failed',error_type=type(e).__name__,error='position-fix-phase-failed-see-private-owned-logs')
 save();print(json.dumps({'receipt':str(out/'worker.json'),'sha256':identity(out/'worker.json')['sha256']}),flush=True);return r['child_exit']
