"""MIT. Freeze exact current metadata-preparation commands; no tool/native runs."""
import hashlib,json,pathlib,sys,uuid
HERE=pathlib.Path(__file__).resolve().parent;ROOT=pathlib.Path('/workspace/scratch/indoor-runtime')
P=ROOT/'experiments/native-basalt-android-smoke/v2-direct/model-directory-rebuild/preparation-proposal.json'
proposal=json.loads(P.read_bytes());out=pathlib.Path('/tmp')/('walkthu-full-vio-package-prep-'+uuid.uuid4().hex)
steps=proposal['future_steps'];commands=[]
for step in steps:
 argv=step['argv'][:];argv[0]=str(pathlib.Path(sys.executable).resolve())
 for i,v in enumerate(argv):
  if not isinstance(v,str):continue
  v=v.replace('/workspace/scratch/native-basalt-model-directory/',str(ROOT)+'/')
  v=v.replace('/tmp/walkthu-native-basalt-async/',str(ROOT)+'/')
  v=v.replace('/workspace/scratch/indoor-native-basalt-v2-bridge/',str(ROOT)+'/')
  v=v.replace('/workspace/scratch/indoor-generic-cloud-selftest/',str(ROOT)+'/')
  if v.endswith('/model-directory-rebuild/bind_candidate.py'):v=str(HERE/'bind-current.py')
  if v=='<independently-observed-new-base-SHA>':v='@BASE_SHA@'
  if v=='<independently-observed-new-dual-SHA>':v='@DUAL_SHA@'
  if v.startswith('/workspace/scratch/native-basalt-model-directory-external/package-preparation-'):
   v=str(out/pathlib.Path(v).name)
  argv[i]=v
 commands.append({'label':step['label'],'argv':argv})
files=[pathlib.Path(sys.executable).resolve(),P,HERE/'prepare-plan.py',HERE/'run-preparation.py',HERE/'bind-current.py',HERE/'api_source_paths.py']
for command in commands:files.append(pathlib.Path(next(v for v in command['argv'][1:]if v.endswith('.py'))))
files += [ROOT/'apps/mobile/modules/walkthu-native-basalt/api-check/owner-v2-core-remaining-plan.json',ROOT/'experiments/native-basalt-model-directory/results/actual-cached-Android36-API-v1/publication.json']
def item(p):return {'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
plan={'schema':'walkthu-full-vio-current-package-metadata-preparation/v1','JSON_is_execution_authorization':False,'output':str(out),'commands':commands,
 'pins':{str(p):item(p)for p in sorted(set(files))},'bounds':{'whole_seconds':60,'own_bytes':256*1024**2,'other_bytes':1024**3,'shared_floor_bytes':1024**3,'strict_shared_bytes':15*1024**3,'cpu':[2],'output_bytes':2*1024**2},
 'scope':'Source/hash preparation only. Exact cached tools/artifacts/public8/notice bodies are read by existing pure preparers, no SDK tool/compiler/guest/native execution. Old receipts/APK unchanged. Each next SHA is independently supplied after observing prior new file.',
 'old_metadata_unique_expected_bytes':proposal['existing_old_input_metadata_unique_bytes'],'old_metadata_unique_expected_pins':proposal['existing_old_input_metadata_unique_pins']}
p=HERE/'preparation-plan.json';p.write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'sha256':item(p)['sha256'],'source_only':True,'commands':len(commands),'output':str(out)}))
