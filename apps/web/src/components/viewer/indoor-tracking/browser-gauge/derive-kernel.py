# SPDX-License-Identifier: MIT
"""Derive a frozen geometry graph; only protocol/receipt/import paths differ."""
from pathlib import Path
import hashlib,json,os,re,subprocess
HERE=Path(__file__).resolve().parent
REPOSITORY=HERE.parents[6]
BASE='cbc4cf671078a736034bf766f4117c6c41ea585e'
BASE_TREE='ca048ccbee90c49e361d5cabd29948f294db9150'
# Connected publication preserves the exact tree but creates a different commit.
# Select that locally present tree; never fabricate the remote commit object.
SOURCE_SELECTOR=BASE_TREE
EXTERNAL={'ordinal-monocular-vo/vendor/jsfeat-linalg.cjs','visual-features/vendor/jsfeat-selected.cjs'}
PROVENANCE={'ordinal-monocular-streaming-bootstrap/frame-owner.mjs':[
 ["'walkthu-go-monocular-ordinal/v1'", "'walkthu-browser-monocular-ordinal/v1'"],
 ["'expo-js-performance'", "'browser-performance-receipt'"]]}
def original(relative):
 return subprocess.run(['git','-C',str(REPOSITORY),'show',f'{SOURCE_SELECTOR}:experiments/{relative}'],check=True,stdout=subprocess.PIPE).stdout
def sha(body):return hashlib.sha256(body).hexdigest()
assert re.fullmatch(r'[0-9a-f]{40}',BASE) and re.fullmatch(r'[0-9a-f]{40}',BASE_TREE)
assert subprocess.run(['git','-C',str(REPOSITORY),'cat-file','-t',SOURCE_SELECTOR],check=True,stdout=subprocess.PIPE,text=True).stdout.strip()=='tree'
# The published input tree contains the previous browser graph as well as the
# newly published original source. Reruns compare those immutable bytes, never
# the output manifest from a preceding invocation.
BROWSER_PREFIX='apps/web/src/components/viewer/indoor-tracking/browser-gauge'
def source_file(relative):
 return subprocess.run(['git','-C',str(REPOSITORY),'show',f'{SOURCE_SELECTOR}:{relative}'],check=True,stdout=subprocess.PIPE).stdout
previous_body=source_file(BROWSER_PREFIX+'/kernel/sources.json')
previous=json.loads(previous_body)
previous_pnp=next(row for row in previous['rows'] if row['source']=='ordinal-monocular-tracking-v2/pnp.mjs')
assert previous['baseCommit']=='ebce60600689a4a7d2ffd0c94f1b1c6f4f137249'
assert previous['baseTree']=='0619ee4707b1e47b73457dcd69bb8d595f185029'
previous_processing=source_file(BROWSER_PREFIX+'/processing-id.mjs').decode()
assert sha(previous_body) in previous_processing
assert sha(source_file(BROWSER_PREFIX+'/kernel/'+previous_pnp['source']))==previous_pnp['derivedSha256']
seen=set();rows=[]
def copy(relative):
 relative=str(Path(relative))
 if relative in seen:return
 seen.add(relative)
 source=original(relative)
 destination=HERE/'kernel'/relative
 directory=str(Path(relative).parent)
 names=subprocess.run(['git','-C',str(REPOSITORY),'ls-tree','--name-only',f'{SOURCE_SELECTOR}:experiments/{directory}'],check=True,stdout=subprocess.PIPE,text=True).stdout.splitlines()
 for name in names:
  if 'LICENSE' in name or 'NOTICE' in name:
   destination.parent.mkdir(parents=True,exist_ok=True)
   (destination.parent/name).write_bytes(original(str(Path(directory)/name)))
 if relative in EXTERNAL:
  external=REPOSITORY/'experiments'/relative
  assert external.read_bytes()==source,('external vendor differs from frozen base',relative)
  rows.append({'source':relative,'storage':'repository-vendor','repositoryPath':'experiments/'+relative,'originalGitBlob':subprocess.run(['git','-C',str(REPOSITORY),'rev-parse',f'{SOURCE_SELECTOR}:experiments/{relative}'],check=True,stdout=subprocess.PIPE,text=True).stdout.strip(),'originalSha256':sha(source),'derivedSha256':sha(source),'replacements':[],'exactInverse':True})
  copied=HERE/'kernel'/relative
  if copied.exists():copied.unlink()
  return
 body=source.decode();replacements=list(PROVENANCE.get(relative,[]));imports=[]
 destination=HERE/'kernel'/relative
 for imported in re.findall(r"(?:from\s*|import\s*)['\"]([^'\"]+)['\"]",body):
  if not imported.startswith('.'):continue
  target=os.path.normpath(str(Path(relative).parent/imported));imports.append(target)
  if target in EXTERNAL:
   replacement=os.path.relpath(REPOSITORY/'experiments'/target,destination.parent)
   replacements.append(["'"+imported+"'","'"+replacement+"'"])
 for before,after in replacements:
  assert body.count(before)==1,(relative,before)
  body=body.replace(before,after)
 destination.parent.mkdir(parents=True,exist_ok=True);destination.write_text(body)
 restored=body
 for before,after in replacements:restored=restored.replace(after,before)
 assert restored.encode()==source
 rows.append({'source':relative,'storage':'derived-kernel','originalGitBlob':subprocess.run(['git','-C',str(REPOSITORY),'rev-parse',f'{SOURCE_SELECTOR}:experiments/{relative}'],check=True,stdout=subprocess.PIPE,text=True).stdout.strip(),'originalSha256':sha(source),'derivedSha256':sha(body.encode()),'replacements':replacements,'exactInverse':True})
 for imported in imports:copy(imported)
copy('ordinal-monocular-plan-session/session.mjs')
previous_rows={row['source']:row for row in previous['rows']}
assert set(previous_rows)=={row['source'] for row in rows}
changed=sorted(row['source'] for row in rows if row['originalSha256']!=previous_rows[row['source']]['originalSha256'])
assert changed==['ordinal-monocular-plan-session/session.mjs','ordinal-monocular-streaming-tracking/tracker.mjs','ordinal-monocular-tracking-v2/pnp.mjs'],('unexpected-original-module-change',changed)
current_pnp=next(row for row in rows if row['source']=='ordinal-monocular-tracking-v2/pnp.mjs')
assert current_pnp['originalSha256']=='134e0016431dc6585bb05b417aff851f857ac379d54c6c9300d8f2a27249a22a'
manifest={'schema':'walkthu-browser-kernel-exact-provenance-import-derivation/v2','baseCommit':BASE,'baseTree':BASE_TREE,'sourceSelector':{'kind':'exact-git-tree','tree':SOURCE_SELECTOR},
 'resourcePolicyChanges':False,'resourcePolicyScope':'Unchanged from previous published browser graph: immutable lifetime/call/fix-memory ceilings, legacy4096/8192 defaults and explicit longer browser profile remain unchanged.',
 'numericalChanges':True,'numericalChangeComparison':'previous-published-browser-kernel',
 'derivationNumericalChanges':False,
 'previousBrowserKernel':{'artifactPublishedInCommit':BASE,'artifactTree':BASE_TREE,'sourceBaseCommit':previous['baseCommit'],'sourceBaseTree':previous['baseTree'],
  'manifestSha256':sha(previous_body),'processingImplementationSha256':sha(previous_body),
  'pnpOriginalSha256':previous_pnp['originalSha256'],'pnpDerivedSha256':previous_pnp['derivedSha256']},
 'changedOriginalModules':[{'source':name,'previousSha256':previous_rows[name]['originalSha256'],'currentSha256':next(row['originalSha256'] for row in rows if row['source']==name)} for name in changed],
 'numericalMethod':{'protocol':'walkthu-ordinal-fixed-map-six-point-pnp/v4-supported-initializer-refinement',
  'scope':'At least24 initial RANSAC inliers may initialize the existing refiner before the final full-cohort ratio decision. Explicit opt-in tracker/session APIs retain private associations for at most two further observed inputs after an eligible miss, within1000ms of a real accepted PnP pose. Legacy factories remain unchanged. Exact original bodies are derived without numerical edits.',
  'retainedGates':'Initializer ratio preflight is explicitly removed; at least24 initial inliers remain required. Final explicit convergence/full-original-cohort minimum24/ratio0.7/reprojection2px/image-world-spread/finite/gauge gates remain unchanged. Retry gaps publish no pose, ticket or projection; no subgroup denominator or stale-pose authority.',
  'qualificationLimit':'Conditional software camera geometry only; no sustained physical accuracy, metric scale, physical up or walking heading qualification.'},
 'hashScope':'Derived geometry kernel modules and exact external repository vendor bodies only; does not hash or attest browser camera capture, frontend, adapter, host controller or Worker runtime wrapper. Full runtime/source guards are separate.',
 'importPolicy':'Original repository JSfeat vendor files are reused byte-for-byte through explicit relative graph aliases. Only import specifiers and browser owner provenance literals differ from frozen originals.',
 'rows':sorted(rows,key=lambda r:r['source'])}
(HERE/'kernel/sources.json').write_text(json.dumps(manifest,indent=2)+'\n')
identity=sha((HERE/'kernel/sources.json').read_bytes())
(HERE/'processing-id.mjs').write_text('// SPDX-License-Identifier: MIT\nexport const BROWSER_KERNEL_SHA256 = '+json.dumps(identity)+';\n')
print(json.dumps({'modules':len(rows),'externalVendorBodies':len(EXTERNAL),'allExactInverse':True,'numericalExecution':False}))

# Retained files alone are not distributed by Next. Materialize complete notice
# strings referenced by the Worker entry, so minification cannot drop the texts.
notices={}
for file in sorted((HERE/'kernel').rglob('*')):
 if file.is_file() and ('LICENSE' in file.name or 'NOTICE' in file.name):
  body=file.read_bytes();digest=sha(body)
  notice=notices.setdefault(digest,{'sha256':digest,'sources':[],'text':body.decode()})
  notice['sources'].append(str(file.relative_to(HERE)))
(HERE/'license-notices.mjs').write_text('// SPDX-License-Identifier: MIT\n// Generated complete distribution notices; no third-party source bytes changed.\nexport const BROWSER_GAUGE_LICENSE_NOTICES = Object.freeze('+json.dumps(list(notices.values()),ensure_ascii=True,indent=2)+'.map(value => Object.freeze({ ...value, sources: Object.freeze(value.sources) })));\nexport function installBrowserGaugeLicenseNotices(scope) {\n  Object.defineProperty(scope, "walkthuBrowserGaugeLicenseNotices", { value: BROWSER_GAUGE_LICENSE_NOTICES, enumerable: false, writable: false, configurable: false });\n}\n')
print(json.dumps({'completeDistributedNotices':len(notices),'licenseExecution':False}))
