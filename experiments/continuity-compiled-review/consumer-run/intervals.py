"""Original MIT. Post-terminal aggregate of already sanitized verdicts only; never original raw rows."""
from pathlib import Path
import hashlib,json,sys
folder=Path(sys.argv[1]);summary=json.loads((folder/'summary.json').read_bytes());assert summary['status']=='passed-leaf-analysis-only'
result={'schema':'walkthu-continuity-sanitized-intervals-v1','profiles':{},'coordinatesRead':False,'rawRowsRead':False,'mapRegistrationEvaluated':False}
for label,spec in summary['cases'].items():
 p=folder/(label+'-decisions.jsonl');body=p.read_bytes();assert hashlib.sha256(body).hexdigest()==spec['decision_sha256'];rows=[json.loads(s)for s in body.splitlines()];assert len(rows)==601 and all(r['index']==i for i,r in enumerate(rows));profiles={}
 for field in ['strictAndCandidate','conditionalReentry','eligible']:
  intervals=[]
  for i,r in enumerate(rows):
   assert type(r[field])is bool
   if not r[field]:continue
   if intervals and intervals[-1]['lastIndex']==i-1:intervals[-1]['lastIndex']=i;intervals[-1]['queries']+=1
   else:intervals.append({'firstIndex':i,'lastIndex':i,'queries':1})
  profiles[field]={'totalQueries':sum(v['queries']for v in intervals),'intervals':intervals,'firstInterval':intervals[0]if intervals else None}
 assert profiles['strictAndCandidate']['totalQueries']==spec['initial_actual_strict_AND'];assert profiles['conditionalReentry']['totalQueries']==spec['conditional_reentry_candidates']
 result['profiles'][label]=profiles
Path(sys.argv[2]).write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result))
