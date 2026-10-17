"""Stdlib-only future artifact binder; never launches or imports guest/build code.

Output deliberately nests the admission plan: it is not an executable verify_plan
input until root separately materializes/releases it after fresh resource checks.
"""
import argparse
import ast
import hashlib
import json
import os
import stat
from pathlib import Path
import re
import sys
import time
import zipfile

CONTROL = Path('/workspace/scratch/indoor-runtime')
RUNTIME = CONTROL/'experiments/android-cloud-runtime'
SDK_REFERENCE = CONTROL/'docs/research/android-cloud-selftest-owned-namespace-plan-v3.json'
SDK_REFERENCE_SHA = '3dd6d133e6e49ba77c42c9a1bd3eeb430d40241526283a27e963ca96d79f2ff0'
QUARANTINE_SHA = '86fd3e572b74a4269ebb3549882fa201461f5100f60c232452a2d6149139f821'
PREVIOUS_APK_SHA = '5a05e2577293762ad20c29349f2fc0ed980b9cf71779288f2ef3507108f5b02b'
MANIFESTS = {'walkthu-vio-assets':'e5cd3a83e7da0d49cc0ed6cf3d4d0a3679c1b7fa014f2ce9a8ceb065bf9629ae',
             'walkthu-original-flow-assets':'4fbd23a662210297a58bdf349e547d4d93a82cb2815223e71085c0ce40bed961',
             'walkthu-generic-flow-assets':'104e9568f99b5592304338d3ce04fd990746908dbce14d4548be850dc69b65d9'}
PROCESSING = 'a3d0b22352b352b59b882331a3dd7eb296e89a1cfd978702e341dd1da0107d30'


def bytes_bound(path, expected):
    with os.fdopen(os.open(path,os.O_RDONLY|os.O_NOFOLLOW),'rb') as source:
        if not stat.S_ISREG(os.fstat(source.fileno()).st_mode): raise ValueError('Regular evidence file required')
        body=source.read(2**20+1)
    if len(body)>2**20 or hashlib.sha256(body).hexdigest()!=expected: raise ValueError('Bounded evidence identity mismatch')
    return body


def source_snapshot():
    tree = ast.parse((RUNTIME/'run.py').read_bytes())
    fn = next(n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='source_hashes')
    names = ast.literal_eval(next(n.iter for n in ast.walk(fn) if isinstance(n,ast.comprehension)))
    names = set(names)|{'verify_plan.py'}
    # Follow only actual sibling Python imports statically. No module code executes.
    pending=list(names)
    while pending:
        name=pending.pop()
        if Path(name).name!=name: raise ValueError('Expected current sibling source')
        for node in ast.walk(ast.parse((RUNTIME/name).read_bytes())):
            imported=([x.name for x in node.names] if isinstance(node,ast.Import) else [node.module] if isinstance(node,ast.ImportFrom) and node.module else [])
            for module in imported:
                sibling=module.split('.')[0]+'.py'
                if (RUNTIME/sibling).is_file() and sibling not in names: names.add(sibling);pending.append(sibling)
    if not {'generic_flow.py','selftest.py','authored_flow.py','package_readiness.py','reuse_avd.py'}.issubset(names): raise ValueError('Actual generic/reuse/package closure omitted')
    return {name:hashlib.sha256((RUNTIME/name).read_bytes()).hexdigest() for name in sorted(names)}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ('receipt','terminal','inspection','quarantine-manifest','output'):
        p.add_argument('--'+name,type=Path,required=True)
    for name in ('receipt-sha256','terminal-sha256','inspection-sha256','run-id'):
        p.add_argument('--'+name,required=True)
    p.add_argument('--observed-outer-exit',type=int,required=True)
    args=p.parse_args();start=time.monotonic();deadline=start+120
    if args.output.exists():raise ValueError('One-shot new draft output required')
    if not re.fullmatch('[a-z0-9-]{1,96}',args.run_id):raise ValueError('Fresh bounded owned ID required')
    def guard():
        if time.monotonic()>=deadline:raise TimeoutError('Artifact binding120s')
    def streamed_sha(path):
        h=hashlib.sha256()
        with os.fdopen(os.open(path,os.O_RDONLY|os.O_NOFOLLOW),'rb') as source:
            before=os.fstat(source.fileno())
            if not stat.S_ISREG(before.st_mode):raise ValueError('Regular immutable APK required')
            for body in iter(lambda:source.read(1024**2),b''):guard();h.update(body)
            after=os.fstat(source.fileno())
        if (before.st_size,before.st_mtime_ns)!=(after.st_size,after.st_mtime_ns):raise ValueError('Artifact changed while hashing')
        return h.hexdigest()
    receipt=json.loads(bytes_bound(args.receipt,args.receipt_sha256))
    terminal=json.loads(bytes_bound(args.terminal,args.terminal_sha256))
    inspection=json.loads(bytes_bound(args.inspection,args.inspection_sha256))
    if (args.observed_outer_exit!=0 or receipt['status']!='passed-build-and-inspection-not-guest' or
        terminal['status']!='passed-build-and-inspection-not-guest' or terminal['receipt_sha256']!=args.receipt_sha256 or
        terminal['remaining_owned'] or not terminal['within_whole_cap'] or not terminal['publication_within_phase_cap']):raise ValueError('Actual terminal/receipt/outer-exit gates required')
    if Path(terminal['receipt']).resolve()!=args.receipt.resolve() or args.inspection.resolve()!=Path(receipt['out'])/'inspection.json':raise ValueError('Same actual build/inspection scope required')
    apk=receipt['immutable_apk'];path=Path(apk['path'])
    if path.is_symlink() or path.parent!=Path(receipt['out']) or path.stat().st_mode&0o222:raise ValueError('Owned readonly immutable APK required')
    if path.stat().st_size!=apk['bytes'] or streamed_sha(path)!=apk['sha256']:raise ValueError('Actual immutable APK mismatch')
    if not inspection['passed'] or not inspection['apk_unchanged'] or inspection['expected_abi']!='x86_64' or inspection['apk_sha256']!=apk['sha256'] or inspection['apk_bytes']!=apk['bytes']:raise ValueError('Strict inspected exact x86 APK required')
    if inspection['expected_original_flow_manifest_sha256']!=MANIFESTS['walkthu-original-flow-assets'] or inspection['expected_generic_flow_manifest_sha256']!=MANIFESTS['walkthu-generic-flow-assets']:raise ValueError('Both actual variant inspections required')
    with zipfile.ZipFile(path) as archive:
        fingerprint=archive.read('assets/fingerprint').decode('ascii')
        for namespace,expected in MANIFESTS.items():
            name='assets/'+namespace+'/manifest.json'
            if not 0<archive.getinfo(name).file_size<=65536:raise ValueError('Bounded packaged manifest required')
            if hashlib.sha256(archive.read(name)).hexdigest()!=expected:raise ValueError('Actual packaged manifest mismatch')
    if not re.fullmatch('[0-9a-f]{40}|[0-9a-f]{64}',fingerprint) or fingerprint!=receipt['fresh_sdk_fingerprint']:raise ValueError('Actual fresh SDK=packaged fingerprint required')
    inspector_commands=receipt['phases'].get('inspect',[])
    if len(inspector_commands)!=1 or not all(flag in inspector_commands[0]['argv']for flag in ('--require-self-test','--require-original-flow','--require-generic-flow')):raise ValueError('Actual strict inspector argv required')
    sdk=json.loads(bytes_bound(SDK_REFERENCE,SDK_REFERENCE_SHA))
    if len(sdk['sdk_files'])!=434:raise ValueError('Exact434 expected SDK/image entries required')
    interpreter=str(Path(sys.executable).resolve())
    if interpreter!=sdk['interpreter']:raise ValueError('Use the pinned original interpreter')
    manifest=bytes_bound(args.quarantine_manifest,QUARANTINE_SHA)
    if len(manifest)!=11173:raise ValueError('Original stopped manifest size')
    sources=source_snapshot();guard()
    args_list=['--run-id',args.run_id,'--boot-seconds','1800','--smoke-seconds','900','--package-install-seconds','900','--slow-guest-timeout-multiplier','20','--retain-stopped-avd','--quarantine-failure-hold-seconds','300','--reuse-quarantine',str(args.quarantine_manifest.parent),'--reuse-manifest-sha256',QUARANTINE_SHA,'--apk',str(path),'--apk-sha256',apk['sha256'],'--allowed-previous-apk-sha256',PREVIOUS_APK_SHA,'--activity','com.kalvoe.walkthu.indoor/.MainActivity','--original-flow-selftest','--authored-original-flow-selftest','--authored-generic-flow-manifest-sha256',MANIFESTS['walkthu-generic-flow-assets'],'--authored-generic-flow-processing-sha256',PROCESSING]
    plan={'source_directory':str(RUNTIME),'interpreter':interpreter,'run_id':args.run_id,'source_files_sha256':sources,'tools_sha256':sdk['tools_sha256'],'sdk_files':sdk['sdk_files'],'apk':{**apk,'actual_packaged_fingerprint':fingerprint},'reuse_checkpoint':{'manifest_path':str(args.quarantine_manifest),'manifest_sha256':QUARANTINE_SHA,'manifest_bytes':11173,'original_restoration_ready':False,'parent_disk_clone':False,'private_copy_disks':6},'parent_free_minimum_bytes':603979776,'resource_forecast':{'private_copy_bytes':660180992,'new_guest_writes_bytes':268435456,'qemu_estimate_bytes':4563402752,'other_work_estimate_bytes':134217728,'sampled_shared_stop_bytes':16106127360},'run_arguments':args_list}
    out={'schema':'walkthu-generic-warm-binding-draft/v1','release':False,'execution_ready':False,'resource_admission':'not-performed; fresh root resource/CPU grant remains required','observed_utc_source':'host-artifact evidence only','build_evidence':{'receipt_sha256':args.receipt_sha256,'terminal_sha256':args.terminal_sha256,'inspection_sha256':args.inspection_sha256,'outer_exit_copy':args.observed_outer_exit,'outer_exit_scope':'caller-supplied actual tool observation, not independent attestation'},'collector':'walkthu-cloud-selftest-collection/v6','lane_count':6,'admission_plan':plan,'sdk_body_verification':'deferred mandatory434-file120s actual verify_plan admission; old success is not reused','stopped_disks_body_verification':'deferred mandatory original22file no-follow validation/RO source binding/private8GiB clone before startup','phase_bounds_reference':'unchanged4245 phase sum /4290TERM /20KILL','binding_wall_s_lower_bound':time.monotonic()-start}
    guard();args.output.parent.mkdir(parents=True,exist_ok=True)
    with args.output.open('x') as stream:json.dump(out,stream,indent=2);stream.write('\n')
    print(json.dumps({'draft':str(args.output),'sha256':hashlib.sha256(args.output.read_bytes()).hexdigest(),'release':False,'guest_launched':False}))


if __name__=='__main__':main()
