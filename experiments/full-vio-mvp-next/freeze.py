"""MIT. Source/tool and retained-failure-only freeze; no SDK/guest/estimator."""
import hashlib,json,pathlib,sys
HERE=pathlib.Path(__file__).resolve().parent
ROOT=pathlib.Path('/workspace/scratch/indoor-runtime');SMOKE=ROOT/'experiments/native-basalt-android-smoke'
RAW=pathlib.Path('/workspace/scratch/native-basalt-android-smoke-guest-017827e59da7424f8fe28dc8e07a86b3/dual-native-smoke-3454c893147a4b389f04cb2b71515786')
def item(p):return {'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
files=[p for p in HERE.glob('*.py')]+[HERE/'derivation.json',SMOKE/'native_smoke.py',SMOKE/'v2-direct/dual_collector.py',SMOKE/'CloudSmoke.kt',SMOKE/'v2-direct/DirectV2Smoke.kt',
 RAW/'dual-abi1-instrumentation.log',RAW/'dual-direct_v2-instrumentation.log']
python=pathlib.Path(sys.executable).resolve();files.append(python)
plan={'schema':'walkthu-full-vio-safe-failure-collector-controls/v1','JSON_is_execution_authorization':False,'root_source_commit':'8cc49c1a2b0124e82c88579715a3cc049cf095cf',
 'python':str(python),'argv':[str(python),'-B','-m','unittest','discover','-s',str(HERE),'-p','test_collector.py','-v'],
 'pins':{str(p):item(p)for p in sorted(set(files))},'controls':16,'actual_retained_failures':2,
 'limits':{'whole_seconds':60,'work_seconds':50,'cpu':[2],'own_bytes':512*1024**2,'other_bytes':3*1024**3,'unallocated_shared_floor_bytes':1024**3,'strict_shared_bytes':15*1024**3},
 'scope':'Safe failed-marker collector wrapper only. Original success parsers/command order/phase deadlines unchanged. No Android/SDK/compiler/guest/native/GT/pixels execution; completed returns are not proved JNI entries.',
 'full_OS_stdlib_DSO_attestation':False}
p=HERE/'plan.json';p.write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'pins':len(plan['pins']),'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'source_only':True}))
