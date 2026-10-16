"""MIT. Seal actual generic build and exact public replay sources, no module execution."""
from pathlib import Path
import argparse,hashlib,json
HERE=Path(__file__).resolve().parent
BASE=Path('/tmp/walkthu-basalt-generic-context-external')
BUILD_PLAN=BASE/'build-plan-AS2-bdb98f41.json'
BUILD_PLAN_SHA='e9fc9d3d19022c70fc095554efe563eb3305759addeaa6a9238b38f9e3467fa5'
BUILD=BASE/'build-9f2bdb4e-cb39-4f60-92e0-2cf570ac6851/receipt.json'
BUILD_SHA='adbceeecc30771b2dfcd6f3abe7eaf5378596daa61e8a26637adf9f1104617f9'
OLD=Path('/tmp/walkthu-basalt-solver-health-external/continuity-replay-plan-b892d247.json')
OLD_SHA='698c326c16c7a0487ab1ea906a829f80a48f9f630928b56cfb5dc096c438019d'
REPLAY=OLD.parent/'continuity-replay-b892d247-3aef-478f-a3aa-f0735e9879a6'
REPLAY_SHA='d597d94880652556879154ead9bd670ee3b8a4abf9341787c02d59be2eac0ab4'
NEW_NAMES={'case.mjs','tape.mjs','controls.mjs','plan.py','run.py','README.md','test_metadata.py'}
def sha(p):
 h=hashlib.sha256()
 with Path(p).open('rb')as f:
  for b in iter(lambda:f.read(65536),b''):h.update(b)
 return h.hexdigest()
def need(ok,why):
 if not ok:raise ValueError(why)
def pin(p,allow_alias=False):
 p=Path(p);need(p.is_absolute()and p.is_file()and(not p.is_symlink()or allow_alias),'regular-or-prior-admitted-alias')
 value={'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}
 if p.is_symlink():value['realpath']=str(p.resolve())
 return value
def manifest_union(records):
 result={}
 for item in records:
  name=item['path']
  if name in result:
   old=result[name];need(all(old[k]==item[k]for k in ['path','bytes','sha256']),'conflicting-pinned-alias')
   if 'realpath'in old and 'realpath'in item:need(old['realpath']==item['realpath'],'conflicting-canonical-alias')
   item={**old,**item}
  result[name]=item
 return [result[k]for k in sorted(result)]
def make():
 for p,d in [(BUILD_PLAN,BUILD_PLAN_SHA),(BUILD,BUILD_SHA),(OLD,OLD_SHA),(REPLAY/'receipt.json',REPLAY_SHA)]:need(sha(p)==d,'exact-actual-evidence')
 b=json.loads(BUILD_PLAN.read_text());r=json.loads(BUILD.read_text());old=json.loads(OLD.read_text());replay=json.loads((REPLAY/'receipt.json').read_text())
 need(r['status']=='completed-generic-context-artifact-build'and r['passed']and r['source_unchanged']and r['remaining_owned']==[]and r['baseline_byte_exact'],'actual-successful-generic-build')
 need(r['plan_sha256']==BUILD_PLAN_SHA and r['source_before']==r['source_after']==b['known_sha256'],'whole-compiled-source-map')
 need(r['dependency_evidence']['preflight']==r['dependency_evidence']['actual-compile']and len(r['dependency_evidence']['preflight'])==1103,'actual-preflight-MD-equality')
 need(all(s['status']=='passed'and s['remaining_owned']==[]and s['group_absent']for s in r['stages'].values()),'actual-build-stage-cleanup')
 need(replay['passed']and replay['remaining_owned']==[]and replay['source_unchanged'],'actual-reference-replay')
 closure=[]
 for name,digest in sorted(b['known_sha256'].items()):
  record=pin(name,allow_alias=name in b['alias_realpaths']);need(record['sha256']==digest,'entire-compiled-input-current-bytes');closure.append(record)
 for alias,target in b['alias_realpaths'].items():need(str(Path(alias).resolve())==target,'compiled-path-alias')
 # No old input is excluded. Only the individually named new qualification
 # orchestration is added after the completed build; none is a C++ include.
 need({p.name for p in HERE.iterdir()}==NEW_NAMES,'exact-new-orchestration-file-set')
 before=set(b['generic_root_file_set']);current={str(p)for p in HERE.parent.rglob('*')if p.is_file()}
 additions={str(HERE/name)for name in NEW_NAMES}
 need(current==before|additions,'no-unlisted-postbuild-generic-file')
 records=closure+[pin(HERE/name)for name in sorted(NEW_NAMES)]
 for p in [BUILD_PLAN,BUILD,OLD,REPLAY/'receipt.json',HERE.parents[1]/'basalt-solver-health/trace.mjs',HERE.parents[1]/'basalt-solver-health/continuity/replay.mjs',HERE.parents[1]/'basalt-solver-health/continuity/resource_watch.py',HERE.parents[1]/'basalt-solver-health/run_trace.py']:
  records.append(pin(p))
 cases={}
 for label in ['tracking240','exploratory480']:
  v=old['cases'][label];cases[label]={k:v[k]for k in ['calibration','config','processing_identity','tape']};cases[label]['reference_raw']=pin(REPLAY/label/'raw.jsonl')
  records.extend(cases[label][k]for k in ['calibration','config','tape','reference_raw'])
 producer=HERE.parents[1]/'basalt-original-native-raster-480/producer.py'
 need(sha(producer)=='7698a220594e49f70b254f1b3712980b8a7fe1a48bc6d4a8e95ceae22c43919f','original-processing-source')
 for relative,digest in [('basalt-original-native-profile/producer.py','afa8cf8a67ca6dadb8285d57e2ad931cfae418d822d8035c31471160a42a48ae'),('jsfeat-device-profiles/producer.py','3bc45421077a5d0f63b0092ac218ab9ab939a24368c1f01bcb36653aa53b9071'),('native-worker-vio/public-observer-check/producer.py','56a227280ac67818274db465886fd7d8f81d481e599dc05a8a70333d9307389b')]:
  item=pin(HERE.parents[1]/relative);need(item['sha256']==digest,'transitive-original-processing-source');records.append(item)
 python=pin(Path('/workspace/scratch/rgbd-odometry-venv/bin/python').resolve());records.append(python)
 records.append(pin(producer));records.extend([r['artifact'],r['host'],old['node'],old['baselineModule']])
 return {'schema':'basalt-generic-context-public-qualification-plan-v1','status':'frozen-before-module-execution','qualification_only':True,'production_registry_admitted':False,'expected_public_emissions':1202,'expected_authored_emissions':6,'cases':cases,'module':r['artifact'],'host':r['host'],'node':old['node'],'python':python,'baseline_module':old['baselineModule'],'build_receipt':pin(BUILD),'build_plan':pin(BUILD_PLAN),'reference_receipt':pin(REPLAY/'receipt.json'),'processing_source':pin(producer),'input_tape_module_sha256':old['sourceModuleSha256'],'input_tape_host_sha256':old['host']['sha256'],'inputs':manifest_union(records),'compiled_alias_realpaths':b['alias_realpaths'],'compiled_input_exclusions':[],'postbuild_orchestration_additions':[pin(HERE/name)for name in sorted(NEW_NAMES)],'whole_s':600,'execution_s':540,'case_s':225,'controls_s':45,'node_heap_mib':512,'output_cap_bytes':512*1024**2,'disk_reserve_bytes':512*1024**2,'conservative_memory_limit_bytes':15*1024**3,'resource_sample_s':.5,'GT_read':False,'new_estimator_queries':1208,'frontend_regeneration':False,'old_strict_verdicts_preserved':True,'provider_revival':False,'expected_outputs':{'per_case':['raw.jsonl','actual-three-file-abi-tape.jsonl','actual-qualification-creation.json','report.json'],'root':['receipt.json','actual-controls.json','metadata-controls.txt','actual-controls.txt','tracking240.txt','exploratory480.txt','resource-samples.jsonl']},'output_hashes':None}
def main():
 c=argparse.ArgumentParser();c.add_argument('--output',type=Path,required=True);a=c.parse_args();need(a.output.is_absolute()and a.output.parent==BASE and not a.output.exists(),'fresh-external-plan');p=make();a.output.write_text(json.dumps(p,indent=2)+'\n');print(json.dumps({'plan_sha256':sha(a.output),'inputs':len(p['inputs']),'module_execution':False}))
if __name__=='__main__':main()
