#!/usr/bin/env python3
"""MIT. Source-only explicit capacity variant; exact baseline bodies reconstructable."""
import difflib, hashlib, json, pathlib, posixpath, re, subprocess
HERE=pathlib.Path(__file__).resolve().parent
ROOT=HERE.parents[2]
BASE='116e0d94'
VAR=HERE/'variant'
G='experiments/basalt-generic-native-worker/'
OLD='fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9'
NEW='37d3fec8ccde71938291191f99b03271a0fca393a4d5af0257d9150bc8d232c1'
sha=lambda b:hashlib.sha256(b).hexdigest()
def read(p):return subprocess.check_output(['git','show',BASE+':'+p],cwd=ROOT,timeout=10,stderr=subprocess.DEVNULL)
def resolve(source,spec):
 p=posixpath.normpath(posixpath.join(posixpath.dirname(source),spec))
 for trial in [p,p+'.ts',p+'.mjs',p+'.cjs',p+'.js',p+'/index.ts']:
  try:return trial,read(trial)
  except subprocess.CalledProcessError:pass
 raise RuntimeError((source,spec))
seeds=[G+p for p in ['factory.mjs','controller.mjs','input.mjs','native-worker-host/entry.mjs','native-worker-host/client.mjs']]+['apps/mobile/src/features/capture/original-flow-native-fixtures.ts','experiments/native-worker-vio/developer-profile.ts','packages/shared/src/indoor/android-capture-qualification.ts','experiments/basalt-frontend-pipeline/wasi/host.js']
original={};queue=seeds[:]
while queue:
 p=queue.pop()
 if p in original:continue
 b=read(p);original[p]=b
 text=b.decode()
 # Only runtime imports; type-only declarations are erased by the bundler.
 text=re.sub(r'import\s+type\b[^;]+;','',text)
 imports=re.findall(r'(?:\bfrom\s*|\brequire\s*\(\s*|\bimport\s*\(\s*)[\'\"]([^\'\"]+)[\'\"]',text)
 for spec in imports:
  if spec.startswith('.'):
   q,_=resolve(p,spec)
   if q not in original:queue.append(q)
# Source notices from matching immutable source; actual assembled toolchain texts are separately pinned.
for p in [G+'LICENSE',G+'THIRD-PARTY-NOTICES.txt','experiments/basalt-frontend-pipeline/BASALT-LICENSE.txt','experiments/basalt-frontend-pipeline/OPENCV-LICENSE.txt','experiments/basalt-frontend-pipeline/FAST-NOTICE.txt']:
 original[p]=read(p)
changes={};derived={}
def replace(text,a,b):
 if a not in text:raise RuntimeError('missing declared substitution '+a[:100])
 return text.replace(a,b)
for p,b in original.items():
 t=b.decode();before=t
 if p.startswith(G):
  for a,c in [(OLD,NEW),('3271389','3277652'),('walkthu-generic-original-flow-native-runtime/v1','walkthu-high-detail-original-flow-native-runtime/v1'),('walkthu-generic-original-flow-native-worker/v1','walkthu-high-detail-original-flow-native-worker/v1'),('generic-original-flow-native-worker','high-detail-original-flow-native-worker')]:
   t=t.replace(a,c)
 if p in [G+'backend.mjs',G+'controller.mjs']:
  t=replace(t,'p.resolution[0]>320||p.resolution[1]>240','p.resolution[0]>480||p.resolution[1]>480') if 'p.resolution[0]>320' in t else replace(t,'current.resolution[0]>320||current.resolution[1]>240','current.resolution[0]>480||current.resolution[1]>480')
 if p==G+'native-worker-host/runtime.mjs':
  t=replace(t,'diagnostic:actual.diagnostic,backend:actual.backend','diagnostic:actual.diagnostic,backend:{genericSoftwareContext:session.softwareContext,...actual.backend}')
 if p==G+'native-worker-host/runtime.mjs':
  t=replace(t,"disposalConfirmed:disposal?.disposed===true", "disposalConfirmed:disposal?.disposed===true,disposalReceipt:disposal===null?null:boundedData(disposal,32768)")
 if p==G+'native-worker-host/client.mjs':
  t=replace(t,'terminationRequested=false,abiDisposalConfirmed=false;', 'terminationRequested=false,abiDisposalConfirmed=false,failureDisposal=null;')
  t=replace(t,"if(data.status!=='ok'){terminate('native-worker-operation-failed:'+String(data.reason??'unknown').slice(0,128));return;}", "if(data.status!=='ok'){try{const d=boundedData(data.disposalReceipt??null,32768);if(data.disposalConfirmed===true&&d?.disposed===true&&d.nativeQualified===false&&d.frontendRetirement?.noPoisonedAbiReentry===true&&d.hostRetirement?.poisonedAbiReentry===false&&d.hostRetirement?.workerTerminationRequired===true&&['disposed','poisoned'].includes(d.hostRetirement?.afterState)){failureDisposal=d;abiDisposalConfirmed=true;}}catch{}terminate('native-worker-operation-failed:'+String(data.reason??'unknown').slice(0,128));return;}")
  t=replace(t,'workerTerminationRequested:terminationRequested,abiDisposalConfirmed,nativeQualified:false', 'workerTerminationRequested:terminationRequested,abiDisposalConfirmed,failureDisposal,nativeQualified:false')
 if p=='experiments/basalt-frontend-pipeline/wasi/client.mjs':
  t=(HERE.parent/'frontend-client.mjs').read_text()
 if p=='packages/shared/src/indoor/android-capture-qualification.ts':
  t=replace(t,'profile !== "tracking-320x240"','profile !== "tracking-320x240" && profile !== "experimental-high-detail-480x480"')
  t=replace(t,'profile === "tracking-320x240" ? 320 : 160','profile === "experimental-high-detail-480x480" ? 480 : profile === "tracking-320x240" ? 320 : 160')
  t=replace(t,'profile === "tracking-320x240" ? 240 : 120','profile === "experimental-high-detail-480x480" ? 480 : profile === "tracking-320x240" ? 240 : 120')
  t=replace(t,'profileField.value !== "tracking-320x240"','profileField.value !== "tracking-320x240" && profileField.value !== "experimental-high-detail-480x480"')
 derived[p]=t.encode()
 if before!=t:changes[p]=''.join(difflib.unified_diff(before.splitlines(True),t.splitlines(True),fromfile='116e0d94/'+p,tofile='high-detail/'+p))
# Processing implementation identity binds capacity, decoder/source sampler and actual new artifact.
processing={'schema':'high-detail-native-gray8-processing-source-v1','identity':'android-capture-gray8-floor-nearest-originalflow-high-detail480/v1','meaning':'explicit source implementation; not HAL execution, physical calibration or latency qualification','frontend':{'sha256':NEW,'bytes':3277652,'grid':40,'maximumResolution':[480,480]},'sources':[{ 'path':p,'sha256':sha(derived[p]),'bytes':len(derived[p])}for p in [G+'pipeline.mjs','experiments/basalt-frontend-pipeline/wasi/client.mjs','experiments/native-worker-vio/frame.mjs','experiments/go-webview-vio-bridge/bridge.cjs','packages/shared/src/indoor/android-capture-qualification.ts']]}
processing_bytes=(json.dumps(processing,sort_keys=True,separators=(',',':'))+'\n').encode();processing_sha=sha(processing_bytes)
p=G+'software-artifact.mjs';before=original[p].decode();t=derived[p].decode().replace('android-capture-gray8-floor-nearest-originalflow-v1',processing['identity']).replace('a4a10067d0c89f7be4f75bbd55695143167b1455d3590379d92e8b1876a80e46',processing_sha);derived[p]=t.encode();changes[p]=''.join(difflib.unified_diff(before.splitlines(True),t.splitlines(True),fromfile='116e0d94/'+p,tofile='high-detail/'+p))
for p,b in derived.items():
 out=VAR/p;out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(b)
(HERE/'processing-source.json').write_bytes(processing_bytes)
proof={'protocol':'high-detail-worker-source-derivation/v1','baselineCommit':subprocess.check_output(['git','rev-parse',BASE],cwd=ROOT,text=True,timeout=10).strip(),'newFrontendSha256':NEW,'backendUnchanged':True,'numericalParity':'failed','physicalQualification':None,'processingSha256':processing_sha,'files':[{'source':p,'baselineBytes':len(original[p]),'baselineSha256':sha(original[p]),'derivedBytes':len(derived[p]),'derivedSha256':sha(derived[p]),'changed':p in changes}for p in sorted(original)],'diffs':changes}
(HERE/'source-derivation.json').write_text(json.dumps(proof,indent=2)+'\n')
print(json.dumps({'files':len(original),'changed':list(changes),'processingSha256':processing_sha}))
