"""MIT. Freeze tiny authored controls; no archive/SDK/AVD data inputs."""
import ast,hashlib,json,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
names=['sparse_sdk.py','stream_zip32.py','test_sparse.py','prepare_official.py','restore_official.py','official-plan.json','freeze_controls.py','run_controls.py']
files=[HERE/n for n in names]+[Path(sys.executable).resolve()]
python=Path(sys.executable).resolve()
def item(p):
 h=hashlib.sha256()
 with p.open('rb')as f:
  for b in iter(lambda:f.read(65536),b''):h.update(b)
 return {'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':h.hexdigest()}
count=sum(isinstance(n,ast.FunctionDef)and n.name.startswith('test_')for n in ast.walk(ast.parse((HERE/'test_sparse.py').read_bytes())))
plan={'schema':'walkthu-sparse-SDK-authored-controls-plan/v2','actual_execution_authorization':'Parent authorized authored tiny fixtures only; no SDK body or network acquisition.','argv':[str(python),'-B','-m','unittest','discover','-s',str(HERE),'-p','test_sparse.py','-v'],'pins':{str(p):item(p)for p in files},'controls':count,'limits':{'whole_seconds':45,'work_seconds':40,'cpu':[0],'own_bytes':64*1024**2,'other_bytes':3*1024**3+64*1024**2,'inside_shared_floor_bytes':1024**3,'strict_shared_bytes':15*1024**3,'all_new_artifact_bytes':8*1024**2},'scope':'Only authored in-memory tiny ZIPs and fresh own fixture files; no SDK/AVD/image body, JVM/compiler, network, delete or Android.'}
p=HERE/'controls-plan.json';p.write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'controls':count,'pins':len(plan['pins']),'plan_sha256':item(p)['sha256']}))
