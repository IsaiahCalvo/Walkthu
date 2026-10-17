"""MIT. NEW v3 resource-policy repair; preserves v2 source/proofs and old guests."""
import argparse,ast,contextlib,hashlib,importlib.util,io,json,shutil,sys
from pathlib import Path
from resource_margin import SHARED_FLOOR_BYTES,ROOT_CONCURRENT_GROWTH_BYTES

HERE=Path(__file__).resolve().parent
GROWTH=4820930560
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def one(s,a,b):
    if s.count(a)!=1:raise ValueError('exact-one-margin-anchor:'+a[:90])
    return s.replace(a,b)
def import_helper(s):return one(s,'import argparse','from resource_margin import require_margin, require_plan_policy\nimport argparse')

def amend_run(s):
    s=import_helper(s)
    s=one(s,"'failure_observation.py', 'forensic_destination.py',","'failure_observation.py', 'forensic_destination.py', 'resource_margin.py',")
    s=one(s,"        receipt['memory_before'] = memory()","        receipt['memory_before'] = memory()\n        receipt['root_initial_margin'] = require_margin(sum(receipt['memory_before']['stat'][k] for k in ('anon','shmem','kernel')), 4820930560)")
    s=one(s,"        counts = dict(line.split() for line in observed['events'].splitlines())","        receipt['root_runtime_margin'] = require_margin(estimate)\n        counts = dict(line.split() for line in observed['events'].splitlines())")
    s=one(s,'        projected = after_copy_baseline + 3758096384 + 268435456 + 134217728','        receipt["root_postcopy_margin"] = require_margin(after_copy_baseline, 3758096384 + 268435456 + 134217728)\n        projected = after_copy_baseline + 3758096384 + 268435456 + 134217728')
    s=one(s,"                before_oom = dict(line.split() for line in receipt['memory_before']['events'].splitlines())","                require_margin(sum(current['stat'][key] for key in ('anon','shmem','kernel')))\n                before_oom = dict(line.split() for line in receipt['memory_before']['events'].splitlines())")
    return s

def amend_verify(s):
    s=import_helper(s)
    s=one(s,"    forecast = plan.get('resource_forecast', {})","    require_plan_policy(plan)\n    forecast = plan.get('resource_forecast', {})")
    s=one(s,'    projected = measured_baseline + sum(components)','    require_margin(measured_baseline, sum(components))\n    projected = measured_baseline + sum(components)')
    s=one(s,"        if measured > 15 * 1024 ** 3 or any(","        require_margin(measured)\n        if measured > 15 * 1024 ** 3 or any(")
    return s

def amend_caller(s,old_plan,old_draft,new_plan,new_draft):
    s=import_helper(s)
    s=one(s,'exclusive4.25GiB guest lease','exclusive4,820,930,560B initial guest growth plus1GiB inside-global floor and exact concurrent policy')
    s=one(s,"PLAN_SHA="+repr(old_plan),"PLAN_SHA="+repr(new_plan));s=one(s,"DRAFT_SHA="+repr(old_draft),"DRAFT_SHA="+repr(new_draft))
    s=one(s,"    before=memory(); need(","    require_plan_policy(plan)\n    before=memory(); require_margin(before['baseline_bytes'], 4820930560); need(")
    s=one(s,"                need(current['baseline_bytes']<15*1024**3", "                require_margin(current['baseline_bytes'])\n                need(current['baseline_bytes']<15*1024**3")
    s=one(s,"('run_guest.py','level1_audit.py')","('run_guest.py','level1_audit.py','resource_margin.py')")
    return s

def main():
    q=argparse.ArgumentParser(description=__doc__)
    for n in('historical-draft','apk','build-receipt','inspection','publication-directory','output'):q.add_argument('--'+n,required=True)
    args=q.parse_args();pins=json.loads((HERE/'margin-guest-source-pins.json').read_bytes())
    for name,pin in pins.items():
        p=Path(name)
        if str(p.resolve())!=pin['realpath']or p.stat().st_size!=pin['bytes']or sha(p)!=pin['sha256']:raise ValueError('margin-source-pin:'+name)
    base=HERE/'bind-fresh-guest.py'
    spec=importlib.util.spec_from_file_location('preserved_v2_binder',base);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
    old=sys.argv;sys.argv=['bind']+sum((["--"+n,getattr(args,n.replace('-','_'))]for n in('historical-draft','apk','build-receipt','inspection','publication-directory','output')),[])
    try:
        with contextlib.redirect_stdout(io.StringIO()):m.main()
    finally:sys.argv=old
    out=Path(args.output);source=out/'runtime-source';call=out/'caller-source'
    plan=json.loads((out/'plan.json').read_bytes());draft=json.loads((out/'draft.json').read_bytes());binding=json.loads((out/'current-binding.json').read_bytes());old_plan=binding['plan_sha256'];old_draft=binding['draft_sha256']
    (source/'run.py').write_text(amend_run((source/'run.py').read_text()))
    (source/'verify_plan.py').write_text(amend_verify((source/'verify_plan.py').read_text()))
    for name,anchor,insert in[
        ('ram_watch.py','    if usage>ALLOCATION_LIMIT:', '    require_margin(baseline)\n    if usage>ALLOCATION_LIMIT:'),
        ('forensic_stages_v2.py',"        if seen['anon_shmem_kernel_bytes']>15*1024**3:","        require_margin(seen['anon_shmem_kernel_bytes'])\n        if seen['anon_shmem_kernel_bytes']>15*1024**3:"),
        ('quarantine_avd.py','        if estimate > 15 * 1024 ** 3 or any(', '        require_margin(estimate)\n        if estimate > 15 * 1024 ** 3 or any(')]:
        p=source/name;s=p.read_text();s='from resource_margin import require_margin\n'+s;s=one(s,anchor,insert);p.write_text(s)
    shutil.copyfile(HERE/'resource_margin.py',source/'resource_margin.py');shutil.copyfile(HERE/'resource_margin.py',call/'resource_margin.py')
    names=m.RUNTIME_NAMES|{'resource_margin.py'}
    if {p.name for p in source.iterdir()if(p.suffix=='.py'and p.name!='cleanup_dual.py')or p.name in('smoke-binding.json','dual-binding.json')}!=names:raise ValueError('exact-v3-import-closure')
    for p in source.glob('*.py'):ast.parse(p.read_bytes())
    plan['source_files_sha256']={name:sha(source/name)for name in sorted(names)}
    plan['resource_forecast'].update(root_unallocated_shared_floor_bytes=SHARED_FLOOR_BYTES,root_concurrent_growth_bytes=ROOT_CONCURRENT_GROWTH_BYTES)
    (out/'plan.json').write_text(json.dumps(plan,sort_keys=True,indent=2)+'\n');new_plan=sha(out/'plan.json')
    draft.update(schema='walkthu-current-dual-native-smoke-guest-draft/v3',admission_plan=plan,admission_plan_sha256=new_plan,root_resource_policy={'unallocated_shared_floor_bytes':SHARED_FLOOR_BYTES,'root_concurrent_growth_bytes':ROOT_CONCURRENT_GROWTH_BYTES,'initial_growth_bytes':GROWTH,'postcopy_additional_excludes_already_copied_private_RAM_bytes':True},preserved_v2_plan_sha256=old_plan)
    (out/'draft.json').write_text(json.dumps(draft,sort_keys=True,indent=2)+'\n');new_draft=sha(out/'draft.json')
    caller=amend_caller((call/'run_guest.py').read_text(),old_plan,old_draft,new_plan,new_draft);ast.parse(caller);(call/'run_guest.py').write_text(caller)
    binding.update(schema='walkthu-current-dual-guest-source-binding/v3',plan_sha256=new_plan,draft_sha256=new_draft,runtime_source_files_sha256=plan['source_files_sha256'],caller_sources_sha256={p.name:sha(p)for p in call.iterdir()},root_resource_policy=draft['root_resource_policy'])
    (out/'current-binding.json').write_text(json.dumps(binding,sort_keys=True,indent=2)+'\n');print(json.dumps(binding))

if __name__=='__main__':main()
