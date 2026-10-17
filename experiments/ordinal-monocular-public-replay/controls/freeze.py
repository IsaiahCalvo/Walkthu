"""Controls source freeze. Reuse wheel RECORD/old binary metadata, no imports or binary body reads."""
import base64,csv,hashlib,json,pathlib
H=pathlib.Path(__file__).resolve().parents[1];C=H/'controls';ROOT=pathlib.Path('/workspace/scratch/indoor-runtime')
sha=lambda b:hashlib.sha256(b).hexdigest();pins={}
def pin(p):
 p=pathlib.Path(p);b=p.read_bytes();pins[str(p)]={'realpath':str(p.resolve()),'bytes':len(b),'sha256':sha(b)}
base=json.loads((H/'plan.json').read_text())
for item in base['source_inputs']:
 p=pathlib.Path(item['path']);pin(p)
for p in [H/'plan.json',C/'command.py',C/'derivation.test.py',C/'README.md',C/'freeze.py']:pin(p)
runner=ROOT/'apps/mobile/modules/walkthu-native-basalt/android/v2-check/run.py'
for p in [runner,runner.parent/'verification.py']:pin(p)
meta_path=ROOT/'experiments/ordinal-monocular-opencv-comparison/plan.json';meta=json.loads(meta_path.read_text());pin(meta_path)
for item in [base['tools']['node'],base['tools']['python']]:
 p=pathlib.Path(item['path']);assert p.stat().st_size==item['bytes']and str(p.resolve())==item['realpath'];pins[str(p)]={k:item[k]for k in ['bytes','realpath','sha256']}
site=pathlib.Path('/workspace/scratch/rgbd-odometry-venv/lib/python3.12/site-packages');record=site/'numpy-2.2.6.dist-info/RECORD';pin(record)
wheel_sources=wheel_native=0
for name,hash_field,size in csv.reader(record.read_text().splitlines()):
 p=site/name;parts=pathlib.PurePosixPath(name).parts
 runtime_source=name.startswith('numpy/')and name.endswith('.py')and'tests'not in parts
 runtime_native=(name.startswith('numpy/')or name.startswith('numpy.libs/'))and'.so'in p.name
 license_meta=name in ['numpy-2.2.6.dist-info/LICENSE.txt','numpy-2.2.6.dist-info/METADATA','numpy-2.2.6.dist-info/WHEEL']
 if not(runtime_source or runtime_native or license_meta):continue
 assert hash_field.startswith('sha256=')and size.isdigit(),'wheel-file-identity'
 assert p.is_file()and p.stat().st_size==int(size),'wheel-cached-metadata'
 digest=base64.urlsafe_b64decode(hash_field.split('=',1)[1]+'='*(-len(hash_field.split('=',1)[1])%4)).hex()
 pins[str(p)]={'realpath':str(p.resolve()),'bytes':int(size),'sha256':digest}
 wheel_sources+=runtime_source;wheel_native+=runtime_native
# Selected historical native hashes must independently agree with the installed wheel record.
selected=meta['cachedRuntime']['selected_runtime_files']
for path,item in selected.items():
 if '/numpy' in path:
  assert pins[path]['bytes']==item['bytes']and pins[path]['sha256']==item['sha256'],'prior-runtime-wheel-agreement'
P=base['tools']['python']['path'];N=base['tools']['node']['path'];command=C/'command.py'
plan={'schema':'walkthu-ordinal-public-controls-plan/v1','receipt_schema':'walkthu-ordinal-public-thirteen-authored-controls/v1','status':'source-only-awaiting-root-lease','cpu':1,'whole_cap_s':120,'work_cap_s':100,'owned_rss_bytes':268435456,'physical_estimate_bytes':268435456,'output_cap_bytes':8388608,'module_root':str(H),'build_config_fields':[],'counts':{'adapter':8,'authored_projection':4,'inverse_derivation':1,'total':13},'no_public_camera_csv_images_or_GT_opened':True,'no_vo_pnp_solver_execution':True,'numpy_import_required_projection_only':True,'opencv_import_or_binary_body_hash_required':False,'python_projection_per_process_AS_bytes':2147483648,'AS_is_RSS_or_aggregate_quota':False,'numpy_runtime_scope':{'wheel_python_source_files':wheel_sources,'wheel_native_files':wheel_native,'expected_hashes':'existing installed numpy2.2.6 wheel RECORD; selected native hashes independently agree with prior cached runtime seal; actual pre/post byte verification mandatory','complete_OS_stdlib_DSO_closure_known':False},'commands':[{'label':label,'cap_s':cap,'argv':[P,'-B',str(command),mode]+(['{OUT}']if mode=='counts'else[])}for label,cap,mode in [('derivation1',15,'derivation'),('adapter8',25,'node-adapter'),('projection4',25,'projection'),('exact13counts',10,'counts')]],'runner':str(runner),'independent_outer':'GNU timeout115TERM+5KILL plus Bash time-p; actual tool exit/outer duration retained','inputs':dict(sorted(pins.items()))}
raw=(json.dumps(plan,indent=2,sort_keys=True)+'\n').encode();(C/'plan.json').write_bytes(raw)
print(json.dumps({'plan_sha256':sha(raw),'pins':len(pins),'numpy_source_files':wheel_sources,'numpy_native_files':wheel_native,'actual_controls_total':13,'hash_scope':'source/metadata only; no NumPy/CV import, no image or large binary body read'}))
