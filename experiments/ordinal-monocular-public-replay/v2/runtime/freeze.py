"""Runtime owner plan preparation only; no image/binary body reads, imports or computation."""
import base64,csv,hashlib,json,pathlib
R=pathlib.Path(__file__).resolve().parent;H=R.parent;ROOT=pathlib.Path('/workspace/scratch/indoor-runtime');pins={}
sha=lambda b:hashlib.sha256(b).hexdigest()
def pin(p):
 p=pathlib.Path(p);b=p.read_bytes();pins[str(p)]={'realpath':str(p.resolve()),'bytes':len(b),'sha256':sha(b)}
def metadata(item):
 p=pathlib.Path(item['path']);assert p.is_file()and p.stat().st_size==item['bytes'],'available-cached-file';pins[str(p)]={'realpath':str(p.resolve()),'bytes':item['bytes'],'sha256':item['sha256']}
raw=(H/'plan.json').read_bytes();assert sha(raw)=='3171ca770ab00e4aec740c244380e88a539b43050ab9f9416455be7cc4014af9';base=json.loads(raw)
for item in base['source_inputs']:pin(item['path'])
for p in [H/'plan.json',H/'checks/plan.json',R/'owner.py',R/'commands.py',R/'admission.json',R/'README.md',R/'freeze.py',R/'syntax.py',R/'prerequisites/pnp11-completed-proof.json']:pin(p)
for item in base['frames']+[base['camera_csv'],base['calibration']]:metadata(item)
for name in ['node','python','numpy','opencv']:metadata(base['tools'][name])
# Complete installed wheel runtime files (OS/stdlib/system DT_NEEDED outside wheels still unknown).
site=pathlib.Path('/workspace/scratch/rgbd-odometry-venv/lib/python3.12/site-packages');wheel_counts={}
for dist,prefixes in [('numpy-2.2.6.dist-info',('numpy/','numpy.libs/')),('opencv_python_headless-4.12.0.88.dist-info',('cv2/','opencv_python_headless.libs/'))]:
 record=site/dist/'RECORD';pin(record);count=0
 for name,hash_field,size in csv.reader(record.read_text().splitlines()):
  p=site/name;parts=pathlib.PurePosixPath(name).parts
  needed=any(name.startswith(prefix)for prefix in prefixes)and ((name.endswith('.py')and'tests'not in parts)or'.so'in p.name)
  needed=needed or name in [dist+'/LICENSE',dist+'/LICENSE.txt',dist+'/LICENSE-3RD-PARTY.txt',dist+'/METADATA',dist+'/WHEEL']
  if not needed:continue
  assert hash_field.startswith('sha256=')and size.isdigit(),'wheel-hashed-file'
  value=hash_field.split('=',1)[1];digest=base64.urlsafe_b64decode(value+'='*(-len(value)%4)).hex();metadata({'path':str(p),'bytes':int(size),'sha256':digest});count+=1
 wheel_counts[dist]=count
# Bind actual13/11 source/tool facts and genuine independent11 metadata, never reference vectors to engine.
a=json.loads((R/'admission.json').read_text())
for item in a['current_binding_controls'].values():metadata(item)
ref=json.loads(pathlib.Path(a['independent_fixed_map_pnp_11_reference']['path']).read_text())
for item in ref['files'].values():metadata(item)
# Every model/vendor source in the actual reference plan is independently joined by commands.validate.
for p in [ROOT/'apps/mobile/modules/walkthu-native-basalt/android/v2-check/run.py',ROOT/'apps/mobile/modules/walkthu-native-basalt/android/v2-check/verification.py']:pin(p)
plan={'schema':'ordinal-public-v2-actual185-owner-plan/v1','receipt_schema':'ordinal-public-v2-actual185-owned-runtime/v1','status':'source-frozen-root-lease-NULL-no-execution','cpu':1,'whole_cap_s':180,'work_cap_s':150,'owned_rss_bytes':536870912,'physical_estimate_bytes':536870912,'output_cap_bytes':16777216,'module_root':str(H),'build_config_fields':[],'commands':[{'label':'entrySyntax5','cap_s':15,'argv':[base['python'],'-B',str(R/'syntax.py'),'{OUT}']}]+[{'label':label,'cap_s':cap,'argv':[base['python'],'-B',str(R/'commands.py'),mode,'{OUT}']}for label,cap,mode in [('prerequisites',15,'admission'),('public185',105,'replay'),('actual185counts',10,'denominators')]],'fixed_cases':base['cases'],'transactions':185,'unchanged_base_plan_sha256':sha(raw),'resource_scope':'512MiB forecast/sample cap, not OS quota; Node192MiB oldspace + serial Python producer; all3OOM0/stats wrapper;15GiB/.5/tmp512/workspace128','output_scope':'16MiBtotal fits generic auditedowner; stricter than old32MiBprospective research ceiling;185*64KiBrow <12MiB plus bounded metadata, percase8MiB unchanged','cache_tools_scope':{'wheel_runtime_files':wheel_counts,'large_expected_hashes_reused_metadata':True,'actual_prepostfinal_hash_required':True,'complete_OS_stdlib_or_system_DSO_attestation':False},'current_binding_controls':a['current_binding_controls'],'independent_reference':a['independent_fixed_map_pnp_11_reference'],'root_execution_lease':None,'inputs':dict(sorted(pins.items()))}
raw=(json.dumps(plan,indent=2,sort_keys=True)+'\n').encode();(R/'plan.json').write_bytes(raw)
print(json.dumps({'runtime_plan_sha256':sha(raw),'source_and_tool_and_image_pins':len(pins),'wheel_runtime_files':wheel_counts,'source_images':121,'actual_runtime_executed':False,'root_lease':None}))
