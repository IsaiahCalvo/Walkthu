"""MIT. Fixed current/API source transition + unchanged budget control, no SDK."""
import hashlib,json,pathlib,sys
HERE=pathlib.Path(__file__).resolve().parent;ROOT=pathlib.Path('/workspace/scratch/indoor-runtime')
H=ROOT/'experiments/native-basalt-android-smoke/v2-direct/model-directory-rebuild'
API=ROOT/'experiments/native-basalt-model-directory/results/actual-cached-Android36-API-v1'
def item(p):return {'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
publication=API/'publication.json'
if item(publication)['sha256']!='d148edb1e1ead47245feca110f787e03aabd00986c6b1d5e85ea7eb295e2cd46':raise ValueError('actual-API-publication')
files=[HERE/n for n in ['api_source_paths.py','bind-current.py','test_binding_paths.py','freeze-binding.py','run-binding.py']]
for name in ['bind_candidate.py','build_guards.py','controls.py']:files.append(H/name)
for name,v in json.loads(publication.read_text())['files'].items():
 p=API/name;current=item(p)
 if current['bytes']!=v['bytes']or current['sha256']!=v['sha256']:raise ValueError('actual-API-evidence-held')
 files.append(p)
tested=json.loads((API/'actual-class-source-pins.json').read_text())['tested_production_source_closure']
old='/workspace/scratch/native-basalt-model-directory/apps/mobile/modules/walkthu-native-basalt/'
for path,v in tested.items():
 if not path.startswith(old):raise ValueError('fixed-old-root')
 p=ROOT/'apps/mobile/modules/walkthu-native-basalt'/path[len(old):];cur=item(p)
 if cur['bytes']!=v['bytes']or cur['sha256']!=v['sha256']:raise ValueError('current-actual-tested-source-body')
 files.append(p)
python=pathlib.Path(sys.executable).resolve();files.append(python)
plan={'schema':'walkthu-full-vio-current-API-path-binding-controls/v1','JSON_is_execution_authorization':False,
 'python':str(python),'argv':[str(python),'-B','-m','unittest','discover','-s',str(HERE),'-p','test_binding_paths.py','-v'],
 'pins':{str(p):item(p)for p in sorted(set(files))},'controls':8,'actual_identical_API_tested_sources':23,
 'limits':{'whole_seconds':60,'work_seconds':50,'cpu':[2],'own_bytes':512*1024**2,'other_bytes':1024**3,'unallocated_shared_floor_bytes':1024**3,'strict_shared_bytes':15*1024**3},
 'scope':'Exact source path transition and original complete-Bash budget control only. No SDK tool/compiler/guest/native/fullVIO numerical or GT execution.',
 'full_OS_stdlib_DSO_attestation':False}
p=HERE/'binding-plan.json';p.write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'pins':len(plan['pins']),'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'source_only':True}))
