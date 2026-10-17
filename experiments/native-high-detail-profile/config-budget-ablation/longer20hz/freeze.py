"""MIT. Freeze only source/opaque identity, not PNG decoding, vector/pose/GT interpretation."""
from pathlib import Path
import hashlib,json,re,time
START=time.monotonic();H=Path(__file__).resolve().parent;B=H.parent;ROOT=H.parents[3]
def pin(p):
 p=Path(p).absolute();h=hashlib.sha256();size=0
 with p.open('rb')as f:
  for block in iter(lambda:f.read(1048576),b''):
   if time.monotonic()-START>120:raise TimeoutError('source-freeze120')
   h.update(block);size+=len(block)
 return{'path':str(p),'realpath':str(p.resolve()),'bytes':size,'sha256':h.hexdigest()}
base=json.loads((B/'plan.json').read_text());original=json.loads((H/'history/prospective-plan.json').read_text());inventory=json.loads((H/'inventory.json').read_text());oldSeal=json.loads((B/'results/runtime-corrected/external-output-seal.json').read_text())
# Exact reuse, no modified algorithm/model/profile/assets. The extra200 existing PNGs are opaque predeclared inputs.
source=list(base['sourceInputs']);queue=[H/'post.ts'];seen={}
while queue:
 p=queue.pop().resolve()
 if str(p)in seen:continue
 b=p.read_text();seen[str(p)]=pin(p)
 for item in re.findall(r"""(?:from\s*|import\s*)['"]([^'"]+)['"]""",re.sub(r'import\s+type\b[^;]+;','',b)):
  if item.startswith('node:'):continue
  q=Path(item)if item.startswith('/')else p.parent/item
  targets=[q,*[Path(str(q)+e)for e in ['.ts','.mjs','.js','.cjs']],q/'index.ts'];found=next((x for x in targets if x.is_file()),None)
  if found is None:raise ValueError('unresolved-source-import:'+str(item))
  queue.append(found)
priorReadiness={x['path']:x for x in json.loads((B/'readiness/plan.json').read_text())['pins']}
for path,x in seen.items():
 if path in priorReadiness and x['sha256']!=priorReadiness[path]['sha256']:raise ValueError('unchanged-readiness-import-required:'+path)
source+=list(seen.values());source +=[pin(p)for p in sorted(H.iterdir())if p.is_file()and p.name not in ['plan.json','runtime-admission.json','post-admission.json','publication.json','prospective-plan.json','current-closure.json','inventory.json']]
source +=[pin(p)for p in sorted((H/'history').rglob('*'))if p.is_file()]
source +=[pin(H/'results/runtime-first-failure'/n)for n in ['publication.json','receipt.json','summary.json','aggregate.json','stdout.txt','result.md']]
source +=[pin(ROOT/'experiments/original-flow-packaged-replay'/n)for n in ['stage.py','resources.py']]
source=list({x['path']:x for x in source}.values())
manifest=original['currentAssetsManifest'];assets=json.loads(Path(manifest['path']).read_text());assetPins=[{'path':str(Path(manifest['path']).parent/name),**value}for name,value in assets['files'].items()]
sealed={'sealed201':oldSeal['cases']['source20Hz-nominal']['rows'],'sealed101':oldSeal['cases']['source20Hz-prefix']['rows']}
comparisons=[{'name':n,'left':a,'right':b,'count':c,'leftCount':d,'rightCount':e}for n,a,b,c,d,e in [('fresh601-fresh101','source20Hz-nominal601','source20Hz-prefix101',101,601,101),('fresh601-fresh201','source20Hz-nominal601','source20Hz-prefix201',201,601,201),('fresh201-fresh101','source20Hz-prefix201','source20Hz-prefix101',101,201,101),('fresh601-sealed201','source20Hz-nominal601','sealed201',201,601,201),('fresh601-sealed101','source20Hz-nominal601','sealed101',101,601,101)]]
images=inventory['selected601']['all601OpaquePins'];p={**base,'protocol':'high-detail-longer20Hz-executable-source-ownership604/v2','status':'SOURCE-FROZEN-actual906HELD','executionTree':str(ROOT),'cases':[{'name':c['name'],'rate':'source20Hz','step':1,'kind':c['kind'],'expectedFrames':c['count'],'caseWholeMs':c['caseCapSeconds']*1000}for c in original['cases']],'expectedTransactions':906,'sourceImages':images,'sourceInputs':source,'assetsManifest':manifest,'assetsUnchanged':True,'sealedPrefixes':sealed,'prefixComparisons':comparisons,'readinessVariants':['normal','missing-second','late-second','same-page-second','wrong-second'],'postExpected':{'decodedSourceRecords':903,'fixedScheduleEngineQueries':3612,'readinessEngineQueries':4515,'readinessPrefixRecordComparisons':2015},'expectedControls':{'nodeTestGroups':16,'pythonTestCases':6,'pythonGroupIsIncludedAmong16NodeGroups':True},'ownershipMetadata':{'scope':'research-only Node observer, not app/runtime Worker progress','recordsPerFreshWorld':604,'formula':'one body install+one create+601process+one disposal','original512Unchanged':True},'requiresFreshRootRuntimeRelease':True,'noGT':True,'newDatasetAcquisition':False,'rawImuRecordsCap':64,'rpcMs':900,'initMs':5000,'perRpcProgress':32,'wholeSeconds':900,'childSeconds':870,'postWholeSeconds':180,'outputFileCapBytes':134217728,'outputTotalCapBytes':268435456,'tmpInitialMinimumBytes':805306368,'tmpContinuousMinimumBytes':536870912,'overlayMinimumBytes':134217728,'ownPhysicalEngineeringEstimateBytes':2415919104,'minorEstimateBytes':536870912,'controlsOwnEstimateBytes':536870912,'noHardAggregateQuotaOrReservation':True,'browserUIResponsiveness':'NOT ASSESSED Node-only','historicalFailedAffineParityRetained':True,'futureProfileAndHardwareUnknown':True}
allPins=[*source,*base['tools'].values(),*base['producerInputs'].values(),*base['licenses'],*base['artifacts'].values(),*images,*base['sourceCsvs'].values(),base['originalCalibration'],base['originalConfig'],base['derivedProfiles'],manifest,*assetPins,*sealed.values(),oldSeal['summary'],pin(B/'plan.json'),pin(B/'runtime-plan.json'),pin(B/'results/runtime-corrected/publication.json'),pin(B/'results/runtime-corrected/external-output-seal.json'),pin(H/'inventory.json')]
unique={}
for x in allPins:
 x={**x,'realpath':str(Path(x['path']).resolve())};current=pin(x['path'])
 if x['bytes']!=current['bytes']or x['sha256']!=current['sha256']:raise ValueError('original-frozen-byte-mismatch:'+x['path'])
 unique[x['path']]=x
p['allInputs']=list(unique.values());(H/'plan.json').write_text(json.dumps(p,indent=2)+'\n');print(json.dumps({'planSha256':pin(H/'plan.json')['sha256'],'allInputs':len(unique),'opaqueBytes':sum(x['bytes']for x in unique.values()),'sourceInputs':len(source),'noModuleOrImageExecution':True,'freezeSeconds':time.monotonic()-START}))
