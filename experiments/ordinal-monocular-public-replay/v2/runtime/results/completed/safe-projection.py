"""Descriptive sealed-row lengths/states only, no pose values/GT or new estimator operation."""
import collections,hashlib,json,pathlib
BASE=pathlib.Path('/workspace/scratch/native-basalt-v2-android-api-external/bab9583e-b8bd-40f7-9eae-0be6971a5ecf')
summary=json.loads((BASE/'summary.json').read_text());result={'schema':'ordinal-public185-sealed-feature-count-projection/v1','source_summary_sha256':hashlib.sha256((BASE/'summary.json').read_bytes()).hexdigest(),'threshold':{'minMatches':24,'source':'unchanged bootstrap/v2 POLICY, necessary count only not geometric admission'},'GT_or_images_opened':False,'new_numerical_estimator_execution':False,'cases':[]}
for case in summary['cases']:
 counts=collections.Counter();states=collections.Counter();reasons=collections.Counter();groups={'budget0_15':[],'after_budget16_plus':[]};headers=None;rows=0
 with(BASE/(case['name']+'.jsonl')).open('rb')as stream:
  for ordinal,line in enumerate(stream):
   assert hashlib.sha256(line).hexdigest()==case['rowsSha256'][ordinal],'exact-sealed-row'
   row=json.loads(line);n=len(row['input']['features']);assert n==len(row['localPort']['features']);assert row['input']['readOrdinal']==ordinal
   counts[n]+=1;states[row['localPort']['state']]+=1;reasons[row['output']['reason']]+=1;groups['budget0_15'if ordinal<16 else'after_budget16_plus'].append(n);headers=sorted(row['providedSource']);rows+=1
 def describe(values):return {'rows':len(values),'min':min(values)if values else None,'max':max(values)if values else None,'zero':sum(n==0 for n in values),'at_least_minMatches24_count_only':sum(n>=24 for n in values)}
 result['cases'].append({'name':case['name'],'rows':rows,'sealed_row_hashes_all_match':True,'feature_count_histogram':{str(k):v for k,v in sorted(counts.items())},'local_port_states':dict(states),'backend_reasons':dict(reasons),'all_rows':describe([n for n,count in counts.items()for _ in range(count)]),'original_budget_groups':{k:describe(v)for k,v in groups.items()},'header_fields':headers,'actual_dtype_or_minmax_in_header':False})
 assert rows==case['transactions']
path=pathlib.Path(__file__).with_name('feature-count-projection.json');path.write_text(json.dumps(result,indent=2,sort_keys=True)+'\n')
print(json.dumps({'cases':[{k:c[k]for k in ['name','feature_count_histogram','local_port_states','original_budget_groups']}for c in result['cases']],'vectors_printed':False}))
