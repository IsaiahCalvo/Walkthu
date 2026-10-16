"""Original MIT. Post-only solver metadata projection; no poses, GT, estimator or candidate rewrite."""
import argparse,collections,hashlib,json,math,signal,time
from pathlib import Path
from classify import classify

def pin(p):
    p=Path(p)
    if p.is_symlink()or not p.is_file()or p.stat().st_size>32*1024**2:raise ValueError('bounded-regular-input')
    b=p.read_bytes();return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
def read(entry):
    if pin(entry['path'])!={k:entry[k]for k in['bytes','sha256']}:raise ValueError('immutable-input-changed')
    return Path(entry['path']).read_bytes()
def ns(v):
    if not isinstance(v,str)or not v.isascii()or not v.isdecimal()or str(int(v))!=v or not 0<=int(v)<=2**63-1:raise ValueError('exact-int64-ns')
    return int(v)
def ranges(values):
    result=[]
    for i in values:
        if result and result[-1][1]+1==i:result[-1][1]=i
        else:result.append([i,i])
    return result

def analyze_case(body,queries,budget,scope):
    if not body.endswith(b'\n'):raise ValueError('sealed-complete-JSONL')
    lines=body.splitlines()
    if len(lines)!=queries or queries>601:raise ValueError('fixed-query-denominator')
    category=collections.defaultdict(list);cross=collections.Counter();accepted=collections.Counter();states=collections.Counter();cost_increases=0;first_loss=None;after_loss_converged=0;prefix=[];previous=-1
    for i,line in enumerate(lines):
        if len(line)>1048576:raise ValueError('bounded-row')
        row=json.loads(line,parse_constant=lambda _:(_ for _ in()).throw(ValueError('nonfinite-JSON')))
        raw=row['input'];d=row['output'];p=row['provider'];target=ns(raw['source_ns']);available=ns(raw['available_source_ns'])
        if type(raw['source_camera_index'])is not int or raw['source_camera_index']!=i or target<=previous or not isinstance(d,dict):raise ValueError('fixed-nominal-emission-order')
        consumed=ns(d['consumed_imu_ns'])
        if d['target_ns']!=raw['source_ns']or not target<=consumed<=min(available,target+10000000)or ns(d['maximum_consumed_imu_gap_ns'])>20000000 or type(d['revision'])is not int or d['revision']!=0:raise ValueError('current-raw-source-consumption-revision')
        if any(d[k]!=v for k,v in scope.items())or d.get('native_qualified_position')is not False or d.get('synthetic_support_eligible')is not False:raise ValueError('exact-public-source-scope')
        r=classify(d,budget);c=r['category'];category[c].append(i);state=p['state']
        if state not in['waiting','conditional','lost']or(state=='conditional')!=(p['candidate']is not None):raise ValueError('recorded-provider-state-shape')
        if state=='lost'and first_loss is None:first_loss=i
        states[state]+=1
        visual=(type(d.get('support_count'))is int and d['support_count']>=30 and type(d.get('persistent_ids'))is int and d['persistent_ids']>=30 and type(d.get('pixel_bbox_area_ratio'))in[int,float]and math.isfinite(d['pixel_bbox_area_ratio'])and d['pixel_bbox_area_ratio']>=.05)
        cross[(c,'originalVisualPass'if visual else'originalVisualFail',state)]+=1
        if r['acceptedAttempts']is not None:accepted[(c,str(r['acceptedAttempts']))]+=1
        linear=d['source_support_observer'].get('linearizations')or[]
        if any(b['linearization_error']>a['linearization_error']for a,b in zip(linear,linear[1:])):cost_increases+=1
        if state=='lost'and i!=first_loss and c=='converged':after_loss_converged+=1
        # This stays in memory for prefix comparison; raw clocks are not exported.
        prefix.append({'index':i,'targetNs':raw['source_ns'],'consumedNs':d['consumed_imu_ns'],'class':r,'visualPass':visual,'providerState':state})
        previous=target
    return {'queries':queries,'categories':{k:{'count':len(v),'inclusiveIndexRanges':ranges(v)}for k,v in category.items()},
        'categoryVisualProviderCrossCounts':[{'category':k[0],'originalVisualGate':k[1],'recordedProviderState':k[2],'queries':v}for k,v in sorted(cross.items())],
        'acceptedAttemptCountHistogram':[{'category':k[0],'acceptedAttempts':int(k[1]),'queries':v}for k,v in sorted(accepted.items())],
        'recordedProviderStates':dict(states),'firstRecordedProviderLoss':first_loss,'convergedAfterRecordedLoss':after_loss_converged,
        'outerLinearizationCostIncreaseQueries':cost_increases,'costIsMixedRobustVisualImuBiasPriorNotPixelHealth':True,
        'counterfactualCandidatesProduced':False,'rawCoordinatesExported':False,'allTrialCostsFinite':None,'restorationEqualityVerified':None},prefix

def main():
    cli=argparse.ArgumentParser();cli.add_argument('--plan',required=True);cli.add_argument('--sha256',required=True);cli.add_argument('--output',required=True);args=cli.parse_args();start=time.monotonic()
    if pin(args.plan)['sha256']!=args.sha256:raise ValueError('caller-pinned-plan-required')
    plan=json.loads(Path(args.plan).read_text());signal.signal(signal.SIGALRM,lambda *_:(_ for _ in()).throw(TimeoutError('post-only30s')));signal.alarm(30)
    if plan['protocol']!='walkthu-basalt-optimizer-admission-plan/v1'or plan['GTRead']is not False or plan['estimatorRerun']is not False:raise ValueError('post-only-plan')
    for source in plan['sources']:read(source)
    receipt=json.loads(read(plan['receipt']));manifest=json.loads(read(plan['sourceManifest']))
    if receipt['status']!='failed'or receipt['cleanup']['group_absent']is not True or receipt['cleanup']['remaining_owned']!=[]or receipt['GTRead']is not False:raise ValueError('sealed-failed-source-required')
    config=manifest['profile']['files']['config.json']
    if hashlib.sha256(config.encode()).hexdigest()!=plan['configSha256']or json.loads(config)['value0']['config.vio_max_iterations']!=plan['configMaxIterations']:raise ValueError('actual-config-budget-pin')
    bodies={k:read(v['rows'])for k,v in plan['cases'].items()};cases={};prefixes={}
    for name,selection in plan['cases'].items():cases[name],prefixes[name]=analyze_case(bodies[name],selection['queries'],plan['configMaxIterations'],plan['scope'])
    if prefixes['nominal'][:len(prefixes['prefix'])]!=prefixes['prefix']:raise ValueError('causal-solver-classification-prefix')
    for source in plan['sources']:read(source)
    for case in plan['cases'].values():read(case['rows'])
    read(plan['receipt']);read(plan['sourceManifest'])
    result={'protocol':'walkthu-basalt-optimizer-admission-post-only/v1','status':'completed-metadata-projection','elapsed_s':time.monotonic()-start,'plan_sha256':args.sha256,'sourceStageStatus':'failed','cases':cases,'classificationPrefixExact':len(prefixes['prefix']),'classificationPrefixExpected':plan['cases']['prefix']['queries'],'GTRead':False,'estimatorRerun':False,'providerOrGeometryRulesChanged':False,'candidateOutput':None,'physicalAccuracy':None,'rawConvergedFlagsPreserved':True,'interpretation':'Termination metadata is not candidate eligibility. No baseline is reclassified or revived; accepted-step budget class is advisory only.'}
    target=Path(args.output);target.parent.mkdir(parents=True,exist_ok=True)
    with target.open('x')as f:json.dump(result,f,indent=2,allow_nan=False);f.write('\n')
    signal.alarm(0);print(json.dumps({'status':result['status'],'elapsed_s':result['elapsed_s'],'output_sha256':pin(target)['sha256']}))
if __name__=='__main__':main()
