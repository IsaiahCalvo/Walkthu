#!/usr/bin/env python3
"""MIT. Publish genuine Level1 ONLY after a whole actual Android guest PASS.

All input metadata requires independent caller SHA pins. Actual journals/affines,
model tokens and coordinates remain external. No proof files are emitted before
all actual tool, cleanup, source, installed-APK and private-journal checks pass.
This is not a production V2 Service/Binder qualification or a registry mutation.
"""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import stat
import sys
import zipfile
from level1_audit import audit, need, parse, sha, exact_int

HERE=Path(__file__).resolve().parent
sys.path[:0]=[str(HERE.parent),str(HERE.parents[1])]
from dual_collector import parse_v2

APK='23b31e661ab066d416b5a9250ae5c38dc3e4f7cb475d0623217946dfd984c57d'
EXPECTED={
 'artifact_sha256':'c5fe8b39d244fe1894f8bc87e8d919f3abbe061bcc7c1a871c89bd54cac2f1c2',
 'facade_sha256':'e8fc77499514d6f115b62a8bcfad6e3fd8e6499463acdf4a33df54bced74184b',
 'source_receipt_sha256':'e218a5a54c16233ddadd4e1ddeee563c7cec8e5064f0fc9abde278fd1c31ee6c',
 'source_manifest_sha256':'e40b182d0aeb9088f3c73a0b905739b30456d7fbdbc1f6df56b6f66f503381ea',
 'runtime_sha256':'220f048039aab19e58132614392ff8e607ea2c3c2ddca26fa021455adbac4383',
 'case_sha256':'ed1742662594c23467d6e7dd28e20977cfc4763a609a7623c58cbabd9899658b',
 'model':{'calibration_sha256':'974a5e0d2ea9d47e7481b11a1026bea8de62bea36721d402744bf78eb02a3b59',
          'config_sha256':'ede9b2987b8962877a7b3447964b23fe00a353d6eec61e9f47869a36c5794de9',
          'declaration_sha256':'112d05ee4d41cbd6eb7c0904595f45c96f798af51a4d22f4c29bdd445d3df016'}}


def raw_pin(path, expected, cap=8*1024**2):
    p=Path(path).absolute(); need(p==p.resolve(strict=True) and not p.is_symlink(),'canonical-unaliased-input')
    with p.open('rb') as stream:
        before=os.fstat(stream.fileno()); need(stat.S_ISREG(before.st_mode) and 0<before.st_size<=cap,'bounded-regular-input')
        body=stream.read(cap+1); after=os.fstat(stream.fileno())
    need((before.st_dev,before.st_ino,before.st_size,before.st_mtime_ns,before.st_ctime_ns)==(after.st_dev,after.st_ino,after.st_size,after.st_mtime_ns,after.st_ctime_ns) and sha(body)==expected,'same-byte-input-pin')
    return body


def absent_group(pid):
    exact_int(pid,2)
    try: os.killpg(pid,0)
    except ProcessLookupError: return True
    return False


def absent_old(identity):
    pid=exact_int(identity['pid'],2); ticks=identity['start_ticks']; need(type(ticks) is str and ticks.isascii() and ticks.isdecimal(),'actual-process-start-identity')
    try: value=Path('/proc',str(pid),'stat').read_text()
    except FileNotFoundError: return True
    return value[value.rfind(')')+2:].split()[19]!=ticks


def pin(path):
    return {'path':str(path),'realpath':str(path.resolve()),'bytes':path.stat().st_size,'sha256':sha(path.read_bytes())}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ('run-root','plan','root-tool','outer','receipt','apk','output'):
        p.add_argument('--'+name,required=True)
        if name not in ('run-root','output'): p.add_argument('--'+name+'-sha256',required=True)
    args=p.parse_args()
    plan_raw=raw_pin(args.plan,args.plan_sha256,1024**2); plan=parse(plan_raw)
    observed_raw=raw_pin(args.root_tool,args.root_tool_sha256,1024**2); observed=parse(observed_raw)
    outer_raw=raw_pin(args.outer,args.outer_sha256,4*1024**2); outer=parse(outer_raw)
    receipt_raw=raw_pin(args.receipt,args.receipt_sha256,4*1024**2); receipt=parse(receipt_raw)
    root=Path(args.run_root).absolute(); need(root==root.resolve() and Path(args.outer)==root/'outer.json' and Path(args.receipt)==root/'receipt.json' and root.name==plan['run_id'] and receipt['run_id']==plan['run_id'] and outer['new_workspace_identity']['run_id']==plan['run_id'] and outer['new_workspace_identity']['run_root']==str(root),'exact-new-run-metadata')
    need(str(root.parent).startswith('/workspace/scratch/native-basalt-android-smoke-guest-'),'owned-new-run-prefix')
    need(observed['schema']=='walkthu-dual-guest-tool-observation/v1' and observed.get('caller_status')=='terminal-observed' and observed.get('caller_terminal_conditions_passed') is True and type(observed['actual_tool_exit']) is int and observed['actual_tool_exit']==0 and observed['final_owned']==[] and observed['remaining_groups']==[] and observed['all_observed_owned_groups_absent'] is True and observed.get('source_pre_post_held') is True and observed.get('plan_pre_post_held') is True,'actual-independent-root-tool-and-process-observations')
    whole=observed['actual_whole_s']; declared=observed['declared_whole_s']; need(type(whole) in (int,float) and math.isfinite(whole) and 0<whole<=declared and type(declared) is int and declared<=3990,'actual-whole-guest-bound')
    for k,v in [('outer_sha256',args.outer_sha256),('receipt_sha256',args.receipt_sha256),('plan_sha256',args.plan_sha256),('apk_sha256',APK)]: need(observed[k]==v,'root-tool-original-metadata-join')
    need(outer['status']=='passed' and type(outer['exit']) is int and outer['exit']==0 and receipt['status']=='passed' and outer['sources_unchanged'] is True and receipt['sources_unchanged'] is True,'whole-guest-actual-pass-source')
    need(outer.get('adopted_cleanup_error') is None and outer['inner_group_cleanup']['cleanup_failed_or_unknown'] is False and receipt['cleanup'].get('error') is None,'actual-owned-cleanup')
    inner=outer['inner_runtime_process_group']; need(inner['PID_namespace']=='same-host-PID-namespace-user-mount-net-only' and inner['pid']==inner['process_group'] and absent_old(inner) and absent_group(inner['process_group']) and absent_old(outer['outer_runtime_process']),'independent-inner-and-outer-process-absence')
    for leader in receipt['cleanup']['leaders']: need(type(leader['exit']) is int and absent_group(leader['pid']),'independent-each-owned-group-absence')
    need(receipt['original_source_post_guest']['status']=='forensic-files-and-peer-chain-verified','original-AVD-source-post-guard')
    for source,expected in plan['source_files_sha256'].items(): raw_pin(Path(plan['source_directory'])/source,expected,262144)
    need(receipt['package_after_install']['status']=='installed-exact-apk-verified' and receipt['package_after_install']['sha256']==APK and receipt['package_install_phase']['status']=='passed','actual-installed-base-APK-identity')
    need(args.apk_sha256==APK and plan['apk']['sha256']==APK and plan['apk']['path']==args.apk,'actual-exact-APK-plan')
    raw_pin(args.apk,APK,4*1024**2)
    with zipfile.ZipFile(args.apk) as archive:
        need(len(archive.namelist())==len(set(archive.namelist())),'no-ambiguous-APK-members')
        fixture=parse(archive.read('assets/smoke-case.json'),2*1024**2)
    direct=receipt['app_selftest']['separate_runtime_scopes']['direct_v2']; need(direct['status']=='passed','actual-direct-result')
    command=[c for c in receipt['commands'] if c['label']=='dual-direct_v2-instrumentation']; need(len(command)==1,'exact-one-actual-direct-command'); command=command[0]
    need(command['state']=='complete' and command['timed_out'] is False and type(command['exit']) is int and command['exit']==0,'actual-direct-ADB-terminal')
    duration=(exact_int(command['host_end_ns'],0,2**63-1)-exact_int(command['host_start_ns'],0,2**63-1))/1e9; need(0<duration<=900,'actual-direct-command-wall-bound')
    output_name='dual-direct_v2-instrumentation.log'; output_raw=raw_pin(root/output_name,receipt['log_hashes'][output_name],8*1024**2)
    parsed=parse_v2(output_raw.decode('utf-8').strip(),{k:EXPECTED[k] for k in ('artifact_sha256','case_sha256','source_receipt_sha256','facade_sha256')})
    need(parsed==direct,'actual-direct-terminal-receipt-join')
    raw=receipt['raw_retention']; need(raw['status']=='saved-exact-dual-private-journals' and raw['new_disk_cleanup_eligible'] is True,'both-raw-journals-retained')
    for lane,name in [('abi1','dual-abi1-private-journal.log'),('direct_v2','dual-direct-v2-private-journal.log')]:
        held=raw['journals'][lane]; need(held['status']=='saved-exact-private-journal' and held['external_log']==name and held['guest_hash_verified'] is True and held['instrumentation_digest_verified'] is True,'actual-both-journal-retention')
        body=raw_pin(root/name,held['host_sha256']); need(len(body)==held['observed_bytes'] and sha(body)==receipt['log_hashes'][name],'actual-retained-journal-byte-join')
        if lane=='direct_v2': journal=body
    logcat=raw['logcat']; need(logcat['status']=='saved-exact-bounded-logcat' and logcat['exit']==0,'bounded-logcat-retained'); raw_pin(root/logcat['external_log'],logcat['sha256'])
    facts=audit(journal,fixture,EXPECTED)
    api_name='guest-api.log'; api_raw=raw_pin(root/api_name,receipt['log_hashes'][api_name],65536)
    api_commands=[c for c in receipt['commands'] if c['label']=='guest-api']
    need(len(api_commands)==1 and api_commands[0]['state']=='complete' and api_commands[0]['timed_out'] is False and type(api_commands[0]['exit']) is int and api_commands[0]['exit']==0 and api_raw.decode('utf-8').strip()==str(facts['android_api']),'actual-guest-api-and-loaded-Android-Build-join')
    need(facts['private_journal_sha256']==direct['private_journal_sha256'],'host-audited-original-journal-join')
    # Check metadata again before publication; never emit proof from stale inputs.
    for path,expected in [(args.plan,args.plan_sha256),(args.root_tool,args.root_tool_sha256),(args.outer,args.outer_sha256),(args.receipt,args.receipt_sha256)]: raw_pin(path,expected,4*1024**2)
    out=Path(args.output).absolute(); need(out==out.resolve() and not out.exists(),'new-canonical-external-publication-root'); out.mkdir(mode=0o700)
    def write(name,value):
        path=out/name
        with path.open('x') as stream: stream.write(json.dumps(value,sort_keys=True,indent=2,allow_nan=False)+'\n')
        return pin(path)
    owner={'schema':'walkthu-native-v2-direct-whole-guest-owner/v1','scope':'actual-whole-guest-owner','status':'passed','actual_exit':outer['exit'],'actual_outer_tool_exit':observed['actual_tool_exit'],'actual_whole_s':whole,'declared_whole_s':declared,'remaining_owned':[],'remaining_groups':[],'source_pre_post_held':True,'apk_sha256':APK,'direct_v2_status':'passed-public8-android-direct-jni-only','direct_v2_private_journal_sha256':facts['private_journal_sha256'],'direct_v2_native_closed':True,'direct_v2_jni_calls':19,'direct_v2_emissions':8,'direct_v2_witnesses':8,'original_outer_sha256':args.outer_sha256,'original_inner_receipt_sha256':args.receipt_sha256,'original_root_tool_sha256':args.root_tool_sha256,'raw_journal_contents_in_publication':False}
    owner_pin=write('owner.json',owner)
    tool={'schema':'walkthu-native-v2-direct-Android-tool/v1','scope':'actual-direct-instrumentation-command','actual_tool_exit':command['exit'],'actual_whole_s':duration,'actual_guest_outer_exit':observed['actual_tool_exit'],'actual_guest_inner_exit':outer['exit'],'final_owned':[],'remaining_groups':[],'owner_receipt_path':owner_pin['path'],'owner_receipt_sha256':owner_pin['sha256'],'original_root_tool_sha256':args.root_tool_sha256,'original_direct_log_sha256':sha(output_raw),'clock':'cloud Linux monotonic_ns command interval; not source/Android sensor-clock mapping'}
    tool_pin=write('tool.json',tool)
    proof={'schema':'walkthu-native-batch-v2-android-jni-proof/v1','status':'passed-android-direct-jni-only','android_executed':True,'service_binder_exercised':False,'runtime_contract':'walkthu-native-jni-batch/v2','abi':'x86_64','android_api':facts['android_api'],**EXPECTED,'apk_sha256':APK,'native':facts,'native_qualified':False,'hardware_qualified':False,'tool_sha256':tool_pin['sha256'],'owner_sha256':owner_pin['sha256'],'object_digest_basis':'UTF8 JSON sort_keys separators comma-colon ensure_ascii=false allow_nan=false; raw replies/witnesses use their original UTF8 bytes','installed_file_scope':'actual extracted regular-file hashes and stat checks, not mapped-page/hardware attestation','source_clock_mapping':None,'V2_Service_qualified':False,'production_availability_modified':False}
    proof_pin=write('proof.json',proof)
    binding={'schema':'walkthu-V2-Service-Level1-binding/v1','proof':proof_pin,'tool':tool_pin,'owner':owner_pin}
    binding_pin=write('binding.json',binding)
    index=write('publication.json',{'schema':'walkthu-native-v2-android-proof-publication/v1','level':'direct-jni-Level1','files':{'proof.json':proof_pin,'tool.json':tool_pin,'owner.json':owner_pin,'binding.json':binding_pin},'raw_contents_in_publication':False,'publisher_tool_exit_self_asserted':False})
    print(json.dumps({'publication_path':index['path'],'publication_sha256':index['sha256'],'status':'published-actual-Android-direct-JNI-Level1-only','proof_sha256':proof_pin['sha256'],'binding_path':str(out/'binding.json'),'raw_contents_published':False}))


if __name__=='__main__': main()
