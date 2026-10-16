import subprocess,sys,json,time,pathlib,hashlib
root=pathlib.Path('/workspace/scratch/indoor-basalt-generic-native-worker');out=pathlib.Path(sys.argv[1]);out.mkdir();node='/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node';dep='/workspace/scratch/indoor-runtime/node_modules';rows=[]
files=['apps/mobile/src/features/capture/IndoorCloudSelfTest.tsx','apps/mobile/src/features/capture/IndoorCloudSelfTest.test.ts','apps/mobile/src/features/capture/AuthoredGenericFlowSelfTest.tsx','apps/mobile/src/features/capture/AuthoredGenericFlowSelfTest.test.ts','apps/mobile/src/features/capture/authored-generic-flow-fixture.test.ts','apps/mobile/src/features/capture/original-flow-viewer-source.test.ts']
commands=[('helper-controls',[node,'--max-old-space-size=256','--test','apps/mobile/src/features/capture/authored-generic-flow-check.test.mjs','experiments/basalt-generic-native-worker/native-worker-host/assets.test.mjs']),('mobile-controls',[node,'--max-old-space-size=768',dep+'/vitest/vitest.mjs','run','--config',str(root/'apps/mobile/vitest.config.ts'),'--root','apps/mobile','--maxWorkers=1',*[x.removeprefix('apps/mobile/') for x in files if x.endswith('.test.ts')]]),('mobile-types',[node,'--max-old-space-size=1024',dep+'/typescript/bin/tsc','--noEmit','-p','apps/mobile/tsconfig.json']),('scoped-lint',[node,'--max-old-space-size=512',dep+'/eslint/bin/eslint.js',*files])]
for name,command in commands:
 t=time.monotonic()
 with(out/(name+'.log')).open('xb')as log:r=subprocess.run(command,cwd=root,stdout=log,stderr=subprocess.STDOUT)
 rows.append({'name':name,'exit_code':r.returncode,'elapsed_s':time.monotonic()-t,'command':command,'log_sha256':hashlib.sha256((out/(name+'.log')).read_bytes()).hexdigest()});(out/'stages.json').write_text(json.dumps(rows,indent=2)+'\n')
 if r.returncode:sys.exit(r.returncode)
print(json.dumps({'status':'passed','stages':rows}))
