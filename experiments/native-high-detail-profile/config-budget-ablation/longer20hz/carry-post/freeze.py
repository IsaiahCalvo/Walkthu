"""MIT. Freeze source and existing opaque seals only; never parse scientific rows."""
from pathlib import Path
import hashlib,json,time
H=Path(__file__).resolve().parent;OLD=H.parent/'v2-post';ROOT=Path('/workspace/scratch/indoor-runtime');began=time.monotonic()
def pin(p):
 p=Path(p).absolute();h=hashlib.sha256();n=0
 with p.open('rb')as f:
  for b in iter(lambda:f.read(1048576),b''):
   if time.monotonic()-began>60:raise TimeoutError('source-freeze60')
   h.update(b);n+=len(b)
 return {'path':str(p),'realpath':str(p.resolve()),'bytes':n,'sha256':h.hexdigest()}
old=json.loads((OLD/'plan.json').read_text());pins={x['path']:x for x in old['pins']}
for name,x in list(pins.items()):
 current=pin(x['path'])
 if any(current[k]!=v for k,v in x.items()):raise ValueError('existing-source-context-drift:'+x['path'])
 # Some historical metadata pins lacked realpath. Preserve every declared field
 # and add its current exact realpath under this new prospective authority.
 pins[name]=current
for p in H.rglob('*'):
 if p.is_file()and not any(x in ['results','__pycache__']for x in p.relative_to(H).parts)and p.name not in ['plan.json','analysis-admission.json','source-publication.json']:pins[str(p)]=pin(p)
extra=[OLD/'plan.json',OLD/'analysis-admission.json',OLD/'results/numerical-completed/publication.json',OLD/'results/numerical-completed/summary.json',ROOT/'packages/shared/src/indoor/translation-direction.ts',ROOT/'packages/shared/src/indoor/translation-direction.LICENSE',ROOT/'apps/web/src/components/viewer/indoor-tracking/movement-estimate.ts',ROOT/'apps/mobile/src/features/capture/original-flow-viewer-source.ts',ROOT/'docs/research/carry-public-qualification/README.md',ROOT/'experiments/carry-public-qualification/freeze.json',ROOT/'experiments/carry-public-qualification/production-chain.test.ts',ROOT/'experiments/carry-public-qualification/catalog.py']
for p in extra:pins[str(p)]=pin(p)
plan={'schema':'longer20Hz-carry-display-sealed-post-plan/v1','status':'SOURCE-FROZEN-ALL-CONTROLS-TYPES-BUNDLE-NUMERICAL-HELD','executionRoot':str(H),'inheritedSourcePlan':pin(OLD/'plan.json'),'pins':list(pins.values()),'dataPins':old['dataPins'],'tools':old['tools'],'nodeTypeRoots':old['nodeTypeRoots'],'policies':['originalStrict','acceptedBudgetV2AndSurviving'],'eventArms':['research-events-unchanged','mobile-short-version-compatible'],'cases':old['cases'],'schedules':old['schedules'],'readinessVariants':old['readinessVariants'],'expectedControls':8,'typecheckScopes':{'ES2017':['observer.ts','movement-estimate.ts'],'ES2022':['controls.ts','replay.ts','unchanged transitive Node research evaluators']},'expectedCounts':{'decodedRows':906,'policySamples':1812,'carryQueries':32616,'engineRecordsPreserved':32616,'carryPrefixRecords':14508,'rawPrefixRecords':705},'freshPrefixPairs':old['freshPrefixPairs'],'rawPrefixComparisons':old['rawPrefixComparisons'],'minimumFixSeparationM':.5,'productionHelperDefaultsUnchanged':{'minDisplacementM':.25,'maxGapMs':1000,'maxReceiptAgeMs':1000,'maximumIdentifierLength':256},'unchangedResearchEventArmMayBeUnavailable':True,'companionOnlyProviderVersionChange':'OriginalFlow-generic-observed-reactor:<exact existing backend artifact SHA>','shortProviderVersionIsNotOwnerRestartOrClockIdentity':True,'fullIndependentCreationAndProfileSidecarRequired':True,'everyCorrespondingEngineAndFixRecordExact':True,'walkingDirection':None,'phoneYawUsed':False,'bodyCarry':None,'covariance':None,'angularAccuracy':None,'acquisitionFreshness':None,'sourceToHostMapping':None,'rawSourceTargetsAndConsumedSeparateFromAuthoredReceiptSchedule':True,'oldStrict166AndFixedZerosNotRewritten':True,'prior21ProductionChainTestsNotRepeated':True,'WasmExecution':False,'estimatorExecution':False,'GTRead':False,'newThresholdPolicyAppOrDefaultChange':False,'controlBounds':{'wholeSeconds':120,'workSeconds':100,'NodeHeapMiB':384,'sampledOwnedRssBudgetBytes':536870912},'prepareBounds':{'wholeSeconds':60,'childSeconds':40,'sampledOwnedRssBudgetBytes':536870912},'analysisBounds':{'wholeSeconds':180,'childSeconds':150,'NodeHeapMiB':384,'sampledOwnedRssBudgetBytes':1342177280,'minorReserveMinimumBytes':536870912,'notQuotaOrReservation':True},'independentOuterTimeout':old['independentOuterTimeout'],'sharedConservativeLimitBytes':16106127360,'watchSeconds':.5,'tmpMinimumBytes':536870912,'overlayMinimumBytes':134217728,'sampledOutputMaximumBytes':67108864,'numericalLease':'REQUIRES-ROOT-REVIEW-AND-FRESH-RESOURCE-GRANT','numericOutputClaimsUnknownBeforeExecution':True}
(H/'plan.json').write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'planSha256':pin(H/'plan.json')['sha256'],'sourceMetadataToolPins':len(pins),'opaqueRawPins':len(plan['dataPins']),'rowsRead':False,'controlsOrBundleOrNumericalExecuted':False}))
