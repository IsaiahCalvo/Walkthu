#!/usr/bin/env python3
"""MIT. Reuse exact pure engine/evaluator, change only source role/index/raster/provider binding."""
from pathlib import Path
import subprocess,re,posixpath,hashlib,json,difflib
H=Path(__file__).resolve().parent;BASE='58de49279a677bdf38d09709622b8b68cacdd434';R=H.parents[2];T=H/'usability'
def get(p):return subprocess.check_output(['git','show',BASE+':'+p],cwd=R,timeout=10,stderr=subprocess.DEVNULL)
def resolve(p,s):
 q=posixpath.normpath(posixpath.join(posixpath.dirname(p),s))
 for n in [q,q+'.ts',q+'.js',q+'.mjs',q+'/index.ts']:
  try:return n,get(n)
  except subprocess.CalledProcessError:pass
 raise ValueError((p,s))
queue=['experiments/public-tracking-usability/evaluator.ts'];original={};derived={};proof=[]
while queue:
 p=queue.pop()
 if p in original:continue
 b=get(p);original[p]=b;s=b.decode();r=re.sub(r'import\s+type\b[^;]+;','',s)
 for spec in re.findall(r'\bfrom\s*[\'\"]([^\'\"]+)[\'\"]',r):
  if spec.startswith('.'):
   q,_=resolve(p,spec)
   if q not in original:queue.append(q)
for p,b in original.items():
 s=b.decode()
 if p=='experiments/public-tracking-usability/evaluator.ts':
  s=s.replace("provided-TUMVI-room1-calibration-no-phone-authority'", "provided-TUMVI-room1-calibration-no-phone-authority/high-detail-v1'")
  s=s.replace('authority: typeof AUTHORITY; owner:', 'authority: typeof AUTHORITY; sourceStep: 1 | 2; owner:')
  s=s.replace('input.source_camera_index !== next', 'input.input_ordinal !== next || input.source_camera_index !== next*context.sourceStep')
  s=s.replace('input.width !== 240 || input.height !== 240', 'input.width !== 480 || input.height !== 480')
  s=s.replace("'room1-cam0-' + next", "'room1-cam0-' + (next*context.sourceStep)")
 if p=='experiments/basalt-frontend-pipeline/rolling/provider.ts':s=(H/'../worker/variant/experiments/basalt-generic-native-worker/provider.ts').read_text()
 target=T/p;target.parent.mkdir(parents=True,exist_ok=True);target.write_text(s)
 proof.append({'source':p,'baselineSha256':hashlib.sha256(b).hexdigest(),'derivedSha256':hashlib.sha256(s.encode()).hexdigest(),'diff':''.join(difflib.unified_diff(b.decode().splitlines(True),s.splitlines(True)))})
(H/'usability-derivation.json').write_text(json.dumps({'baseline':BASE,'scope':'same pure actual engine/4 schedules; explicit provided-role480/inputordinal+originalsourceindex, provider321a same frozen rolling policy','files':proof},indent=2)+'\n');print(json.dumps({'usabilityFiles':len(proof)}))
