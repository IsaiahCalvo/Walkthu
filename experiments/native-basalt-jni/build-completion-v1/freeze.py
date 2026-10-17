"""MIT. Source-only freeze of already compiled/link metadata, no subprocess or execution."""
import hashlib,json,shlex
from pathlib import Path
H=Path(__file__).resolve().parent;F=H.parent/'full-build';OLD=Path('/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1');DEP=Path('/workspace/scratch/native-basalt-jni-external/gnu-dependency-completion-v1/receipt.json')
def pin(p):
 p=Path(p);h=hashlib.sha256()
 with p.open('rb')as f:
  for b in iter(lambda:f.read(1024**2),b''):h.update(b)
 return {'bytes':p.stat().st_size,'sha256':h.hexdigest(),'realpath':str(p.resolve())}
def ref(p):return {'path':str(p),'sha256':pin(p)['sha256']}
full=json.loads((F/'plan.json').read_bytes());stage=json.loads((F/'host-build-plan.json').read_bytes());r=json.loads((OLD/'receipt.json').read_bytes());dep=json.loads(DEP.read_bytes())
assert ref(F/'plan.json')['sha256']=='f3fa55029368a713337d92d571bab380a8824da5961853ee1676e5741e7c11bb'
assert ref(OLD/'receipt.json')['sha256']=='c8badbf59fe3cd7d7c865e87580dbbc3cd53ae7985e7f248ba72f0289a48b898'
assert ref(DEP)['sha256']=='5745c96c236c684887bb1b3eed3780bdc5a9a6d1d83b32472999febca52b770a'
host=OLD/'host';links={}
for line in (OLD/'host-link.map').read_text().splitlines():
 if line.startswith('LOAD '):
  raw=Path(line[5:].strip());p=(raw if raw.is_absolute()else host/raw).resolve();links[str(p)]=pin(p)
known={str(Path(k).resolve())for m in [full['source'],full['candidate_source_tool_platform_closure']]for k in m};new={p:v for p,v in links.items()if p not in known and not p.startswith(str(host/'CMakeFiles/walkthu_basalt_host.dir')+'/')}
assert list(new)==['/usr/lib/x86_64-linux-gnu/libpthread.a'] and len(links)==40
assert new['/usr/lib/x86_64-linux-gnu/libpthread.a']['sha256']=='f0a17a43c74d2fe5474fa2fd29c8f14799e777d7d75a2cc4d11c20a6e7b161c5'
entries=json.loads((host/'compile_commands.json').read_bytes());assert len(entries)==22
objects=[]
for ent in entries:
 argv=ent.get('arguments')or shlex.split(ent['command']);p=Path(argv[argv.index('-o')+1]);objects.append((p if p.is_absolute()else Path(ent['directory'])/p).resolve())
assert len(set(objects))==22
observation=H/'original-tool-observation.json';observation.write_text(json.dumps({'provenance':'Agent serialization of actual tool session47541 terminal stdout and actualexit1, not runner-created or byte-exact stream','actual_exit_code':1,'receipt_sha256':ref(OLD/'receipt.json')['sha256'],'terminal_status':'failed','post_publication_s_lower_bound':317.65262388202245,'cumulative_post_publication_s_lower_bound':373.6626251670241,'GNU_time_real_s_rounded':317.77,'conservative_attempt_charge_s':317.780,'prior_dependency_charge_s':56.010,'prior_cumulative_charge_s':373.790},indent=2)+'\n')
files=[H/'complete.py',H/'freeze.py',H/'README.md',observation,F/'plan.json',F/'host-build-plan.json',OLD/'receipt.json',DEP,OLD/'host-link.map',host/'compile_commands.json',host/'build.ninja',host/'walkthu_basalt_host',OLD/'configure.log',OLD/'build.log',*[Path(v['depfile'])for v in r['actual_compiler_depfiles'].values()],*objects,Path('/tmp/walkthu-native-gnu-full-build-admission-v1.json')]
fixed={str(p):pin(p)for p in files};fixed.update(links)
argv=[v.replace('@OUT@',str(OLD))for v in full['commands']['host_inspect']]
plan={'schema':'walkthu-native-basalt-build-completion-plan/v1','released':False,'parent_plan':ref(F/'plan.json'),'original_build_plan':ref(F/'host-build-plan.json'),'original_receipt':ref(OLD/'receipt.json'),'dependency_receipt':ref(DEP),'original_tool_observation':ref(observation),'original_error':r['error'],'prior_cumulative_charge_s':373.790,'whole_cap_s':120,'work_cap_s':110,'forecast_additional_bytes':512*1024**2,'fixed_inputs':fixed,'actual_link_inputs':links,'new_link_candidates':new,'existing_host':str(host),'link_map':str(OLD/'host-link.map'),'elf_path':str(host/'walkthu_basalt_host'),'elf':pin(host/'walkthu_basalt_host'),'inspection_argv':argv,'reaper':stage['reaper'],'original_group_ids':[v['pgid']for v in r['final_groups']],'compiler_reruns':0,'linker_reruns':0,'actual_compiler_objects_bound':len(objects),'actual_depfiles_bound':22,'actual_header_count':len(dep['measured_header_closure']),'output':'/workspace/scratch/native-basalt-jni-external/gnu-build-completion-v1'}
assert plan['elf']['sha256']=='f932aa71d3d383dc072816e5e0abf55b1a9cdc27b107faf0e4adb1f15031b0cc'
(H/'plan.json').write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'plan_sha256':pin(H/'plan.json')['sha256'],'link_inputs':len(links),'new_link_candidates':new,'objects':22,'headers':896,'released':False}))
