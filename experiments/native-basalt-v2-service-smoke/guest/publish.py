"""MIT. Post-only actual Service journal audit. No guest, native reentry or GT.

Requires whole guest PASS and original private bytes; no provisional file alone is
proof. Root must also observe this publisher's actual exit0 within60s before binding.
"""
import time
START=time.monotonic()
import argparse,hashlib,json,math,os,resource,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from level1 import admit,read,need
from prepare import PRODUCTION,pin
from service_parser import parse
from journal_audit import audit,obj
M=1024**2


def body(pinref,cap):
    p=Path(pinref['path']);need(p==p.resolve()and not p.is_symlink()and 0<p.stat().st_size<=cap,'bounded-unaliased-publication-input')
    b=p.read_bytes();need(len(b)==pinref['bytes']and hashlib.sha256(b).hexdigest()==pinref['sha256'],'same-byte-publication-input');return b


def absent(pid):
    need(type(pid)is int and pid>1,'actual-owned-group')
    try:os.killpg(pid,0);return False
    except ProcessLookupError:return True


def old_absent(row):
    pid,ticks=row['pid'],row['start_ticks'];need(type(pid)is int and pid>1 and type(ticks)is str and ticks.isdigit(),'actual-owned-start-identity')
    try:b=Path('/proc',str(pid),'stat').read_text()
    except FileNotFoundError:return True
    return b.rsplit(') ',1)[1].split()[19]!=ticks


def main():
    resource.setrlimit(resource.RLIMIT_AS,(256*M,256*M));resource.setrlimit(resource.RLIMIT_CPU,(30,30));resource.setrlimit(resource.RLIMIT_FSIZE,(4*M,4*M));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
    q=argparse.ArgumentParser(description=__doc__);q.add_argument('--plan',required=True);q.add_argument('--sha256',required=True);a=q.parse_args()
    pb=Path(a.plan).read_bytes();need(len(pb)<=2*M and hashlib.sha256(pb).hexdigest()==a.sha256,'externally-pinned-publication-plan');p=obj(pb)
    need(p['schema']=='walkthu-V2-Service-publication-plan/v1','actual-publication-plan-schema')
    here=Path(__file__).resolve().parent
    required={str(here/n)for n in ('publish.py','journal_audit.py','service_parser.py','collector.py')}|{str(here.parent/n)for n in ('level1.py','prepare.py')}
    need(set(p['source_pins'])==required,'complete-publisher-source-boundary')
    initial=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
    def guard():
        st=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());ev=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
        need(sum(int(st[k])for k in ('anon','shmem','kernel'))+256*M<15*1024**3 and all(ev[k]==initial[k]=='0'for k in ('oom','oom_kill','oom_group_kill')),'publication-memory-OOM')
        for path,floor in (('/tmp',512*M),('/workspace',128*M)):
            s=os.statvfs(path);need(s.f_bavail*s.f_frsize>=floor,'publication-disk-reserve')
        need(time.monotonic()-START<55,'publication-whole55')
        need(Path(a.plan).read_bytes()==pb,'publication-plan-postguard')
        for path,want in p['source_pins'].items():need(pin(path)==want,'publication-source-postguard')
    guard()
    docs={k:obj(body(p[k],4*M))for k in ('guest_plan','guest_receipt','guest_outer','guest_tool','build_plan','build_receipt','inspection')}
    gp,r,o,t,b,br,inspection=(docs[k]for k in ('guest_plan','guest_receipt','guest_outer','guest_tool','build_plan','build_receipt','inspection'))
    root=Path(p['guest_receipt']['path']).parent
    need(root.name==gp['run_id']and p['guest_outer']['path']==str(root/'outer.json')and p['guest_receipt']['path']==str(root/'receipt.json')and r['run_id']==gp['run_id'],'exact-guest-plan-run-identity')
    need(str(root.parent).startswith('/workspace/scratch/native-basalt-android-smoke-guest-')and o['new_workspace_identity']['run_root']==str(root),'actual-new-workspace-root')
    need(t['plan_sha256']==p['guest_plan']['sha256']and gp['apk']['sha256']==p['apk']['sha256'],'actual-whole-tool-plan-APK-join')
    body(p['apk'],8*M)
    need(admit(b['level1_binding'],b['level1_expected'])==b['level1_proof_sha256'],'genuine-Level1-before-Level2-publication')
    need(br['status']=='passed-build-only'and br['source_pre_post_held']is True and br['remaining_owned']==[]and all(br['group_absence'].values()),'actual-Level2-build')
    need(r['status']==o['status']=='passed'and type(o['exit'])is int and o['exit']==0 and r['sources_unchanged']is True and o['sources_unchanged']is True,'actual-whole-guest-source-PASS')
    need(t['schema']=='walkthu-V2-Service-guest-tool/v1'and t['caller_status']=='terminal-observed'and
         t['caller_terminal_conditions_passed']is True and t['source_pre_post_held']is True and t['plan_pre_post_held']is True and
         t['all_observed_owned_groups_absent']is True and type(t['actual_tool_exit'])is int and t['actual_tool_exit']==0 and
         type(t['actual_inner_exit'])is int and t['actual_inner_exit']==0 and 0<t['actual_whole_s']<=3990 and
         t['outer_sha256']==p['guest_outer']['sha256']and t['receipt_sha256']==p['guest_receipt']['sha256']and
         t['final_owned']==[]and t['remaining_groups']==[],'actual-whole-guest-external-tool-zero-and-receipt-join')
    need(o.get('adopted_cleanup_error')is None and r['cleanup']['error']is None and
         o['inner_group_cleanup']['cleanup_failed_or_unknown']is False,'actual-global-owned-cleanup')
    inner=o['inner_runtime_process_group'];need(inner['pid']==inner['process_group']and absent(inner['process_group'])and old_absent(inner)and old_absent(o['outer_runtime_process']),'actual-inner-outer-host-absence')
    need(all(type(x['exit'])is int and absent(x['pid'])for x in r['cleanup']['leaders']),'actual-all-recorded-leader-groups-absent')
    need(r['original_source_post_guest']['status']=='forensic-files-and-peer-chain-verified','original-SDK-quarantine-source-held')
    need(r['package_after_install']['status']=='installed-exact-apk-verified'and r['package_after_install']['sha256']==br['apk_sha256']==inspection['apk_sha256']==p['apk']['sha256'],'actual-installed-NEW-Level2-APK')
    need(inspection['package']=='org.walkthu.basalt.v2servicesmoke'and inspection['Level1_proof_sha256']==b['level1_proof_sha256']and inspection['all_notice_bytes_match']is True,'actual-Level2-package-gate')
    entries={x['path']:x for x in inspection['entries']};need(entries['assets/smoke-case.json']['sha256']==p['smoke_case']['sha256'],'actual-APK-input-asset-bound')
    commands=[x for x in r['commands']if x['label']=='native-v2-service-instrumentation'];need(len(commands)==1,'one-actual-Service-instrumentation-command');cmd=commands[0]
    need(cmd['state']=='complete'and type(cmd['exit'])is int and cmd['exit']==0 and cmd['timed_out']is False,'actual-Service-command-zero')
    elapsed=(cmd['host_end_ns']-cmd['host_start_ns'])/1e9;need(0<elapsed<=900,'observed-Service-command-not-wholeguest-clock')
    need(r['log_hashes']['native-v2-service-instrumentation.log']==p['instrumentation']['sha256'],'actual-instrumentation-log-join')
    binding={k:b['level1_expected'][k]for k in ('artifact_sha256','case_sha256')};binding['level1_proof_sha256']=b['level1_proof_sha256']
    marker=parse(body(p['instrumentation'],65536).decode(),binding);need(marker==r['app_selftest'],'same-actual-parser-output')
    raw=r['raw_retention'];need(raw['status']=='saved-exact-private-journal'and raw['new_disk_cleanup_eligible']is True and raw['guest_hash_verified']is True and raw['instrumentation_digest_verified']is True,'actual-exact-private-retention')
    need(raw['host_sha256']==r['log_hashes']['native-private-journal.log']==p['private_journal']['sha256']==marker['private_journal_sha256'],'private-journal-host-guest-instrumentation-join')
    lc=raw['logcat'];need(lc['status']=='saved-exact-bounded-logcat'and lc['exit']==0 and lc['sha256']==r['log_hashes']['native-private-logcat.log']==p['logcat']['sha256'],'independent-private-logcat-retained');body(p['logcat'],8*M)
    expected=dict(b['level1_expected'],level1_proof_sha256=b['level1_proof_sha256']);case=obj(body(p['smoke_case'],2*M))
    native=audit(body(p['private_journal'],8*M),case,expected,marker)
    apic=[x for x in r['commands']if x['label']=='guest-api'];need(len(apic)==1 and apic[0]['state']=='complete'and apic[0]['timed_out']is False and type(apic[0]['exit'])is int and apic[0]['exit']==0,'actual-independent-guest-API-command')
    need(r['log_hashes']['guest-api.log']==p['guest_api']['sha256']and body(p['guest_api'],65536).decode().strip()==str(native['android_api']),'actual-guest-API-and-Android-Build-join')
    production={}
    for name in (*PRODUCTION,'NativeBatchV2.java'):
        candidates={x['path']:x for x in b['inputs']if Path(x['path']).name==name}
        if name=='NativeBatchV2.java':candidates[b['v2_facade']['path']]=b['v2_facade']
        need(len(candidates)==1,'exact-tested-production-source-closure');source=next(iter(candidates.values()));body(source,256*1024);production[name]=source['sha256']
    out=Path(p['output']);need(out.parent==Path('/workspace/scratch/native-basalt-v2-service-smoke-external')and not out.exists()and not any(x.is_symlink()for x in out.parents),'fresh-private-safe-publication-output');out.mkdir(mode=0o700)
    def save(name,value):
        b=(json.dumps(value,sort_keys=True,indent=2,allow_nan=False)+'\n').encode();need(len(b)<=2*M,'safe-proof-metadata-cap')
        with(out/name).open('xb')as f:f.write(b);f.flush();os.fsync(f.fileno())
        return pin(out/name)
    owner={'scope':'actual-whole-guest-owner','status':'passed','actual_exit':o['exit'],'actual_outer_tool_exit':t['actual_tool_exit'],
        'actual_whole_s':t['actual_whole_s'],'declared_whole_s':3990,'remaining_owned':[],'remaining_groups':[],
        'source_pre_post_held':True,'apk_sha256':br['apk_sha256'],'level1_proof_sha256':b['level1_proof_sha256'],
        'service_v2_status':marker['walkthu_v2_service_status'],'service_v2_private_journal_sha256':native['private_journal_sha256'],
        'service_v2_native_closed':True,'service_v2_binder_death_observed':True,'service_v2_old_process_absent':True,
        'service_v2_process_id':native['process_id'],'service_v2_process_start_ticks':native['process_start_ticks'],
        'service_v2_calls':18,'service_v2_emissions':8,'service_v2_witnesses':8,
        'original_guest_outer_sha256':p['guest_outer']['sha256'],'original_guest_receipt_sha256':p['guest_receipt']['sha256']}
    guard();ownerpin=save('owner.json',owner)
    tool={'schema':'walkthu-native-v2-Service-Android-tool/v1','scope':'actual-service-instrumentation-command',
        'actual_tool_exit':cmd['exit'],'actual_guest_outer_exit':t['actual_tool_exit'],'actual_guest_inner_exit':o['exit'],
        'actual_whole_s':elapsed,'final_owned':[],'remaining_groups':[],'owner_receipt_path':ownerpin['path'],'owner_receipt_sha256':ownerpin['sha256'],
        'original_command_pid':cmd.get('pid'),'original_guest_tool_sha256':p['guest_tool']['sha256']}
    toolpin=save('tool.json',tool)
    proof={k:expected[k]for k in ('artifact_sha256','facade_sha256','source_receipt_sha256','source_manifest_sha256','runtime_sha256','case_sha256','model')}
    proof.update(schema='walkthu-native-batch-v2-android-service-proof/v1',status='passed-android-production-v2-service-only',
        android_executed=True,service_binder_exercised=True,RN_module_exercised=False,runtime_contract='walkthu-native-jni-batch/v2',abi='x86_64',
        native_qualified=False,hardware_qualified=False,level1_proof_sha256=b['level1_proof_sha256'],apk_sha256=br['apk_sha256'],
        android_api=native['android_api'],native=native,production_sources=production,owner_sha256=ownerpin['sha256'],tool_sha256=toolpin['sha256'],requires_actual_publisher_exit0=True)
    proofpin=save('proof.json',proof)
    for name in ('guest_plan','apk','guest_api','guest_receipt','guest_outer','guest_tool','build_plan','build_receipt','inspection','smoke_case','instrumentation','private_journal','logcat'):body(p[name],8*M)
    bindingpin=save('binding.json',{'schema':'walkthu-V2-package-Level2-binding/v1','proof':proofpin,'tool':toolpin,'owner':ownerpin})
    guard();publication=save('publication.json',{'schema':'walkthu-native-v2-android-proof-publication/v1','level':'production-Service-Level2',
        'files':{'proof.json':proofpin,'tool.json':toolpin,'owner.json':ownerpin,'binding.json':bindingpin},
        'elapsed_before_publication_s':time.monotonic()-START,'requires_actual_publisher_exit0':True,
        'requires_actual_external_whole_less_than60':True,'raw_contents_in_publication':False})
    guard();os.set_blocking(1,False);data=(json.dumps({'status':'passed-pending-actual-publisher-tool-exit0','publication':publication,'observed_elapsed_s':time.monotonic()-START})+'\n').encode();need(len(data)<8192 and os.write(1,data)==len(data),'publication-stdout');guard();return 0


if __name__=='__main__':
    try:code=main()
    except BaseException as error:
        # Failures preserve every guest/raw file; never echo private values.
        print(json.dumps({'status':'failed-or-unknown-no-proof-admission','failure_class':type(error).__name__}),file=sys.stderr)
        code=1
    sys.exit(code)
