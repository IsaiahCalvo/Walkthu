"""MIT. Source/metadata freeze only; raw rows are referenced from their existing seal, not parsed."""
from pathlib import Path
import hashlib,json,time
H=Path(__file__).resolve().parent;LONGER=H.parent;START=time.monotonic()
def pin(p):
 p=Path(p).absolute();d=hashlib.sha256();size=0
 with p.open('rb')as f:
  for b in iter(lambda:f.read(1048576),b''):
   if time.monotonic()-START>120:raise TimeoutError('source-metadata-freeze120')
   d.update(b);size+=len(b)
 return{'path':str(p),'realpath':str(p.resolve()),'bytes':size,'sha256':d.hexdigest()}
source=json.loads((LONGER/'plan.json').read_text());witness=pin(H/'source-witnesses.json');w=json.loads(Path(witness['path']).read_text());seal=json.loads(Path(w['sourceSeal']['path']).read_text());snapshot=json.loads((H/'snapshot-map.json').read_text());strict=pin(LONGER/'results/post-ownership604/aggregate.json')
oldPins={x['path']:x for x in source['allInputs']}
for x in snapshot['externalSourcePins']:
 if Path(x['path']).name in ['engine.ts','registration.ts']and(x['path']not in oldPins or x['sha256']!=oldPins[x['path']]['sha256']):raise ValueError('same-actual-readiness-runtime-source-required:'+x['path'])
inputs=[pin(p)for p in sorted(H.rglob('*'))if p.is_file()and not any(x in ['results','__pycache__']for x in p.relative_to(H).parts)and p.name not in ['plan.json','analysis-admission.json']];inputs.extend(snapshot['externalSourcePins']);inputs.extend([pin(LONGER/'prefix.mjs'),pin(LONGER.parent/'profile.mjs')])
# Explicit helper imports, actual creation evidence and old completed strict baseline.
# LONGER is .../repo/experiments/native-high-detail-profile/config-budget-ablation/longer20hz.
root=LONGER.parents[3]
inputs.extend(pin(root/'experiments/original-flow-packaged-replay'/n)for n in ['stage.py','resources.py'])
metadata=[w['sourceSummary'],w['sourceSeal'],w['sourcePlan'],w['sourceManifest'],strict,pin(LONGER/'results/post-ownership604/publication.json'),pin(LONGER/'results/runtime-ownership604/publication.json')]
# Tool hashes include the compiler implementation and the declarations used by source-only type checks.
prior=json.loads((LONGER.parent/'readiness/plan.json').read_text());node=prior['tools']['node'];toolbase=Path('/workspace/scratch/indoor-runtime/node_modules');tools={'node':node,'python':source['tools']['python'],'esbuild':pin(toolbase/'esbuild/bin/esbuild'),'tsc':pin(toolbase/'typescript/lib/tsc.js')};toolpins=list(tools.values())
for prefix in [toolbase/'typescript/lib',toolbase/'@types/node',toolbase/'undici-types']:
 for file in sorted(prefix.rglob('*')):
  if file.is_file()and(file.suffix in ['.ts','.json']or file.name in ['_tsc.js','typesMap.json']):toolpins.append(pin(file))
unique={x['path']:x for x in [*inputs,*metadata,*toolpins]}
# raw source bytes are intentionally NOT opened by this source-only freeze.
cases=[{'name':name,'kind':kind,'rate':'source20Hz','step':1,'expected':count,'authority':'provided-TUMVI-room1-calibration-no-phone-authority/high-detail-v1','rows':seal['cases'][name]['rows']}for name,kind,count in [('source20Hz-empty','empty',1),('source20Hz-frozen','frozen',2),('source20Hz-prefix101','prefix101',101),('source20Hz-prefix201','prefix201',201),('source20Hz-nominal601','nominal',601)]]
byname={x['name']:x['rows']for x in cases};rawComparisons=[]
for c in source['prefixComparisons']:
 rawComparisons.append({'name':c['name'],'left':byname[c['left']],'right':byname[c['right']]if c['right']in byname else source['sealedPrefixes'][c['right']],'count':c['count'],'leftCount':c['leftCount'],'rightCount':c['rightCount']})
data={x['path']:{**x,'realpath':str(Path(x['path']).resolve())}for x in [*[x['rows']for x in cases],*source['sealedPrefixes'].values()]}
plan={'schema':'longer20Hz-exact-v2-prospective-post-plan/v1','status':'SOURCE-PREPARED-CONTROLS-BUNDLE-AND-NUMERICAL-HELD','executionRoot':str(H),'publishedPolicyCommit':'edea00b1','policyCodeByteIdentical':True,'strictReadinessRuntimeEngineSourceMatchesPriorCompletedPost':True,'typeOnlyImportsNewlyPinnedForSourceTypes':True,'controlsMayParseRawRows':False,'sourcePreparationDoesNotAuthorizeNumericalRead':True,'requiresSeparateRootNumericalLease':True,'cases':cases,'witnesses':witness,'runtimeSummary':w['sourceSummary'],'originalSourcePlan':w['sourcePlan'],'manifest':w['sourceManifest'],'strictPostAggregate':strict,'policies':['originalStrict','originalStrictAndSurviving','acceptedBudgetV1AndSurviving','acceptedBudgetV2AndSurviving'],'primaryComparison':['originalStrict','acceptedBudgetV2AndSurviving'],'expectedCounts':{'decodedRows':906,'policyDecisions':3624,'fixedQueries':14448,'readyQueries':18060,'policyPrefixRecords':1612,'fixedPrefixRecords':6448,'readyPrefixRecords':8060,'rawPrefixRecords':705},'freshPrefixPairs':[{'longer':'source20Hz-nominal601','shorter':'source20Hz-prefix101','count':101},{'longer':'source20Hz-nominal601','shorter':'source20Hz-prefix201','count':201},{'longer':'source20Hz-prefix201','shorter':'source20Hz-prefix101','count':101}],'rawPrefixComparisons':rawComparisons,'schedules':[[0,50],[33,100],[33,150],[33,200]],'readinessVariants':['normal','missing-second','late-second','same-page-second','wrong-second'],'minimumChordM':.5,'strictPreservation':{'601conditional':274,'601idealAndWrongMaps':166,'601mapRange':[142,307],'601firstLost':308,'601lostTailQueries':293,'201idealAndWrongMaps':59,'101allMaps':0,'all12FixedOutputsZero':True,'allStrictSummariesExact':True},'GTRead':False,'estimatorExecution':False,'WasmExecution':False,'rawPacketRewrite':False,'appOrDefaultChange':False,'thresholdChange':False,'noReentry':True,'physicalAccuracy':None,'oracleFixesNotPhysicalUsability':True,'sourceClockMapping':None,'analysisBundleName':'analysis.cjs','expectedControls':16,'nodeTypeRoots':str(toolbase/'@types'),'tools':tools,'pins':list(unique.values()),'dataPins':list(data.values()),'rawDataByteChecks':'deferred until numerical resource-granted pre/post guards; no raw rows parsed during source freeze','controlBounds':{'wholeSeconds':120,'workSeconds':100,'NodeHeapMiB':384,'sampledOwnedRssBudgetBytes':536870912},'prepareBounds':{'wholeSeconds':60,'childSeconds':40,'sampledOwnedRssBudgetBytes':536870912},'analysisBounds':{'wholeSeconds':180,'childSeconds':150,'NodeHeapMiB':384,'ownPhysicalEngineeringEstimateBytes':1342177280,'minorReserveMinimumBytes':536870912,'notQuotaOrReservation':True},'watchSeconds':.5,'sharedConservativeLimitBytes':16106127360,'tmpMinimumBytes':536870912,'overlayMinimumBytes':134217728,'sampledOutputMaximumBytes':67108864,'cleanup':'fresh subreaper, per-command group cleanup, final owned/group absence, actual exit/outer duration required'}
(H/'plan.json').write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'planSha256':pin(H/'plan.json')['sha256'],'sourceMetadataAndToolPins':len(unique),'rawOpaquePinsDeferred':len(data),'sourceFreezeSeconds':time.monotonic()-START,'noControlsTypesBundleOrNumericalExecuted':True}))
