#!/usr/bin/env python3
"""MIT. Metadata/source-only NEW candidate binding after separately admitted base preparation."""
import argparse,hashlib,json,math,uuid
from pathlib import Path
HERE=Path(__file__).resolve().parent

def read_json(path,expected):
    raw=Path(path).read_bytes()
    if hashlib.sha256(raw).hexdigest()!=expected:raise ValueError('explicit-metadata-pin-required')
    return json.loads(raw)
def pin(path):
    p=Path(path).absolute();raw=p.read_bytes()
    return {'path':str(p),'realpath':str(p.resolve(strict=True)),'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}
def complete_API_budget(summary,tool):
    reported=summary['actual_Bash_time_p_s']
    if type(reported)not in (int,float)or not math.isfinite(reported)or not 0<=reported<360:
        raise ValueError('actual-complete-Bash-API-budget-required')
    return {'complete_Bash_reported_seconds':reported,'reported_resolution_seconds':.01,
        'scope':'Bash time -p around the entire observer invocation, including startup/postchecks/publication; reported to hundredths.',
        'legacy_partial_observer_interval_seconds':tool.get('actual_whole_s'),
        'legacy_partial_scope':'After-import observer prelaunch through child wait only; diagnostic, not budget admission.'}

def join_tested_sources(plan,tested):
    prefix=str(Path(plan['source_root']).absolute())+'/'
    selected=[p for p in plan['inputs']if p['path'].startswith(prefix)and Path(p['path']).suffix in ('.kt','.java')]
    required={'ModelDirectory.kt','NativeCalls.kt','NativeBasaltClient.kt','NativeBasaltService.kt'}
    if not required<={Path(p['path']).name for p in selected}:raise ValueError('current-production-source-closure-required')
    joined={}
    for item in selected:
        if item['path']not in tested or any(item[k]!=tested[item['path']][k]for k in ('realpath','bytes','sha256')):
            raise ValueError('same-actual-tested-production-source-required:'+Path(item['path']).name)
        joined[item['path']]=item['sha256']
    return joined

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for key in ('base-plan','base-plan-sha256','API-publication-root','API-publication-sha256','output'):parser.add_argument('--'+key,required=True)
    a=parser.parse_args();plan=read_json(a.base_plan,a.base_plan_sha256);evidence=Path(a.API_publication_root)
    publication=read_json(evidence/'publication.json',a.API_publication_sha256)
    pins=[]
    for name,expected in publication['files'].items():
        if Path(name).name!=name:raise ValueError('API-evidence-sibling-only')
        p=pin(evidence/name)
        if p['sha256']!=expected['sha256']or p['bytes']!=expected['bytes']:raise ValueError('API-evidence-body-mismatch')
        pins.append(p)
    summary=read_json(evidence/'summary.json',publication['files']['summary.json']['sha256'])
    tool=read_json(evidence/'caller-tool-observation.json',publication['files']['caller-tool-observation.json']['sha256'])
    receipt=read_json(evidence/'receipt.json',publication['files']['receipt.json']['sha256'])
    timing=complete_API_budget(summary,tool)
    if (summary['actual_tool_exit']!=0 or summary['actual_API_scenarios']!=2 or tool['actual_runner_exit']!=0
        or tool['status']!='passed'or tool['source_pre_post_held']is not True
        or receipt['status']!='passed'or receipt['source_final_held']is not True or receipt['remaining_owned']!=[]
        or not all(receipt['group_absence'].values())or not all(v==0 for v in tool['resources_after']['events'].values())):
        raise ValueError('actual-cached-API-source-evidence-required-no-runtime-inference')
    tested=read_json(evidence/'actual-class-source-pins.json',publication['files']['actual-class-source-pins.json']['sha256'])['tested_production_source_closure']
    joined=join_tested_sources(plan,tested)
    if plan['schema']!='walkthu-dual-ABI1-service-and-direct-JNIv2-build/v1'or plan['production_v2_gate_or_registry_modified']is not False:
        raise ValueError('actual-ABI1-and-standalone-V2-only')
    derivation=json.loads((HERE/'derivation.json').read_bytes());own=[pin(p)for p in HERE.iterdir()if p.is_file()]
    builder=pin(HERE/'build.py')
    if builder['sha256']!=derivation['candidate_sha256']:raise ValueError('frozen-candidate-source-required')
    plan.update(schema='walkthu-model-directory-dual-smoke-candidate/v1',release=False,
        status='UNRELEASED-new-source-binding-requires-root-source-audit-and-build-lease',
        output_root='/workspace/scratch/native-basalt-android-smoke-external/model-directory-'+uuid.uuid4().hex,
        candidate_builder=builder,candidate_root=str(HERE),proposed_bounds=derivation['candidate_bounds'],
        actual_cached_API_publication_sha256=a.API_publication_sha256,actual_cached_API_timing=timing,actual_tested_selected_production_sources_sha256=joined,Android_execution=False)
    plan['inputs']+=own+pins+[pin(a.base_plan),pin(evidence/'publication.json')]
    plan['inputs']=list({p['path']:p for p in plan['inputs']}.values())
    with Path(a.output).open('x')as out:out.write(json.dumps(plan,indent=2,sort_keys=True)+'\n')
    print(json.dumps({'status':plan['status'],'plan':pin(a.output),'native_runtime_qualified':False}))
if __name__=='__main__':main()
