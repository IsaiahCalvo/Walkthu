"""Source-only exact closure/metadata freeze. No PNG/binary/library-body imports."""
import ast
import hashlib
import json
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent
PUBLIC = Path('/workspace/scratch/ordinal-monocular-public320-source/experiments/ordinal-monocular-public-replay/streaming320/long601')
EXTERNAL = Path('/workspace/scratch/native-basalt-v2-android-api-external/601400c1-e19f-4548-8c92-ff139c034f63')
REFERENCE = Path('/dev/shm/walkthu-bootstrap-availability-freeze-b/plan.json')
NODE = '/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'
PYTHON = '/workspace/scratch/rgbd-odometry-venv/bin/python'
STATIC = re.compile(r"^\s*(?:import|export)\s+(?:[^;'\"]*?\bfrom\s*)?['\"]([^'\"]+)['\"]", re.MULTILINE)


def sha(body):
    return hashlib.sha256(body).hexdigest()


def pin(path):
    path = Path(path)
    body = path.read_bytes()  # Selected source/metadata only, never tools, DSOs or PNGs.
    return {'path': str(path), 'realpath': str(path.resolve()), 'bytes': len(body), 'sha256': sha(body)}


def write(path, value):
    path.write_text(json.dumps(value, indent=2) + '\n')
    return pin(path)


out = Path(sys.argv[1])
assert out.is_absolute() and not out.exists()
out.mkdir()
original = PUBLIC / 'driver.mjs'
body = original.read_text()
assert sha(body.encode()) == '0b185eaccd7f1f86b7729bfd3878c0aeb6d70c4f9959a7c9c03075a3fa7597b1'
original_body = body
replacements = []
for specifier in STATIC.findall(body):
    if specifier.startswith('.'):
        before = "'" + specifier + "'"
        after = "'" + (original.parent / specifier).resolve().as_uri() + "'"
        assert body.count(before) == 1
        body = body.replace(before, after)
        replacements.append([before, after])
a = "const {FeatureObservationAdapter}=await import(pathToFileURL(plan.observation_adapter_path).href);\n"
b = "const {FeatureObservationAdapter:OriginalFeatureObservationAdapter}=await import(pathToFileURL(plan.observation_adapter_path).href);\nconst FeatureObservationAdapter=wrapObservationAdapter(OriginalFeatureObservationAdapter);\n"
c = '   received=null;const delivered=port.deliver(feature,'
d = '   observeFrontend(c.name,i,feature);\n'
e = 'console.log(JSON.stringify({status:summary.status,'
f = 'finishObserver(905);\n'
assert body.count(a) == body.count(c) == body.count(e) == 1
body = body.replace(a, b).replace(c, d+c).replace(e, f+e)
g = "import {observeFrontend,wrapObservationAdapter,finishObserver} from '" + (HERE/'observer-v2.mjs').as_uri() + "';\n"
body = g + body
inverse = body.removeprefix(g).replace(b, a).replace(d, '').replace(f, '')
for before, after in reversed(replacements):
    inverse = inverse.replace(after, before)
assert inverse == original_body
(out/'driver.mjs').write_text(body)
base_path = EXTERNAL/'runtime-input-plan.json'
base_raw = base_path.read_bytes()
assert sha(base_raw) == '94e780fdf512f8db59897da185948acdd90da7e36a49b29ca1f2f368da7a30fc'
base = json.loads(base_raw)
execution_raw = (PUBLIC/'runtime/research64-plan.json').read_bytes()
assert sha(execution_raw) == '5bf8f83af42fa2aeae4e1232a4e626b4799db3eb5c29ee24cc0f3e2e5dd2820d'
execution = json.loads(execution_raw)
reference_raw = REFERENCE.read_bytes()
assert sha(reference_raw) == 'ea0caa8976839cbfb5076d11ae8dbc75fa9a7e5f899a15957fa5dca23606dbd5'
reference = json.loads(reference_raw)
historical = {p['path']:p for p in reference['pins']}
historical.update({path:{'path':path,**v} for path,v in execution['inputs'].items()})
# Close the actual static and runtime-declared JS graph, including CJS require literals.
queue = [original, out/'driver.mjs', HERE/'observer-v2.mjs', HERE/'observer-controls.test.mjs', HERE/'control-child.mjs', HERE/'compare-observed.mjs']
queue += [Path(base[k]) for k in ('tracker_path','observation_adapter_path','local_port_path','public_backend_path')]
seen, immediate = set(), {}
while queue:
    path = queue.pop().resolve()
    if path in seen:
        continue
    seen.add(path)
    current = pin(path)
    if str(path) in execution['inputs']:
        assert all(current[k] == execution['inputs'][str(path)][k] for k in ('realpath','bytes','sha256')), 'held-generating-source-changed'
    immediate[str(path)] = current
    text = path.read_text()
    for specifier in STATIC.findall(text) + re.findall(r"\brequire\(['\"]([^'\"]+)['\"]\)", text):
        if specifier.startswith('.'):
            queue.append((path.parent/specifier).resolve())
        elif specifier.startswith('file:'):
            from urllib.parse import unquote, urlparse
            queue.append(Path(unquote(urlparse(specifier).path)))
        elif not specifier.startswith('node:'):
            raise ValueError('unclosed-import:'+specifier)
    parent = path.parent
    for _ in range(4):
        package = parent/'package.json'
        if package.exists():
            immediate[str(package)] = pin(package)
            break
        parent = parent.parent
    for sibling in path.parent.iterdir():
        if sibling.is_file() and ('LICENSE' in sibling.name or 'NOTICE' in sibling.name):
            immediate[str(sibling)] = pin(sibling)
for name in ('prepare-v2.py','owner.py','memory_accounting.py','bind-control-proof.py'):
    path = HERE/name
    ast.parse(path.read_text())
    immediate[str(path)] = pin(path)
immediate[str(base_path)] = pin(base_path)
immediate[str(PUBLIC/'runtime/research64-plan.json')] = pin(PUBLIC/'runtime/research64-plan.json')
immediate[str(REFERENCE)] = pin(REFERENCE)
# Cached tool/environment identities are reused, never bulk-hashed by source preparation.
control_pins = dict(immediate)
for path, item in historical.items():
    if path in (NODE,PYTHON,str(Path(sys.executable).resolve())) or path.endswith('/pyvenv.cfg') or path.endswith('.pth'):
        control_pins[path] = item
assert NODE in control_pins and PYTHON in control_pins
assert str(Path(sys.executable).resolve()) in control_pins, 'historically-held-owner-python-required'
common = {'released': False, 'sourceRoot':str(HERE), 'node':NODE,'python':PYTHON,'cpu':[4],
          'adapter':base['observation_adapter_path'],'port':base['local_port_path'],'observer':str(HERE/'observer-v2.mjs'),
          'controlChild':str(HERE/'control-child.mjs'),'runtimeInputPlan':str(base_path),'baselineDirectory':str(EXTERNAL),
          'insideFloorBytes':1024**3,'memoryFloorBytes':1024**3,'otherReservationBytes':3*1024**3,
          'numericalChanges':False,'truthRead':False,'customerInputs':False,'providerAuthority':False,
          'sourceScope':'Actual selected static/runtime JS imports plus historical source-guard/image/package/tool body pins; OS/stdlib DSOs outside attestation.'}
controls = {**common,'schema':'walkthu-public-observer-controls/v2','wholeSeconds':60,'workSeconds':32,'sourcePreSeconds':10,'sourcePostSeconds':10,'cleanupSeconds':5,
            'ownRssBytes':256*1024**2,'ownReservationBytes':384*1024**2,'outputBytes':4*1024**2,'perFileOutputBytes':2*1024**2,
            'pins':list(control_pins.values()),'commands':[],'stageSeconds':{}}
for label, target in [('observer',HERE/'observer-v2.mjs'),('controls',HERE/'observer-controls.test.mjs'),('child',HERE/'control-child.mjs'),('driver',out/'driver.mjs')]:
    name='syntax-'+label
    controls['commands'].append({'name':name,'argv':[NODE,'--max-old-space-size=64','--check',str(target)]})
    controls['stageSeconds'][name]=3
controls['commands'].append({'name':'controls','argv':[NODE,'--max-old-space-size=64','--test','--test-concurrency=1',str(HERE/'observer-controls.test.mjs')]})
controls['stageSeconds']['controls']=20
control_pin=write(out/'controls-plan.json',controls)
# Future image execution must verify every historical body pre/post under its own lease.
full_pins=dict(control_pins)
for item in base['source_inputs'] + base['frames'] + [base['calibration']]:
    path=item['path']
    full_pins[path]={'path':path,'realpath':item.get('realpath',str(Path(path).resolve())),'bytes':item['bytes'],'sha256':item['sha256']}
for path,item in historical.items():
    if '/site-packages/' in path or path in (NODE,PYTHON,str(Path(PYTHON).resolve())) or path.endswith('/pyvenv.cfg') or path.endswith('.pth'):
        full_pins[path]=item
for name in ('nominal','prefix','empty','frozen'):
    record=next(p for p in reference['pins'] if p['path']==str(EXTERNAL/(name+'.jsonl')))
    full_pins[record['path']]=record
full={**common,'schema':'walkthu-public-observer-full905/v2','wholeSeconds':300,'workSeconds':240,'sourcePreSeconds':25,'sourcePostSeconds':25,'cleanupSeconds':5,
      'ownRssBytes':512*1024**2,'ownReservationBytes':768*1024**2,'outputBytes':64*1024**2,'perFileOutputBytes':40*1024**2,
      'pins':list(full_pins.values()),'requiredControlsPlanSha256':control_pin['sha256'],'controlsProof':None,
      'commands':[{'name':'replay','argv':[NODE,'--max-old-space-size=192',str(out/'driver.mjs'),str(base_path),sha(base_raw),'{OUT}']},
                  {'name':'comparison','argv':[NODE,'--max-old-space-size=128',str(HERE/'compare-observed.mjs')]}],
      'stageSeconds':{'replay':210,'comparison':20},'historical905ImageFeatureGeometryWholeSeconds':114.78,
      'forecastLimit':'Synchronous observer I/O and new package/source pin checks remain unmeasured; larger cap is forecast only.'}
full_pin=write(out/'full905-plan.json',full)
proof={'schema':'walkthu-public-frontend-observer-v2-freeze/v1','exactInverse':True,'numericalChanges':False,
       'originalDriver':pin(original),'derivedDriver':pin(out/'driver.mjs'),'observer':pin(HERE/'observer-v2.mjs'),
       'controlPlan':control_pin,'fullPlan':full_pin,'selectedImportModules':len(seen),'controlPins':len(control_pins),'fullPins':len(full_pins),
       'pngsHistoricallyChecksummed':len(base['frames']),'imageBodiesReadNow':False,'largeToolPackageBodiesReadNow':False,
       'bodyVerificationDeferred':'All inherited image/package/tool/guard bodies must hold before/after admitted control/full execution.',
       'syntaxImportsControlsReplay':'UNRUN','sourceOnly':True}
write(out/'source-freeze.json',proof)
print(json.dumps(proof))
