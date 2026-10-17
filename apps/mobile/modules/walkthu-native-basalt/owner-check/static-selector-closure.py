from pathlib import Path
import re,subprocess,json,hashlib
root=Path('/tmp/walkthu-native-basalt-async')
entries=['apps/mobile/src/features/capture/NativeTrackingProvider.tsx','apps/mobile/src/features/capture/NativeTrackingProvider.test.ts','apps/mobile/modules/walkthu-native-basalt/ui/capability.test.tsx']
queue=[root/x for x in entries];seen={};missing={};bare=set()
tracked=set(subprocess.check_output(['git','ls-tree','-r','--name-only','HEAD'],cwd=root,text=True).splitlines())
def exists(p):return p.is_file() or p.relative_to(root).as_posix() in tracked
while queue:
 p=queue.pop()
 if str(p) in seen:continue
 if not p.is_file():
  missing[p.relative_to(root).as_posix()]=True
  body=subprocess.check_output(['git','show','HEAD:'+p.relative_to(root).as_posix()],cwd=root)
 else:body=p.read_bytes()
 seen[str(p)]={'bytes':len(body),'sha256':hashlib.sha256(body).hexdigest()}
 text=body.decode('utf8')
 imports=set(re.findall(r'(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)[\'\"]([^\'\"]+)[\'\"]',text))
 for spec in imports:
  if spec=='@walkthrough/shared':q=root/'packages/shared/src/index.ts'
  elif spec.startswith('.'):
   q=(p.parent/spec).resolve();candidates=[q]
   if q.suffix in ['.mjs','.js']:
    declaration=q.with_suffix('.d.mts' if q.suffix=='.mjs' else '.d.ts')
    if exists(declaration):queue.append(declaration)
    candidates=[q]
   elif not q.suffix:candidates=[Path(str(q)+x)for x in ['.ts','.tsx','.mts','.mjs','.js','.d.ts','.d.mts']]+[q/'index.ts',q/'index.tsx',q/'index.mjs']
   q=next((c for c in candidates if exists(c)),None)
   if q is None:raise RuntimeError('unresolved:'+str(p.relative_to(root))+':'+spec)
  else:
   if re.fullmatch(r'[A-Za-z@][A-Za-z0-9_./:@-]*',spec):bare.add(spec)
   continue
  queue.append(q)
result={'entrypoints':entries,'source_files':seen,'missing_tracked_files':list(missing),'bare_imports':sorted(bare),'method':'Static relative import/from/import-query closure, includes type imports; actual .mjs bodies and separate declaration files both retained. No code/module/data execution.'}
Path('/tmp/walkthu-native-basalt-selector-import-closure.json').write_text(json.dumps(result,indent=2,sort_keys=True)+'\n')
print(json.dumps({'source_count':len(seen),'missing_count':len(missing),'missing':list(missing),'bare':sorted(bare)}))
