# SPDX-License-Identifier: MIT
"""Existing independent11 evidence predicates, not a new reference evaluation."""
import hashlib,json,pathlib
from evidence import pinned
H=pathlib.Path(__file__).resolve().parent
def document(pin):
 p=pathlib.Path(pin['path']);body=p.read_bytes()
 # Genuine historical Mono manifest has path/bytes/SHA, not a retained realpath.
 # Current whole-stage realpaths are independently frozen by the supervisor.
 if len(body)>4*1024**2 or len(body)!=pin['bytes'] or hashlib.sha256(body).hexdigest()!=pin['sha256']:raise ValueError('bounded-exact-metadata-proof')
 if 'realpath'in pin and str(p.resolve())!=pin['realpath']:raise ValueError('provided-metadata-realpath')
 return json.loads(body)
def qualify_reference11(ref_pin):
 # Genuine Mono completed-proof format; no synthetic root schema or diagnostic-derived admission.
 ref=document(ref_pin)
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
 # Only the eight original geometry/core/vendor bodies are claimed by this fixed-map reference.
 def pins(value):
  found=[]
  if isinstance(value,dict):
   if set(['path','sha256','bytes'])<=set(value):found.append(value)
   for child in value.values():found.extend(pins(child))
  elif isinstance(value,list):
   for child in value:found.extend(pins(child))
  return found
 reference_hashes={p['sha256']for p in pins(bodies['runner_plan'])}
 derivation=json.loads((H/'derivation.json').read_text())
 subset=[p for p in derivation['files']if p['path'].startswith(('backend/ordinal-monocular-vo/','backend/ordinal-monocular-vo-v2/','backend/ordinal-monocular-tracking-v2/'))and p['path'].endswith(('.mjs','.cjs'))]
 if len(subset)!=8 or any(p['original_sha256']not in reference_hashes for p in subset):raise ValueError('actual-reference-current-eight-core-body-mismatch')
 return {'actual11cases660pairs':True,'exactEightOriginalCoreBodies':True,'metricPhysicalOrSteadyQualified':False,'new_reference_or_solver_executed':False}
