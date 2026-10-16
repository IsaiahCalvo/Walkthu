"""Original MIT. Independent metadata/current-byte compiled closure review; never parses row/tape bodies."""
from pathlib import Path
from typing import TypedDict
import hashlib,json,math,re,shlex,time,subprocess,tarfile
LABELS={'tracking240','exploratory480'}
class ProfileReview(TypedDict):
 artifact_sha256:str;host_sha256:str;producer_source_sha256:str;prepared_source_proof_sha256:str
 calibration_sha256:str;config_sha256:str;image_processing_identity:str
 creation_evidence_sha256:str;raw_sha256:str;actual_tape_sha256:str
class ClosureReview(TypedDict):
 schema:str;status:str;build_receipt_sha256:str;replay_receipt_sha256:str
 actual_build_passed:bool;actual_replay_passed:bool;all_dependencies_current:bool
 baseline_byte_exact:bool;all1202_numerical_outputs_exact:bool;remaining_owned_count:int
 profiles:dict[str,ProfileReview]
def need(value,reason):
 if not value:raise ValueError(reason)
def merged(rows,initial=None):
 result=dict(initial or {})
 for pin in rows:
  p=pin['path'];d=pin['sha256'];need(p not in result or result[p]==d,'conflicting-duplicate-source');result[p]=d
 return result
def prior_guard(prior,known,allowed,dependencies):
 need(prior['source_before']==prior['source_after'],'prior-before-after-full-map')
 delta={p:{'old':d,'current':known.get(p)}for p,d in prior['source_before'].items()if known.get(p)!=d}
 need(delta==allowed and all(p not in dependencies and Path(p).name in ['build.py','plan_build.py','plan_replay.py','source-freeze.json']for p in delta),'historical-orchestration-only-explicit-revisions')
 return delta
def fixed_cases(names):need(set(names)==LABELS,'fixed-two-cases-required')
def maps(expected,receipt):
 need(receipt.get('source_before')==expected and receipt.get('source_after')==expected,'entire-before-after-map-required')
def step(s,cap,command=None):
 need(s.get('status')=='passed' and s.get('exit_code')==0 and s.get('group_absent')is True and s.get('remaining_owned')==[] and not s.get('timed_out') and not s.get('resource_or_control_error'),'actual-zero-exit-clean-step-required')
 need(type(s.get('wall_s'))in [int,float]and math.isfinite(s['wall_s'])and 0<=s['wall_s']<=cap,'actual-step-cap')
 if command is not None:need(s['command']==command,'actual-command-differs')
def success(r,status,cap):
 need(r.get('status')==status and r.get('passed')is True and r.get('source_unchanged')is True and r.get('remaining_owned')==[],'actual-successful-stage-required')
 for key in ['elapsed_s','post_publication_checkpoint_s']:need(type(r.get(key))in [int,float]and math.isfinite(r[key])and 0<=r[key]<cap,'actual-whole-cap')
def complete(report):
 need(report['status']=='completed-exact-continuity-source-replay' and all(report[k]==601 for k in ['expected','completed','numericalParity','completeCertificates']),'complete601-not-prefix-required')
 t=report['retirement'];need(report['disposed']is True and t['complete']is True and t['retired']is True and t['eof_finished']is True and t['pending_camera_discarded']is False and t['last_frame_sequence']=='601','actual-EOF-dispose-required')
def creation(t,c,rp,label):
 need(t['schema']=='basalt-continuity-host-registration-evidence-v1'and t['status']=='actual-created-before-first-frame','actual-creation-required')
 a=t['actual_response'];reg=a['continuity_registration'];need(a['status']=='created'and a['handle']==reg['handle']and reg['handle']>0 and reg['complete']is True,'actual-created-handle-required')
 need(reg['contract']=='basalt-trial-continuity-registration-v1'and reg['frame_sequence_at_registration']==0 and reg['initialization_count']==1 and reg['world_establishment_count']==0,'pre-first-frame-registration')
 need(reg['engine_generation']==reg['source_owned_engine_generation']==reg['world_generation']and reg['physical_same_world']is None,'registered-owner-generation')
 need(t['context']==reg['context']=={'calibration_sha256':c['calibration']['sha256'],'config_sha256':c['config']['sha256'],'image_processing_identity':c['processing_identity']},'actual-model-context-mismatch')
 need(reg['source_clock']=='TUMVI-author-common-nanoseconds'and reg['clock_epoch']=='room1-author-export-1'and reg['frame_epoch']=='basalt-frontend-comparison-world-'+label,'registered-source-scope')
 need(reg['restart_key']==reg['frame_epoch']+':'+str(reg['handle']),'registered-restart-key')
 need(isinstance(t['module_instance_token'],str)and 0<len(t['module_instance_token'])<=128,'actual-host-instance')
 for key,value in [('artifact_sha256',c['module']['sha256']),('host_sha256',rp['host']['sha256']),('producer_source_sha256',rp['producerSourceSha256']),('compiled_review_sha256',rp['prepared_source_proof']['sha256'])]:need(t[key]==value,'creation-'+key)
 return reg
class Reviewer:
 def __init__(self,deadline,extra_aliases=None,historical=None):self.historical=historical or {};self.extra_aliases=extra_aliases or {};self.deadline=deadline;self.seen={};self.inventory={};self.bytes_hashed=0
 def sha(self,path):
  path=str(path)
  if path in self.seen:return self.seen[path]
  p=Path(path);st=p.stat();need(p.is_file(),'regular-file-required');h=hashlib.sha256()
  with p.open('rb')as f:
   for b in iter(lambda:f.read(1024*1024),b''):
    need(time.monotonic()<self.deadline,'review-deadline');h.update(b);self.bytes_hashed+=len(b)
  need(p.stat().st_size==st.st_size and p.stat().st_mtime_ns==st.st_mtime_ns,'file-mutated-during-hash');d=h.hexdigest();self.seen[path]=d;self.inventory[path]={'bytes':st.st_size,'sha256':d};return d
 def pin(self,pin):
  p=Path(pin['path']);need(p.is_absolute()and p.stat().st_size==pin['bytes'],'pinned-size-path');need(self.sha(p)==pin['sha256'],'current-byte-pin-mismatch:'+str(p));return pin
 def load(self,pin):self.pin(pin);need(pin['bytes']<16*1024**2,'metadata-bound');return json.loads(Path(pin['path']).read_bytes())
 def current_map(self,expected,aliases):
  for path,digest in expected.items():
   p=Path(path)
   if p.is_symlink():need(path in aliases and str(p.resolve())==aliases[path],'undeclared-file-alias')
   need(self.sha(path)==digest,'current-source-header-object-drift:'+path)
 def dep(self,path):
  text=Path(path).read_text();need(len(text)<1024*1024,'bounded-MD');need(':'in text,'MD-target-required');return {str(Path(s).resolve())for s in shlex.split(text.replace('\\\n',' ').split(':',1)[1])}
 def run(self,handoff):
  h=self.load(handoff);need(h['schema']=='basalt-certified-continuity-sealed-actual-handoff-v1','sealed-handoff-schema')
  bp=self.load(h['build_plan']);br=self.load(h['build_receipt']);rp=self.load(h['replay_plan']);rr=self.load(h['replay_receipt']);guard=self.load(h['resource_supervisor_receipt']);self.pin(h['resource_supervisor_plan'])
  need(br['plan_sha256']==h['build_plan']['sha256']and rr['plan_sha256']==h['replay_plan']['sha256'],'receipt-plan-lineage')
  success(br,'completed-continuity-producer-build',900);success(rr,'completed-exact-certified-continuity-replay',600)
  need(br['baseline_byte_exact']is True and br['tracking240_relink_byte_exact']is True,'actual-byte-exact-relinks')
  fixed_cases(rp['cases']);fixed_cases(br['artifacts'])
  known=merged(bp['sources'],bp['known_sha256']);maps(known,br);need(len(known)==1625,'entire-build1625')
  aliases={**bp['tool_realpaths'],**{p:v['resolved']for p,v in self.extra_aliases.items()}}
  for p,v in self.extra_aliases.items():need(known.get(p)==v['sha256']and self.sha(v['resolved'])==v['sha256'],'exact-inherited-known-alias-bytes')
  for p,target in aliases.items():need(str(Path(p).resolve())==target,'tool-realpath-drift')
  self.current_map(known,aliases)
  expected=merged([*rp['sources'],rp['host'],rp['node'],rp['baselineModule'],*[p for c in rp['cases'].values()for p in[c[k]for k in ['module','tape','raw','calibration','config','original_summary']]]]);maps(expected,rr);need(len(expected)==1635,'entire-replay1635');self.current_map(expected,aliases)
  need(not rp['build_source_closure_exclusions']and set(rp['cases'])==LABELS==set(br['artifacts'])and rr['expected_emissions']==rp['expected_emissions']==1202,'fixed-complete-two-profile-denominator')
  buildfolder=Path(h['build_receipt']['path']).parent
  for j in bp['commands']:
   argv=[s.replace('@BUILD@',str(buildfolder))for s in j['command']];s=br['steps'][j['name']];step(s,j['cap_s'],argv)
   dep=j.get('depfile',j.get('excluded_header_depfile'))
   if dep:
    paths=self.dep(buildfolder/dep);evidence=br['dependency_evidence'][j['name']];need(paths==set(evidence),'actual-MD-dependency-map-exact');need(all(known.get(p)==d for p,d in evidence.items()),'MD-not-in-guarded-closure')
    if j.get('excluded_header_depfile'):need(not any(Path(p).name in ['sqrt_keypoint_vio.h','collector.h','residual_collector.h']for p in paths),'cached-unit14-changed-header')
   need(not any(v in ['-ffast-math','-Ofast','-O2','-O3']for v in argv),'unchanged-O1-math-flags')
   for v in argv:
    if v.endswith(('.o','.a')):
     if v in known:need(self.sha(v)==known[v],'link-input-drift')
     else:need(Path(v).parent==buildfolder,'undeclared-external-link-object');self.sha(v)
  basecmd=br['steps']['baseline-exact-link']['command']
  for label in LABELS:
   cmd=br['steps'][label+'-link']['command'];need(len(cmd)==len(basecmd),'link-command-width')
   for a,b in zip(basecmd,cmd):
    if a!=b:need(a.endswith('.o')and b.endswith('.o')or a.endswith('/baseline/reactor.wasm')and b.endswith('/'+label+'/reactor.wasm'),'only-declared-object-output-link-delta')
   need({Path(v).name for v in cmd if re.search(r'/unit-[0-9]+\.o$',v)}=={'unit-'+str(i)+'.o'for i in range(1,15)},'all-fourteen-unaffected-objects')
  step(br['steps']['sdk-verify'],bp['sdk_verify_cap_s'],bp['sdk_command'])
  sdk=json.loads((buildfolder/'sdk-verify.txt').read_text());need(sdk['matched_completed_kernel_tool']is True and sdk['tool']['regular_files_verified']==12158,'actual-whole-SDK-verification');need(sdk['tool']['compiler_sha256']==known[aliases[next(p for p in aliases if p.endswith('clang++'))]],'SDK-compiler-identity')
  reuse=[('estimator-reuse','estimator','wasm-estimator',bp['reuse_estimator']),*[(x['stage']+'-reuse',x['stage'],x['basename'],x)for x in bp['reuse_bridges']+bp['reuse_wrappers']]]
  for name,origin_name,basename,x in reuse:
   prior=self.load(x['receipt']);s=prior['steps'][origin_name];step(s,540 if origin_name=='estimator'else 300,x['original_compiler_command']);need(prior['source_unchanged']is True and prior['remaining_owned']==[],'reused-partial-origin-guards')
   for k in ['object','depfile']:self.pin(x[k]);need(self.sha(buildfolder/(basename+('.o'if k=='object'else'.d')))==x[k]['sha256'],'copied-reused-file-identity')
   need(self.dep(x['depfile']['path'])==set(x['dependency_sha256'])and br['dependency_evidence'][name]==x['dependency_sha256'],'reused-complete-MD-map')
   need(all(known.get(p)==d for p,d in x['dependency_sha256'].items()),'reused-input-not-current-closure')
   prior_guard(prior,known,self.historical[x['receipt']['sha256']],x['dependency_sha256'])
   need(br['steps'][name]['original_compiler_command']==x['original_compiler_command']and br['steps'][name]['status']=='passed','reused-stage-lineage')
   cmd=x['original_compiler_command'];need(cmd[cmd.index('-o')+1]==x['object']['path']and cmd[cmd.index('-MF')+1]==x['depfile']['path']and '-MD'in cmd,'actual-compiled-MD-command')
  need(len(bp['cached_exclusions'])==13,'thirteen-original-unaffected-closures')
  for p in bp['cached_exclusions']:
   self.pin(p);need(not any(Path(v).name in ['sqrt_keypoint_vio.h','collector.h','residual_collector.h']for v in self.dep(p['path'])),'unaffected-object-sees-changed-header')
  need(self.sha(buildfolder/'baseline/reactor.wasm')==bp['baseline_module']['sha256']==rp['baselineModule']['sha256'],'original-eb74-relink-bytes')
  need(self.sha(buildfolder/'tracking240/reactor.wasm')==bp['reuse_wrappers'][0]['module']['sha256'],'240-relink-bytes')
  self.source_math(bp,rp);self.original_headers(bp)
  need(guard['status']=='completed-resource-guarded-replay'and guard['passed']is True and guard['exit_code']==0 and guard['remaining_owned']==[]and guard['inner_group_absent']is True and guard['inner_receipt_sha256']==h['replay_receipt']['sha256']and guard['source_before_verified']is True and guard['source_after_verified']is True,'actual-resource-supervisor')
  need(guard['elapsed_s']<600 and guard['post_publication_checkpoint_s']<600,'resource-cap')
  controls=rr['actual_controls'];need(controls['passed']is True and controls['status']=='passed'and len(controls['tests'])==9 and all(t['passed']is True for t in controls['tests']),'all-nine-actual-controls')
  need(h['authored_empty_control_emissions_separate']==rp['expected_authored_control_emissions']==6 and h['actual_lifecycle_groups']==9,'separate-authored-denominators')
  for o in h['outputs']:self.pin(o)
  folder=Path(h['replay_receipt']['path']).parent;need(self.load(next(o for o in h['outputs']if o['path']==str(folder/'actual-controls.json')))==controls,'actual-controls-file-exact')
  step(rr['steps']['actual-controls'],45)
  profiles={}
  for label,c in rp['cases'].items():
   step(rr['steps'][label],225);report=rr['steps'][label]['summary'];complete(report);need(json.loads((folder/label/'report.json').read_bytes())==report,'report-receipt-exact')
   self.pin(c['module']);need(c['module']==br['artifacts'][label]==h['modules'][label],'module-three-way-identity')
   tpath=folder/label/'actual-creation-admission.json';t=json.loads(tpath.read_bytes());reg=creation(t,c,rp,label);need(report['retirement']['registration']==reg,'actual-creation-retirement-scope')
   raw=folder/label/'raw.jsonl';tape=folder/label/'actual-abi-tape.jsonl';need(self.sha(tape)==report['tape']['sha256']and tape.stat().st_size==report['tape']['bytes']and report['tape']['callCount']==7190,'actual-full-terminal-tape')
   cal=json.loads(Path(c['calibration']['path']).read_bytes());need(cal['value0']['resolution']==[[240,240]if label=='tracking240'else[480,480]],'actual-calibration-resolution')
   profiles[label]={'artifact_sha256':c['module']['sha256'],'host_sha256':rp['host']['sha256'],'producer_source_sha256':rp['producerSourceSha256'],'prepared_source_proof_sha256':rp['prepared_source_proof']['sha256'],'calibration_sha256':c['calibration']['sha256'],'config_sha256':c['config']['sha256'],'image_processing_identity':c['processing_identity'],'creation_evidence_sha256':self.sha(tpath),'raw_sha256':self.sha(raw),'actual_tape_sha256':self.sha(tape),'source_clock':reg['source_clock'],'clock_epoch':reg['clock_epoch'],'frame_epoch':reg['frame_epoch'],'camera_resolutions':cal['value0']['resolution']}
  return {'schema':'walkthu-basalt-trial-continuity-compiled-closure-review-v1','status':'passed-current-byte-closure','build_receipt_sha256':h['build_receipt']['sha256'],'replay_receipt_sha256':h['replay_receipt']['sha256'],'actual_build_passed':True,'actual_replay_passed':True,'all_dependencies_current':True,'baseline_byte_exact':True,'all1202_numerical_outputs_exact':True,'remaining_owned_count':0,'profiles':profiles,'source_maps':{'build':len(known),'replay':len(expected)},'parity_scope':'verified sealed actual1202 comparison reports and their exact current input/output/tape/source identities; no independent row parse or numerical recomputation','raw_and_tapes_hashed_only':True,'prepared_source_proof_is_lineage_only':True,'prefix202_consumer_checks_executed':False,'GT_read':False,'estimator_executed':False,'hardware_qualified':False,'physical_accuracy':None,'source_math_reverse_verified':True,'historical_orchestration_revisions':self.historical,'final_source_map_exclusions':[]}
 def source_math(self,bp,rp):
  port=Path(bp['prepared']);proof=self.load(rp['prepared_source_proof']);pattern=r'\n// BEGIN WALKTHU CONTINUITY ADDITION\n.*?// END WALKTHU CONTINUITY ADDITION\n'
  for name,expected,n in [('sqrt_keypoint_vio.cpp',proof['original_sha256'],8),('reactor.cpp',proof['wrapper']['original_sha256'],5)]:
   text=(port/name).read_text();text,count=re.subn(pattern,'',text,flags=re.S);need(count==n,'exact-addition-block-count')
   if name=='reactor.cpp':
    for newer,older in [('    return reply("created", 0, Json{{"handle", current->handle}, {"continuity_registration",continuity_registration}});','    return reply("created", 0, Json{{"handle", current->handle}});'),('    current.reset(); return reply("destroyed", 0, Json{{"continuity_retirement",continuity_retirement}});','    current.reset(); return reply("destroyed", 0);')]:need(text.count(newer)==1,'exact-sidecar-return');text=text.replace(newer,older)
   need(hashlib.sha256(text.encode()).hexdigest()==expected,'reverse-whole-numerical-source')
  header=(port/'include/basalt/vi_estimator/sqrt_keypoint_vio.h').read_text();added='    uint64_t continuity_generation = 0; // Source-owned lifetime, never caller input.\n';need(header.count(added)==1 and hashlib.sha256(header.replace(added,'').encode()).hexdigest()==proof['worker_header_original_sha256'],'reverse-worker-only-generation')
  for name,e in proof['wrapper']['helpers'].items():
   p=port/name;need(self.sha(p)==e['prepared_sha256']and self.sha(e['source'])==e['original_sha256'],'prepared-helper-exact')
   text=p.read_text()
   if e['accessor_only_addition']:
    addition='  uint64_t registeredEpoch(const void* owner) {\n    std::lock_guard<std::mutex> lock(mutex_);\n    const auto found=owners_.find(owner); return found==owners_.end()?0:found->second.'+('local_epoch'if name=='collector.h'else'epoch')+';\n  }\n';need(text.count(addition)==1,'accessor-addition-exact');text=text.replace(addition,'')
   need(hashlib.sha256(text.encode()).hexdigest()==e['original_sha256'],'reverse-helper-original')
  source_freeze=next(p for p in bp['sources']if p['path'].endswith('/continuity/source-freeze.json'));need(source_freeze['sha256']==rp['producerSourceSha256'],'actual-producer-source-identity')

 def original_headers(self,bp):
  base=Path('/workspace/scratch/basalt-runtime-external');commit='0f3b2b52c807f70ff4e2973ce253c73329eea7bc'
  rows=subprocess.run(['/usr/bin/git','--no-replace-objects','-C',str(base/'source'),'ls-tree','-rz',commit,'include'],check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=5).stdout
  need(len(rows)<512*1024,'git-header-list-bound');n=0
  for line in rows.split(b'\0'):
   if not line:continue
   descriptor,name=line.split(b'\t',1);mode,kind,oid=descriptor.split();need(kind==b'blob'and mode in [b'100644',b'100755'],'original-git-header-object');p=base/'source'/name.decode();data=p.read_bytes();need(hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==oid.decode(),'original-Git-header-bytes');n+=1
  need(n==58,'all-original58headers')
  for spec,label,root,prefix,count in zip(bp['original_header_closure']['cached_archives'],['eigen','fmt'],['eigen-5.0.1','fmt-11.1.4'],['Eigen/','include/'],[408,14]):
   need(self.sha(spec['path'])==spec['sha256'],'original-archive-identity');found=0;total=0
   with tarfile.open(spec['path'],'r:gz')as tar:
    for member in tar:
     if not member.name.startswith(root+'/'+prefix)or not member.isfile():continue
     need(member.size<=1024**2,'bounded-original-archive-member');data=tar.extractfile(member).read();total+=len(data);need(total<=32*1024**2,'original-header-byte-bound');p=base/'deps'/(label+'-extracted')/member.name;need(not p.is_symlink()and p.read_bytes()==data,'original-archive-header-bytes');found+=1
   need(found==count==spec['headers']and total==spec['header_bytes'],'all-original-archive-header-counts')

def main():
 import sys
 start=time.monotonic();plan_path=Path(sys.argv[1]);digest=sys.argv[2];output=Path(sys.argv[3]);need(hashlib.sha256(plan_path.read_bytes()).hexdigest()==digest,'review-plan-pin');plan=json.loads(plan_path.read_bytes());r=Reviewer(start+120,plan['inheritedKnownAliases'],plan['historicalOrchestrationRevisions'])
 for p in plan['sources']+plan['metadata']:r.pin(p)
 result=r.run(plan['handoff']);initial=dict(r.inventory);r.seen={}
 for p,pin in initial.items():r.pin({'path':p,**pin})
 need(hashlib.sha256(plan_path.read_bytes()).hexdigest()==digest,'review-plan-post');result.update(review_plan_sha256=digest,verified_unique_current_files=len(initial),bytes_hashed_including_postcheck=r.bytes_hashed,elapsed_seconds=time.monotonic()-start)
 need(result['elapsed_seconds']<=120,'actual-review120-cap');need(not output.exists(),'fresh-review-output');output.write_text(json.dumps(result,indent=2)+'\n');output.with_name('current-inventory.json').write_text(json.dumps(initial,indent=2)+'\n');print(json.dumps({'status':result['status'],'profiles':list(result['profiles']),'files':len(initial),'elapsed_seconds':result['elapsed_seconds'],'review_sha256':hashlib.sha256(output.read_bytes()).hexdigest()}))
if __name__=='__main__':main()
