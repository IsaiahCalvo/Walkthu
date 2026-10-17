"""MIT. Freeze source/opaque inputs only; no pose/GT parsing or evaluator execution."""
from pathlib import Path
import hashlib,json,re,time
START=time.monotonic();H=Path(__file__).resolve().parent
sha=lambda b:hashlib.sha256(b).hexdigest()
def pin(p):
 p=Path(p).absolute();b=p.read_bytes()
 if time.monotonic()-START>120:raise TimeoutError('source-freeze120')
 return{'path':str(p),'realpath':str(p.resolve()),'bytes':len(b),'sha256':sha(b)}
base=H.parents[1];streams=[];pins=[]
for config,source in [('config7',base/'public-worker'),('config15',H.parent)]:
 result=source/'results'/('public-first'if config=='config7'else'runtime-corrected');seal=json.loads((result/'external-output-seal.json').read_text());plan=json.loads((source/'plan.json').read_text());runtime=json.loads((source/'runtime-plan.json').read_text());summary=seal['summary'];manifest=runtime['manifest']
 pins.extend([pin(result/'publication.json'),pin(result/'external-output-seal.json'),pin(source/'plan.json'),pin(source/'runtime-plan.json'),summary,manifest])
 for rate,step in [('source20Hz',1),('authored10Hz',2)]:
  stream={'label':config+'-'+rate,'configuration':config,'rate':rate,'step':step,'sourcePlan':pin(source/'plan.json'),'summary':summary,'manifest':manifest}
  for kind,count in [('nominal',201),('prefix',101)]:
   spec=seal['cases'][rate+'-'+kind];assert spec['completed']==count and spec['expected']==count;stream[kind]={'caseName':rate+'-'+kind,'count':count,'rows':spec['rows']};pins.append(spec['rows'])
  streams.append(stream)
# Resolve every transitive TS source, including unchanged original authored controls.
queue=[H/'controls.ts',H/'cli.ts'];seen={}
while queue:
 p=queue.pop().resolve()
 if str(p)in seen:continue
 b=p.read_bytes();seen[str(p)]=pin(p)
 for spec in re.findall(r'''(?:from\s*|import\s*)['"]([^'"]+)['"]''',re.sub(r'import\s+type\b[^;]+;','',b.decode())):
  if spec.startswith('node:'):continue
  q=Path(spec)if spec.startswith('/')else p.parent/spec
  targets=[q,*[Path(str(q)+e)for e in ['.ts','.mjs','.js','.cjs']],q/'index.ts']
  found=next((x for x in targets if x.is_file()),None)
  if found is None:raise ValueError('unresolved-source-import:'+str(spec))
  queue.append(found)
pins.extend(seen.values());pins.extend(pin(p)for p in sorted(H.iterdir())if p.is_file()and p.name!='plan.json')
root=H.parents[3];pins.extend(pin(root/'experiments/original-flow-packaged-replay'/n)for n in ['stage.py','resources.py'])
tools={'node':pin('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'),'esbuild':pin('/workspace/scratch/indoor-runtime/node_modules/@esbuild/linux-x64/bin/esbuild')};pins.extend(tools.values())
pins.extend(pin(Path('/workspace/scratch/indoor-runtime')/n)for n in ['packages/shared/src/indoor/types.ts','apps/web/src/components/viewer/indoor-tracking/indoor-tracking-panel.tsx'])
for x in pins:x.setdefault('realpath',str(Path(x['path']).resolve()))
unique={x['path']:x for x in pins};plan={'schema':'high-detail-prospective-readiness-plan/v1','status':'UNRUN','executionRoot':str(H),'streams':streams,'variants':['normal','missing-second','late-second','same-page-second','wrong-second'],'minimumChordM':.5,'firstFix':'first CURRENT strict eligible source query','secondFix':'first later CURRENT strict eligible source query at least.5m from the first','noReentry':True,'noRetrospectiveEntranceFix':True,'noSavedTieBinding':True,'oracleFixturesNotPhysicalFixes':True,'syntheticSimilarity':{'scalePxPerM':50,'pageSizePx':1000,'firstPct':[.5,.5],'rotation':0,'noClipping':True},'expectedControls':26,'sourceRecords':1208,'engineQueries':6040,'independentPrefixRecordComparisons':2020,'wholeSeconds':180,'nodeHeapMiB':256,'ownEstimateBytes':536870912,'minorReserveBytes':536870912,'runtimeThresholdsUnchanged':True,'fixedScheduleResultsUnchanged':True,'GTRead':False,'WasmExecution':False,'tools':tools,'pins':list(unique.values())}
(H/'plan.json').write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'planSha256':sha((H/'plan.json').read_bytes()),'pins':len(unique),'streams':len(streams),'expectedControls':26,'sourceRecords':1208,'engineQueries':6040,'freezeSeconds':time.monotonic()-START}))
