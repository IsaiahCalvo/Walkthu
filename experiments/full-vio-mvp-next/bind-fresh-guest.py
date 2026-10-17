"""MIT. NEW exact-current-APK RAM/TMP guest binder. Never starts Android.

The historical binder remains immutable. Only its artifact constants and its
explicitly versioned build-evidence predicate are replaced before its unchanged
source-only factory runs. Then bounded RAM and independent forensic-stage edits
are applied to NEW source, with exact helper/import closure and a fresh caller.
"""
import argparse,ast,contextlib,hashlib,importlib.util,io,json,shutil,sys,uuid
from pathlib import Path
from forensic_destination import FULL_TMP_FORECAST,new_tmp_destination
from guest_build_evidence import APK,RECEIPT,INSPECTION,PUBLICATION,checked_publication

HERE=Path(__file__).resolve().parent
BASE=Path('/workspace/scratch/indoor-runtime/experiments/native-basalt-android-smoke')
OLD_BIND=BASE/'v2-direct/guest/bind_guest.py'
OLD_BIND_SHA='ac3932524ee4d87cbfa852f1dfbb6f52398a280a389e6b26d1762f51e89d8d48'
OLD_CALLER_SHA='ada86156d9db19c5a4b18da1545c8a15c23a9d7a481e8ab042232d88a30f2730'
RUNTIME_NAMES={'authored_flow.py','dual-binding.json','dual_retention.py','generic_flow.py','guest_collector.py','namespace_lease.py','native_smoke.py','package_readiness.py','quarantine_avd.py','ram_watch.py','reuse_avd.py','run.py','selftest.py','slow_guest.py','smoke-binding.json','stopped_avd.py','verify_plan.py','forensic_stages_v2.py','failure_observation.py','forensic_destination.py'}

def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def one(text,old,new):
    if text.count(old)!=1:raise ValueError('exact-one-fresh-guest-anchor:'+old[:80])
    return text.replace(old,new)
def load(path,name,expected):
    if sha(path)!=expected:raise ValueError('frozen-factory-source:'+name)
    spec=importlib.util.spec_from_file_location(name,path);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module

def derive_binder(source):
    constants={'APK_SHA':APK,'RECEIPT_SHA':RECEIPT,'INSPECTION_SHA':INSPECTION,'PUBLICATION_SHA':PUBLICATION}
    tree=ast.parse(source)
    for node in tree.body:
        if isinstance(node,ast.Assign)and isinstance(node.targets[0],ast.Name)and node.targets[0].id in constants:
            name=node.targets[0].id;source=one(source,name+' = '+repr(node.value.value),name+' = '+repr(constants[name]))
    start=source.index("    if (receipt.get('status')")
    end=source.index('    historical = ',start)
    old=source[start:end]
    if "len(receipt.get('phases', [])) != 8"not in old or "post_source_guard_returned"not in old:raise ValueError('exact-historical-evidence-predicate')
    return one(source,old,'    _current_evidence = checked_publication(publication_dir, receipt, inspection, tool)\n')

def patch_runtime(text,destination):
    text=one(text,"outer = {'status': 'pending',", "outer = {'NEW_tmp_forensic_destination': "+repr(str(destination))+", 'NEW_tmp_forensic_manifest': "+repr(str(destination/'quarantine.json'))+", 'status': 'pending',")
    text=one(text,'from forensic_stages_v2 import ForensicStages','from forensic_stages_v2 import ForensicStages\nfrom forensic_destination import require_full_forecast')
    text=one(text,"'forensic_stages_v2.py',","'forensic_stages_v2.py', 'failure_observation.py', 'forensic_destination.py',")
    text=one(text,'parent_minimum = 660180992 + (256 + 64 + 128) * MIB','parent_minimum = 128 * MIB\n        require_full_forecast(shutil.disk_usage("/tmp").free, shutil.disk_usage("/workspace").free)')
    text=one(text,"Workspace FULL resulting forensic copy660180992B+growth256MiB+logs64MiB+floor128MiB; realRAMcopy separately charged to shared memory; tmp512MiB floor.","NEW TMP FULL resulting forensic copy660180992B+growth256MiB+logs64MiB+floor512MiB; workspace128MiB separately; real RAM copy separately charged.")
    text=one(text,'                    remaining = stages.begin_copy()','                    require_full_forecast(shutil.disk_usage("/tmp").free, shutil.disk_usage("/workspace").free)\n                    remaining = stages.begin_copy()')
    text=one(text,"'--owned-run-root', str(root), '--expected-namespaces'","'--owned-run-root', str(root), '--forensic-destination', "+repr(str(destination))+", '--expected-namespaces'")
    return text

def main():
    q=argparse.ArgumentParser(description=__doc__)
    for name in ('historical-draft','apk','build-receipt','inspection','publication-directory','output'):q.add_argument('--'+name,required=True)
    args=q.parse_args()
    frozen=json.loads((HERE/'fresh-guest-source-pins.json').read_bytes())
    for path,pin in frozen.items():
        p=Path(path)
        if str(p.resolve())!=pin['realpath']or p.stat().st_size!=pin['bytes']or sha(p)!=pin['sha256']:raise ValueError('fresh-binder-source-pin:'+path)
    sys.path.insert(0,str(BASE/'v2-direct/guest'))
    if sha(OLD_BIND)!=OLD_BIND_SHA:raise ValueError('original-binder-immutable')
    derived=derive_binder(OLD_BIND.read_text());ast.parse(derived)
    scope={'__name__':'frozen_binder_current_evidence_v2','__file__':str(OLD_BIND),'checked_publication':checked_publication}
    exec(compile(derived,str(OLD_BIND)+'[current-evidence-v2]','exec'),scope)
    old=sys.argv;sys.argv=['bind']+sum(([flag,getattr(args,flag[2:].replace('-','_'))]for flag in ('--historical-draft','--apk','--build-receipt','--inspection','--publication-directory','--output')),[])
    try:
        with contextlib.redirect_stdout(io.StringIO()):scope['main']()
    finally:sys.argv=old
    out=Path(args.output);source=out/'runtime-source';plan=json.loads((out/'plan.json').read_bytes());draft=json.loads((out/'draft.json').read_bytes())
    ram=load(BASE/'v2-direct/ram-warm-guest/prepare_ram.py','frozen_ram','cbb0c84cbe55a33708ee52e95cd1f3b71dfd7e067e6557c97456264aaa77969a')
    forensic_path=BASE/'v2-direct/forensic-stages-v2/prepare_ram_v2.py'
    stages=load(forensic_path,'frozen_forensic',frozen[str(forensic_path)]['sha256'])
    destination=new_tmp_destination('/tmp/walkthu-full-vio-guest-forensics-'+uuid.uuid4().hex)
    (source/'run.py').write_text(patch_runtime(stages.amend(ram.amend((source/'run.py').read_text())),destination))
    verify=ram.amend_admission((source/'verify_plan.py').read_text())
    verify=one(verify,'660180992 + (256 + 64 + 128) * 1024 ** 2 <= minimum','128 * 1024 ** 2 <= minimum')
    verify=one(verify,'import argparse','from forensic_destination import require_full_forecast\nimport argparse')
    verify=one(verify,"    baseline = dict(x.split()",'    require_full_forecast(__import__("shutil").disk_usage("/tmp").free, __import__("shutil").disk_usage("/workspace").free)\n    baseline = dict(x.split()')
    (source/'verify_plan.py').write_text(verify)
    copies={source/'guest_collector.py':HERE/'dual_collector.py',source/'failure_observation.py':HERE/'failure_observation.py',source/'forensic_destination.py':HERE/'forensic_destination.py',source/'quarantine_avd.py':HERE/'quarantine_avd_tmp.py',source/'ram_watch.py':BASE/'v2-direct/ram-warm-guest/ram_watch.py',source/'forensic_stages_v2.py':BASE/'v2-direct/forensic-stages-v2/stages.py'}
    for dest,origin in copies.items():shutil.copyfile(origin,dest)
    with(source/'guest_collector.py').open('a')as f:f.write('\nfrom dual_retention import retain\n')
    names={p.name for p in source.iterdir()if(p.suffix=='.py'and p.name!='cleanup_dual.py')or p.name in('smoke-binding.json','dual-binding.json')}
    if names!=RUNTIME_NAMES:raise ValueError('exact-runtime-import-and-binding-closure')
    for name in names:
        if name.endswith('.py'):ast.parse((source/name).read_bytes())
    plan.update(source_files_sha256={name:sha(source/name)for name in sorted(names)},parent_free_minimum_bytes=128*1024**2)
    plan['resource_forecast']={'private_copy_bytes':660180992,'new_guest_writes_bytes':268435456,'qemu_estimate_bytes':3758096384,'other_work_estimate_bytes':134217728,'sampled_shared_stop_bytes':15*1024**3,'tmp_FULL_forensic_copy_logs_floor_bytes':FULL_TMP_FORECAST}
    plan['run_arguments']+=['--retain-stopped-avd','--quarantine-failure-hold-seconds','1']
    plan['new_tmp_forensic_destination']=str(destination)
    (out/'plan.json').write_text(json.dumps(plan,sort_keys=True,indent=2)+'\n');plan_sha=sha(out/'plan.json')
    draft.update(schema='walkthu-current-dual-native-smoke-guest-draft/v2',admission_plan=plan,admission_plan_sha256=plan_sha,build_evidence_predicate='walkthu-current-dual-build-guest-admission-evidence/v2',original_binder_sha256=OLD_BIND_SHA,derived_binder_sha256=hashlib.sha256(derived.encode()).hexdigest(),namespace_lease_forensic_phase_s=30,independent_SDK_postguard_cap_s=60,forensic_outer_allowance_s=3870,final_cleanup_publication_reserve_s=30,phase_sum_s=3985,cleanup_source_sha256=None,cleanup_automatic=False,new_tmp_forensic_destination=str(destination),source_overlay_sha256=None,release=False,execution_ready=False)
    (out/'draft.json').write_text(json.dumps(draft,sort_keys=True,indent=2)+'\n');draft_sha=sha(out/'draft.json')
    caller_path=BASE/'v2-direct/guest/run_guest.py'
    if sha(caller_path)!=OLD_CALLER_SHA:raise ValueError('immutable-original-caller')
    caller=caller_path.read_text()
    for old,new in [("PLAN_SHA='ce9cc95befa462165d148c67b301637627920cb2a21c6afcae8884f1019a45f8'","PLAN_SHA="+repr(plan_sha)),("DRAFT_SHA='49d744373039054c123f1a44a302705fd3818df0dc25b9f205079591e4e70d30'","DRAFT_SHA="+repr(draft_sha)),("APK_SHA='23b31e661ab066d416b5a9250ae5c38dc3e4f7cb475d0623217946dfd984c57d'","APK_SHA="+repr(APK)),('+4563402752+268435456+134217728<15*1024**3','+660180992+3758096384+268435456+134217728<15*1024**3'),("free('/workspace')>=1067028480 and free('/tmp')>=512*1024**2","free('/workspace')>=128*1024**2 and free('/tmp')>="+str(FULL_TMP_FORECAST))]:caller=one(caller,old,new)
    caller=one(caller,"'fresh-full-copy-growth-floor-and-tmp512'","'fresh-TMP-full-copy-growth-logs512-and-workspace128'")
    caller=one(caller,"'run_root':str(run_root),'output_root':str(out)","'run_root':str(run_root),'NEW_tmp_forensic_destination':"+repr(str(destination))+",'output_root':str(out)")
    call=out/'caller-source';call.mkdir(mode=0o700);(call/'run_guest.py').write_text(caller);shutil.copyfile(BASE/'v2-direct/guest/level1_audit.py',call/'level1_audit.py')
    binding={'schema':'walkthu-current-dual-guest-source-binding/v2','release':False,'execution_ready':False,'plan_path':str(out/'plan.json'),'plan_sha256':plan_sha,'draft_sha256':draft_sha,'runtime_source_files_sha256':plan['source_files_sha256'],'caller_sources_sha256':{p.name:sha(p)for p in call.iterdir()},'new_tmp_forensic_destination':str(destination),'initial_memory_growth_bytes':sum(plan['resource_forecast'][k]for k in('private_copy_bytes','new_guest_writes_bytes','qemu_estimate_bytes','other_work_estimate_bytes')),'full_TMP_required_bytes':FULL_TMP_FORECAST,'workspace_floor_bytes':128*1024**2,'SDK_or_AVD_body_read_or_guest_launched':False,'Level1_or_Level2_produced':False}
    (out/'current-binding.json').write_text(json.dumps(binding,sort_keys=True,indent=2)+'\n')
    print(json.dumps(binding))

if __name__=='__main__':main()
