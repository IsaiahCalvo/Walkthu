"""Small generic-owner commands. Never reads GT; output rows remain private research files."""
import hashlib,json,os,pathlib,re,sys
H=pathlib.Path(__file__).resolve().parents[1];R=H/'runtime';BASE_SHA='3171ca770ab00e4aec740c244380e88a539b43050ab9f9416455be7cc4014af9'
def sha(b):return hashlib.sha256(b).hexdigest()
def document(pin):
 p=pathlib.Path(pin['path']);body=p.read_bytes()
 if len(body)!=pin['bytes']or sha(body)!=pin['sha256']:raise ValueError('exact-admission-file')
 if len(body)>4*1024**2:raise ValueError('bounded-metadata-proof')
 return json.loads(body)
def checked_write(path,data):
 body=(json.dumps(data,indent=2,sort_keys=True)+'\n').encode()
 with path.open('xb')as f:f.write(body);f.flush();os.fsync(f.fileno())
 return {'path':str(path),'bytes':len(body),'sha256':sha(body)}
def validate():
 # All proof shapes must be frozen with actual genuine publications, never guessed from diagnostics.
 a=json.loads((R/'admission.json').read_text())
 if a['status']!='actual-proofs-bound-external-root-lease-required' or a['base_public_plan_sha256']!=BASE_SHA:raise ValueError('runtime-held-root-prerequisites-not-admitted')
 if any(a[k]is None for k in ['current_binding_controls','independent_fixed_map_pnp_11_reference']):raise ValueError('missing-actual-prerequisite')
 binding=a['current_binding_controls'];receipt=document(binding['receipt']);counts=document(binding['counts']);tool=document(binding['tool'])
 if receipt['schema']!='ordinal-public-v2-eleven-binding-controls/v1'or receipt['status']!='passed'or not receipt.get('source_pre_post_held')or not receipt.get('source_final_held')or receipt['remaining_owned']or not receipt['group_absence']or not all(receipt['group_absence'].values())or any(p.get('exit_code')!=0 for p in receipt['phases']):raise ValueError('actual-binding-owner-proof')
 if counts['counts']!={'tests':11,'pass':11,'fail':0,'cancelled':0,'skipped':0,'todo':0}:raise ValueError('actual-binding-eleven-counts')
 if tool['actual_tool_exit']!=0 or not 0<=tool['actual_outer_monotonic_s']<180 or tool['remaining_owned'] or tool['plan_sha256']!=receipt['source_plan_sha256']:raise ValueError('independent-actual-binding-tool-proof')
 # Genuine Mono completed-proof format; no synthetic root schema or diagnostic-derived admission.
 ref=document(a['independent_fixed_map_pnp_11_reference'])
 if ref.get('schema')!='walkthu-root-reviewed-ordinal-completed-proof/v1'or ref.get('role')!='fixed-map-PnP-reference-v2':raise ValueError('independent-pnp11-completed-proof-role')
 f=ref['files'];bodies={k:document(f[k])for k in ['worker','owner','tool','report','input_seal','portable_seal','opencv_seal','runner_plan']};w,o,t,report=(bodies[k]for k in ['worker','owner','tool','report'])
 if w.get('schema')!='walkthu-fixed-map-pnp-comparison-worker/v1'or w.get('status')!='passed'or w.get('child_exit')!=0 or not w.get('actual_comparison_completed')or not w.get('source_unchanged')or len(w.get('stages',[]))!=4 or any(p.get('actual_exit')!=0 or p.get('status')!='passed' for p in w['stages']):raise ValueError('actual-reference-worker')
 if o.get('job_exit')!=0 or o.get('job_passed')is not True or o.get('inner_receipt_verified')is not True or o.get('inner_receipt')!=f['worker']['path']or o.get('inner_receipt_sha256')!=f['worker']['sha256']or o.get('expected_plan_sha256')!=f['runner_plan']['sha256']or o.get('job_cleanup',{}).get('remaining')!=[]:raise ValueError('reference-owner-and-worker-seal')
 if t.get('schema')!='walkthu-PnP-reference11-external-tool-observation/v1'or t.get('actual_tool_exit')!=0 or not 0<=t.get('monotonic_whole_s',float('inf'))<120 or t.get('plan_sha256')!=f['runner_plan']['sha256']or t.get('final3OOM')!={'oom':0,'oom_kill':0,'oom_group_kill':0}:raise ValueError('actual-reference-independent-tool')
 terminal=json.loads(t['stdout'])
 if terminal.get('status')!='passed'or terminal.get('actual_inner_exit')!=0 or terminal.get('publisher_exit')!=0 or terminal.get('final_owned')!=[]or terminal.get('job_cleanup',{}).get('remaining')!=[]or terminal.get('publication_cleanup',{}).get('remaining')!=[]or terminal.get('publication',{}).get('receipt')!=f['owner']['path']or terminal.get('publication',{}).get('sha256')!=f['owner']['sha256']or any(terminal.get('phase_observations',{}).get(k,{}).get('within_declared_phase')is not True for k in ['work','publication']):raise ValueError('actual-reference-terminal-publication-joins')
 if not t.get('actual_group_post_absence')or not all(t['actual_group_post_absence'].values())or not t.get('known_identity_post_absence')or any(x.get('original_identity_absent')is not True for x in t['known_identity_post_absence'].values()):raise ValueError('captured-reference-identity-absence')
 if report.get('schema')!='walkthu-sixpoint-DLT-SE3-vs-OpenCV-EPNP-LM-authored-reference/v1'or report.get('status')!='completed-diagnostics'or report.get('case_count')!=11 or report.get('input_pair_count')!=660 or report.get('portable_algorithm')!='walkthu-ordinal-fixed-map-six-point-pnp/v2-rank-preflight'or report.get('predictions_sealed_before_analytic_truth')is not True or report.get('no_scale_rotation_fit_or_retune')is not True or report.get('metricOrPhysicalQualified')is not False or report.get('steadyTrackingQualified')is not False:raise ValueError('exact-reference-method-and-no-physical-promotion')
 if any(report.get(k)!=0 for k in ['required_abstention_violations','required_clean_analytic_regressions','required_positive_regressions','required_reference_positive_unavailable','unexpected_portable_exceptions']):raise ValueError('independent-reference-regression-counter')
 if w.get('prerequisite',{}).get('PnP34',{}).get('role')!='fixed-map-PnP34-controls'or w.get('prerequisite',{}).get('base42_SAMEA',{}).get('actual42_controls_verified')is not True or w.get('prerequisite',{}).get('base42_SAMEA',{}).get('independent_SAMEA_verified')is not True:raise ValueError('independent-reference-current34-bootstrap-prerequisite')
 # Join every original core/covariance/vendor body against the actually referenced source plan.
 def reference_pins(value):
  found=[]
  if isinstance(value,dict):
   if set(['path','sha256','bytes'])<=set(value):found.append(value)
   for child in value.values():found.extend(reference_pins(child))
  elif isinstance(value,list):
   for child in value:found.extend(reference_pins(child))
  return found
 reference_hashes={p['sha256']for p in reference_pins(bodies['runner_plan'])}
 derivation=json.loads((H/'derivation.json').read_text())
 if any(p['original_sha256']not in reference_hashes for p in derivation['files']if 'original_commit'in p):raise ValueError('actual-reference-current-numerical-source-mismatch')
 # Execution authorization is the parent tool lease/caller record, not a fabricated JSON proof bit.
 return a
mode=sys.argv[1];out=pathlib.Path(sys.argv[2])
if mode=='admission':
 import shutil
 if shutil.disk_usage('/workspace').free<16777216+134217728:raise ValueError('workspace-output-plus-reserve')
 a=validate();checked_write(out/'validated-prerequisites.json',{'schema':'ordinal-public-v2-validated-prerequisites/v1','admission_sha256':sha((R/'admission.json').read_bytes()),'base_plan_sha256':BASE_SHA,'fixed185':True,'independent_root_reference':a['independent_fixed_map_pnp_11_reference']});print('actual-prerequisites-validated',flush=True);raise SystemExit(0)
if mode=='replay':
 a=validate();raw=(H/'plan.json').read_bytes()
 if sha(raw)!=BASE_SHA:raise ValueError('immutable-v2-public-source-plan')
 plan=json.loads(raw)
 # Only independent admission fields change; numerical/clock/pixel/model/count fields remain exact.
 materialized={**plan,'runtime_admission':{'protocol':'root-admitted-public185-runtime/v1','admission_sha256':sha((R/'admission.json').read_bytes())},'prerequisites':{'actual_current34':plan['actual_current34_controls'],'actual_prior13':plan['actual_old13_projection_adapter_inverse_controls'],'actual_current11':a['current_binding_controls'],'independent_fixed_map_pnp_11_reference':a['independent_fixed_map_pnp_11_reference']}}
 for k,v in plan.items():
  if k not in ['runtime_admission','prerequisites']and materialized[k]!=v:raise ValueError('only-admission-materialization')
 packet=checked_write(out/'runtime-input-plan.json',materialized);env={k:v for k,v in os.environ.items()if k not in ['NODE_OPTIONS','NODE_PATH','NODE_REPL_EXTERNAL_MODULE','PYTHONPATH','PYTHONHOME','LD_PRELOAD','LD_AUDIT']};env.update(NODE_OPTIONS='--max-old-space-size=192',NODE_DISABLE_COMPILE_CACHE='1',NODE_COMPILE_CACHE=env['TMPDIR']+'/node-cache',PYTHONPYCACHEPREFIX=env['TMPDIR']+'/python-cache',PYTHONDONTWRITEBYTECODE='1',OPENBLAS_NUM_THREADS='1',BLIS_NUM_THREADS='1',OMP_NUM_THREADS='1',MKL_NUM_THREADS='1',NUMEXPR_NUM_THREADS='1')
 node=plan['tools']['node']['path'];os.execve(node,[node,'--max-old-space-size=192',str(H/'driver.mjs'),packet['path'],packet['sha256'],str(out)],env)
if mode!='denominators':raise ValueError('fixed-command')
 summary=json.loads((out/'summary.json').read_text())
 if summary['status']!='worker-complete-not-whole-proof'or summary['transactions']!=185 or summary['causalPrefix']is not True:raise ValueError('complete185-and-prefix-required')
 expected={'empty':1,'frozen':2,'prefix':61,'nominal':121}
 if len(summary['cases'])!=4 or {c['name']:c['transactions']for c in summary['cases']}!=expected:raise ValueError('all-four-denominators')
 safe=[]
 for case in summary['cases']:
  if case['producerExit']!={'code':0,'signal':None}or len(case['rowsSha256'])!=case['transactions']or len(case['normalizedRowsSha256'])!=case['transactions']or sum(case['phases'].values())!=case['transactions']or sum(case['reasons'].values())!=case['transactions']:raise ValueError('actual-terminal-count-accounting')
  if case['name']in ['empty','frozen']and case['poses']!=0:raise ValueError('negative-produced-pose')
  safe.append({k:v for k,v in case.items()if k not in ['rowsSha256','normalizedRowsSha256']})
 result={'schema':'ordinal-public-v2-actual185-denominators/v1','transactions':185,'causal_prefix61':True,'cases':safe,'GT_opened':False,'metric_scale_up_or_walking_known':False,'source_capture_clock_borrowed_for_ordinal_receipts':False}
 pin=checked_write(out/'actual185-counts.json',result);print(json.dumps({'status':'all185-and-four-cases-counted','sha256':pin['sha256'],'transactions':185}),flush=True)
