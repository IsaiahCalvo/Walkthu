import os,json,pathlib,hashlib,re,time
root=pathlib.Path('/tmp/indoor-app-live-gauge')
entries=['apps/mobile/src/indoor/live-gauge/consumer.test.mjs','experiments/ordinal-monocular-live-session/session.test.mjs','experiments/ordinal-monocular-plan-session/live-session.test.mjs']
seen=set(); paths=[]
def walk(p):
 p=p.resolve();p.relative_to(root)
 if str(p) in seen:return
 seen.add(str(p));body=p.read_text();paths.append(p)
 imports=re.findall(r"(?:from\s*|require\(\s*)['\"]([^'\"]+)['\"]",body)
 for imp in imports:
  if imp.startswith('node:'):continue
  if not imp.startswith('.'):raise Exception('external:'+imp)
  target=(p.parent/imp)
  if not target.is_file():target=target.with_suffix('.js')
  if not target.is_file():raise Exception('missing:'+str(target))
  walk(target)
for e in entries:walk(root/e)
paths.append(root/'apps/mobile/src/indoor/live-gauge/consumer.d.mts')
paths.extend([root/'package.json',root/'apps/mobile/package.json',root/'experiments/iphone-motion-check/package.json'])
node=pathlib.Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node')
paths.append(node)
plan={'protocol':'walkthu-app-live-gauge-bounded49/v1','root':str(root),'head':os.popen('git -C /tmp/indoor-app-live-gauge rev-parse HEAD').read().strip(),'tests':entries,'expected_tests':49,'cpu':3,'work_seconds':35,'whole_seconds':40,'group_rss_bytes':268435456,'concurrent_reserve_bytes':6442450944,'shared_ceiling_bytes':16106127360,'output_cap_bytes':1048576,'node':str(node),'pins':[{'path':str(p),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in sorted(set(paths))]}
output=pathlib.Path('/tmp/indoor-live-gauge-evidence/owner-lookup-green/plan.json');output.write_text(json.dumps(plan,sort_keys=True,indent=2)+'\n')
print(json.dumps({'path':str(output),'sha256':hashlib.sha256(output.read_bytes()).hexdigest(),'pins':len(plan['pins']),'bytes':sum(p['bytes'] for p in plan['pins'])}))
