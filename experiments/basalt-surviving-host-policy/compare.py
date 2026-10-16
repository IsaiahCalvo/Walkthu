"""MIT. Every sealed old/new sanitized consumer verdict, no pose/coordinate parsing."""
from pathlib import Path
import hashlib,json,sys
plan=json.loads(Path(sys.argv[1]).read_bytes());folder=Path(sys.argv[2]);old=Path(plan['baseline_output']);baseline=json.loads((old/'summary.json').read_bytes());new=json.loads((folder/'summary.json').read_bytes());assert new['status']=='passed-leaf-analysis-only'and new['queries']==new['certificate_valid']==1202 and new['prefix_exact']==202
result={'schema':'walkthu-surviving-host-all-verdict-comparison/v2','baseline_summary_sha256':hashlib.sha256((old/'summary.json').read_bytes()).hexdigest(),'new_summary_sha256':hashlib.sha256((folder/'summary.json').read_bytes()).hexdigest(),'expected_queries':1202,'compared':0,'profiles':{},'oldPoliciesChanged':False,'physicalContinuityQualified':False,'GTRead':False,'poseValuesExported':False}
for label in ['tracking240','exploratory480']:
 a=(old/(label+'-decisions.jsonl')).read_bytes();b=(folder/(label+'-decisions.jsonl')).read_bytes();assert hashlib.sha256(a).hexdigest()==baseline['cases'][label]['decision_sha256'];assert hashlib.sha256(b).hexdigest()==new['cases'][label]['decision_sha256'];aa=[json.loads(v)for v in a.splitlines()];bb=[json.loads(v)for v in b.splitlines()];assert len(aa)==len(bb)==601;transitions={};changed=[];intervals=[]
 for i,(x,y)in enumerate(zip(aa,bb)):
  assert x['index']==y['index']==i and x['original_strict_state']==y['original_strict_state']and x['recomputed_strict_state']==y['recomputed_strict_state'];key=x['status']+' -> '+y['status'];transitions[key]=transitions.get(key,0)+1
  if x!=y:changed.append(i)
  if y['strictAndCandidate']or y['conditionalReentry']:
   if intervals and intervals[-1]['last']==i-1:intervals[-1]['last']=i;intervals[-1]['queries']+=1
   else:intervals.append({'first':i,'last':i,'queries':1})
 result['profiles'][label]={'queries':601,'old':baseline['cases'][label],'new':new['cases'][label],'all_status_transitions':transitions,'changed_verdict_queries':len(changed),'first_changed_index':changed[0]if changed else None,'eligible_intervals':intervals,'verdict_at156':{'old':{k:aa[156][k]for k in ['status','reason','eligible','strictAndCandidate','conditionalReentry']},'new':{k:bb[156][k]for k in ['status','reason','eligible','strictAndCandidate','conditionalReentry']}}};result['compared']+=601
assert result['compared']==1202;Path(sys.argv[3]).write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'compared':1202,'first_intervals':{k:v['eligible_intervals'][:1]for k,v in result['profiles'].items()},'exploratory156':result['profiles']['exploratory480']['verdict_at156']}))
