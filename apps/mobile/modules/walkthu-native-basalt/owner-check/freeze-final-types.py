#!/usr/bin/env python3
"""Types-only follow-up; prove the only executed-source delta removes ignored tool options."""
import hashlib,json,pathlib
HERE=pathlib.Path(__file__).resolve().parent;MODULE=HERE.parent;ROOT=MODULE.parents[3]
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
prior=json.loads((HERE/'final-plan.json').read_text());pins=prior['inputs']
config_paths=[MODULE/'vitest.config.ts',MODULE/'ui/vitest.config.ts']
reversal={}
for path,meta in pins.items():
 p=pathlib.Path(path)
 if p in config_paths:
  body=p.read_text().replace('maxWorkers:1,','maxWorkers:1,minWorkers:1,')
  if p.parent.name=='ui':body=body.replace('defineConfig({test:','defineConfig({esbuild:{jsx:"automatic"},test:')
  assert hashlib.sha256(body.encode()).hexdigest()==meta['sha256'],'ignored-option-only reversal:'+path
  reversal[path]={'old_sha256':meta['sha256'],'current_sha256':sha(p),'delta':'remove minWorkers ignored by installed Vitest4; UI additionally removes esbuild option already reported ignored by OXC'}
 else:assert str(p.resolve())==meta['realpath']and p.stat().st_size==meta['bytes']and sha(p)==meta['sha256'],path
 pins[path]={'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
receipt=pathlib.Path('/tmp/walkthu-native-basalt-android-host-external/85eee4de-5662-4fe3-aa22-55ebb1e4f19d/receipt.json');r=json.loads(receipt.read_text())
assert r['phases'][0]['exit_code']==0 and r['phases'][1]['exit_code']==0 and r['remaining_owned']==[]
extra=[pathlib.Path(__file__).resolve(),receipt,receipt.parent/'revised-core52.stdout',receipt.parent/'native-route14.stdout',receipt.parent/'native-route14.stderr']
extra += [ROOT/'experiments/native-auxiliary-adapter'/x for x in ['adapter.ts','processor-port.ts','transport.ts','native-types.ts']]
for p in extra:pins[str(p)]={'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
plan={**prior,'schema':'native-basalt-final-types-only-plan/v1','receipt_schema':'native-basalt-final-types-only-receipt/v1',
 'counts':{'strict_type_scopes':2,'reused_actual_revised_core_controls':52,'reused_actual_route_controls':14},
 'commands':[c for c in prior['commands']if c['label'].startswith('strict-')],
 'reused_control_receipt':{'path':str(receipt),'sha256':sha(receipt),'whole_status':'failed-types','controls_success_distinct':True},
 'mechanical_tool_option_reversal':reversal,'new_transitive_types':'four exact Git-tracked auxiliary source files materialized, unchanged bodies; no estimator/policy/model changes'}
data=(json.dumps(plan,sort_keys=True,indent=2)+'\n').encode();(HERE/'final-types-plan.json').write_bytes(data)
print(json.dumps({'plan_sha256':hashlib.sha256(data).hexdigest(),'inputs':len(pins),'counts':plan['counts']}))
