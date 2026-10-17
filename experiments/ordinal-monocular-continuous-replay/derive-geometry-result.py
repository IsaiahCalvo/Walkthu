# SPDX-License-Identifier: MIT
"""Safe aggregate projection of sealed actual geometry rows. Never emits coordinates."""
import hashlib,json,pathlib,sys
HERE=pathlib.Path(__file__).resolve().parent
plan=json.loads((HERE/'geometry-plan.json').read_text())
out=pathlib.Path(sys.argv[1]);cases=[]
for case in plan['cases']:
 path=out/(case['name']+'.geometry.jsonl');body=path.read_bytes();firstseed=None;firstpose=None;firstlost=None;count=0;consumed=0
 for line in body.splitlines():
  row=json.loads(line);value=row['output'];i=row['input']['readOrdinal'];count+=1
  if value.get('sourceCurrent')is not None:consumed+=1
  if value['phase']=='provisional-seed'and firstseed is None:
   firstseed={'readOrdinal':i,'anchorReadOrdinal':value['seed']['anchorReadOrdinal'],'landmarks':value['landmarks']}
  if value['pose']is not None and firstpose is None:firstpose=i
  if value['phase']=='lost'and firstlost is None:
   firstlost={'readOrdinal':i,'reason':value['reason'],'counts':value.get('counts'),'actualPnPCalls':value['actualPnPCalls']}
 assert count==case['count']
 cases.append({'case':case['name'],'rows':count,'geometryCurrentSourceCount':consumed,'firstSeed':firstseed,'firstPoseReadOrdinal':firstpose,'firstLost':firstlost,'journalSha256':hashlib.sha256(body).hexdigest(),'journalBytes':len(body)})
result={'schema':'continuous305-safe-geometry-derived/v1','cases':cases,'geometryRows':sum(c['rows']for c in cases),'noneOfSeedPoseOrPointCoordinatesEmitted':True,'automaticReseed':False,'metricScaleUpAndWalkingHeading':'unknown','authoritativeDTOsConsumedByBinding':305,'note':'After sticky loss, later binding input is still consumed but actual tracker refuses further current acceptance. No recovery or trajectory accuracy claim.'}
print(json.dumps(result,indent=2))
