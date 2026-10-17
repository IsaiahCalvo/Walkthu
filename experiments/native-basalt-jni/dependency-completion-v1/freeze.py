"""MIT. Source-only freeze of saved depfile metadata; no subprocess, preprocessing or estimator."""
import hashlib,json,shlex
from pathlib import Path
H=Path(__file__).resolve().parent
OLD=Path('/workspace/scratch/native-basalt-jni-external/gnu-dependencies-v1')
FULL=H.parent/'full-build'
def pin(path):
 p=Path(path);h=hashlib.sha256()
 with p.open('rb') as f:
  for b in iter(lambda:f.read(1024**2),b''):h.update(b)
 return {'bytes':p.stat().st_size,'sha256':h.hexdigest(),'realpath':str(p.resolve())}
def ref(path):return {'path':str(path),'sha256':pin(path)['sha256']}
parent=json.loads((FULL/'plan.json').read_bytes());stage=json.loads((FULL/'dependency-plan.json').read_bytes());old=json.loads((OLD/'receipt.json').read_bytes())
assert pin(FULL/'plan.json')['sha256']=='f3fa55029368a713337d92d571bab380a8824da5961853ee1676e5741e7c11bb'
assert pin(FULL/'dependency-plan.json')['sha256']=='cd367f4cbe8d0a47eb3e40951832474e877c62f8748ec3eee7bcff768ef15a37'
assert pin(OLD/'receipt.json')['sha256']=='c3f3f8a74bbc858a221e7ff52b8ed9ce361d6ed5a84794818805b005eb5788d8'
inputs={p:pin(p) for p in sorted(H.iterdir()) if p.name in ['complete.py','freeze.py','README.md']}
inputs.update({str(p):pin(p) for p in [FULL/'plan.json',FULL/'dependency-plan.json',OLD/'receipt.json',*(OLD/(p['name']+'.log') for p in old['phases']),*(OLD/('unit-'+str(i)+'.d') for i in range(22))]})
observation=H/'original-tool-observation.json'
observation.write_text(json.dumps({'provenance':'Agent serialization of actual exec session53690 final stdout and actual tool exit, not runner-produced or byte-exact stdout','actual_exit_code':1,'receipt_sha256':pin(OLD/'receipt.json')['sha256'],'terminal_status':'failed','terminal_post_publication_s_lower_bound':30.780200106994016,'terminal_cumulative_post_publication_s_lower_bound':30.78020167199429,'shell_outer_wall_s_rounded':30.889,'conservative_charged_wall_s':30.890},indent=2)+'\n')
inputs[str(observation)]=pin(observation)
union=set()
for i,j in enumerate(stage['commands']):
 body=(OLD/('unit-'+str(i)+'.d')).read_text().replace('\\\n',' ')
 union.update(str((Path(v) if Path(v).is_absolute() else Path(j['cwd'])/v).resolve()) for v in shlex.split(body.split(':',1)[1]))
assert len(union)==896
known={str(Path(k).resolve()) for m in [parent['source'],parent['candidate_source_tool_platform_closure']] for k in m}
new=sorted(union-known);uapi=sorted(p for p in new if p.startswith('/usr/lib/linux/uapi/'))
assert len(new)==22 and len(uapi)==5
licenses=[]
for p in uapi:
 alias=Path('/usr/include/x86_64-linux-gnu/asm')/Path(p).name
 assert alias.is_symlink() and str(alias.resolve())==p
 licenses.append({'canonical':p,'alias':str(alias),'link_target':str(alias.readlink()),'leading_source_lines':Path(p).read_text().splitlines()[:3]})
for p in [Path('/usr/include/asm-generic/errno.h'),Path('/usr/include/asm-generic/types.h'),Path('/usr/share/doc/linux-libc-dev/copyright')]:
 if p.is_file():inputs[str(p)]=pin(p)
plan={'schema':'walkthu-native-basalt-dependency-completion-plan/v1','released':False,'stage':'gnu-dependency-metadata-completion','parent_plan':ref(FULL/'plan.json'),'original_stage_plan':ref(FULL/'dependency-plan.json'),'original_receipt':ref(OLD/'receipt.json'),'original_tool_observation':ref(observation),'original_error':old['error'],'prior_charged_wall_s':30.890,'whole_cap_s':120,'work_cap_s':110,'forecast_additional_bytes':256*1024**2,'fixed_inputs':{str(k):v for k,v in inputs.items()},'measured_header_closure':{p:pin(p) for p in sorted(union)},'new_header_candidates':new,'license_record':{'scope':'Linux UAPI forwarding/header use, not all closure BSD3; SPDX on actual headers as quoted, errno/types forwarding have no leading SPDX','uapi':licenses,'included_generic_headers_and_packaging_license_pinned':True},'original_group_ids':[p['pid'] for p in old['phases']],'commands_launched':0,'parent_owned_source_count':len(parent['source']),'parent_candidate_pin_count':len(parent['candidate_source_tool_platform_closure']),'completion_output':'/workspace/scratch/native-basalt-jni-external/gnu-dependency-completion-v1','command_template':[parent['python'],'-B',str(H/'complete.py'),'--plan',str(H/'plan.json'),'--plan-sha256','<this-file-SHA256>','--admission','<root-admission>','--admission-sha256','<root-admission-SHA256>','--output','/workspace/scratch/native-basalt-jni-external/gnu-dependency-completion-v1']}
(H/'plan.json').write_text(json.dumps(plan,indent=2)+'\n')
print(json.dumps({'plan_sha256':pin(H/'plan.json')['sha256'],'headers':len(union),'new':len(new),'uapi':len(uapi),'old_source_count':len(parent['source']),'old_candidate_count':len(parent['candidate_source_tool_platform_closure']),'released':False}))
