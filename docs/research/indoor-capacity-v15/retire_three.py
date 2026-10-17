"""HELD until exact published root approval; normal three-worktree removal only."""
import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import time
import types

HERE=Path(__file__).resolve().parent
ROOT=Path('/workspace/scratch/indoor-runtime')


def digest(body): return hashlib.sha256(body).hexdigest()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--execute-approved-three',action='store_true')
    parser.add_argument('--expected-approval-sha256',required=True)
    parser.add_argument('--published-approval-commit',required=True)
    parser.add_argument('--expected-executor-sha256',required=True)
    parser.add_argument('--root-confirms-published-approval',action='store_true')
    args=parser.parse_args()
    if not args.execute_approved_three or not args.root_confirms_published_approval:
        parser.error('explicit root mutation and published-approval confirmation required')
    if digest(Path(__file__).read_bytes())!=args.expected_executor_sha256:
        raise RuntimeError('externally pinned executor differs')
    approval_path=ROOT/'docs/research/indoor-capacity-v15/approval.json'
    raw=approval_path.read_bytes()
    if digest(raw)!=args.expected_approval_sha256: raise RuntimeError('published approval bytes differ')
    rel=str(approval_path.relative_to(ROOT))
    committed=subprocess.check_output(['git','-C',str(ROOT),'show',args.published_approval_commit+':'+rel])
    if committed!=raw: raise RuntimeError('approval not present at externally selected publication commit')
    if subprocess.run(['git','-C',str(ROOT),'merge-base','--is-ancestor',args.published_approval_commit,'HEAD']).returncode:
        raise RuntimeError('published approval commit not retained in current root history')
    approval=json.loads(raw)
    fresh_body=(HERE/'fresh-three-check.json').read_bytes()
    fresh=json.loads(fresh_body)
    source=(HERE/'fresh_three.py').read_bytes()
    expected_paths=['/workspace/scratch/'+name for name in
        ('indoor-go-camera-clock-contract','indoor-overlay-diagnosis','indoor-solver-health-score')]
    if (approval.get('schema')!='walkthu-capacity-v15-three-normal-removals-approval-v1' or
            approval.get('status')!='approved-exact-three-normal-retirements' or
            approval.get('selected_paths')!=expected_paths or
            approval.get('fresh_check_sha256')!=digest(fresh_body) or
            approval.get('fresh_checker_sha256')!=digest(source) or
            approval.get('executor_source_sha256')!=args.expected_executor_sha256 or
            approval.get('owner_clearances_final_sha256')!=digest((HERE/'final-owner-clearances.json').read_bytes()) or
            approval.get('known_unreadable_uid0_pids_accepted')!=[221,274] or
            approval.get('root_requires_publish_before_mutation') is not True):
        raise RuntimeError('exact root approval contract not satisfied')
    # This accepts the root's external push confirmation. No new network call or
    # misleading claim that local remote-tracking refs prove a current push.
    module=types.ModuleType('_verified_capacity_fresh_check');module.__file__=str(HERE/'fresh_three.py')
    exec(compile(source,module.__file__,'exec'),module.__dict__)
    current=module.check(digest(source))
    if (current['protected_root_count']!=685 or
            {k:v['sha256'] for k,v in current['protected_root'].items()}!=
            {k:v['sha256'] for k,v in fresh['protected_root'].items()} or
            current['protected_aliases']!=fresh['protected_aliases']):
        raise RuntimeError('fresh original-byte or alias binding differs from approved snapshot')
    old_directories={v['path']:v['root_directory_identity'] for v in fresh['selected']}
    for item in current['selected']:
        if any(item['root_directory_identity'][k]!=old_directories[item['path']][k]
               for k in ('device','inode','mode')):
            raise RuntimeError('candidate directory identity changed')
    libc=ctypes.CDLL(None,use_errno=True)
    if libc.prctl(36,1,0,0,0)!=0: raise OSError(ctypes.get_errno(),'subreaper unavailable')
    subreaper=ctypes.c_int()
    if libc.prctl(37,ctypes.byref(subreaper),0,0,0)!=0 or subreaper.value!=1:
        raise RuntimeError('subreaper verification failed')
    destination=HERE/'three-normal-retirement-actual.json'
    if destination.exists(): raise RuntimeError('prior mutation receipt exists; no automatic retry')
    receipt={'schema':'walkthu-capacity-v15-three-normal-retirement-actual-v1','status':'started',
        'approval_sha256':digest(raw),'published_approval_commit':args.published_approval_commit,
        'publication_push_confirmation_basis':'explicit root CLI confirmation after publication; no fresh remote query',
        'executor_sha256':args.expected_executor_sha256,'approved_fresh_check_sha256':digest(fresh_body),
        'root_head_at_start':module.git('rev-parse','HEAD'),'spaces_before':module.space(),
        'fresh_protected685_original_hashes_equal':True,'protected_aliases_before':current['protected_aliases'],
        'known_unreadable_UID0_scope_accepted_by_root':[221,274],'entries':[],
        'no_force_prune_branch_cache_raw_deletion':True,'subreaper_verified_before_spawn':True}
    def save():
        with destination.open('w') as stream:
            json.dump(receipt,stream,sort_keys=True,indent=2);stream.write('\n');stream.flush();os.fsync(stream.fileno())
    def children():
        rows=[]
        for p in Path('/proc').iterdir():
            if not p.name.isdigit():continue
            try:
                text=(p/'stat').read_text();fields=text[text.rfind(')')+2:].split()
                if int(fields[1])==os.getpid():rows.append({'pid':int(p.name),'start':fields[19],'state':fields[0]})
            except OSError:pass
        return rows
    def reap():
        for row in children():
            try:os.waitpid(row['pid'],os.WNOHANG)
            except ChildProcessError:pass
        return children()
    save();started=time.monotonic()
    try:
        for item in current['selected']:
            if time.monotonic()-started>=240:raise TimeoutError('ordinary240s mutation bound exhausted')
            path=item['path']
            # Unrelated original files/aliases/process scopes must still be held
            # before each exact normal command, not only at source preparation.
            for rel,expected in fresh['protected_root'].items():
                if module.checked_hash(ROOT/rel)['sha256']!=expected['sha256']:
                    raise RuntimeError('protected original byte drift before command')
            module.aliases();module.external_source_aliases();module.process_refs()
            head=subprocess.check_output(['git','-C',path,'rev-parse','HEAD'],text=True).strip()
            branch=subprocess.check_output(['git','-C',path,'symbolic-ref','HEAD'],text=True).strip()
            status=subprocess.check_output(['git','-C',path,'status','--porcelain=v1','--ignored=matching','--untracked-files=all'],text=True)
            if head!=item['head'] or branch!=item['retained_ref'] or module.git('rev-parse',item['retained_ref'])!=head or status:
                raise RuntimeError('candidate admission changed immediately before command')
            if any(module.identity(path)[k]!=old_directories[path][k] for k in ('device','inode','mode')):
                raise RuntimeError('candidate directory identity changed before command')
            entry={'path':path,'retained_ref':item['retained_ref'],'expected_head':head,
                'argv':['git','-C',str(ROOT),'worktree','remove',path],'spaces_before':module.space(),'status':'started'}
            receipt['entries'].append(entry);save()
            child=subprocess.Popen(entry['argv'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,start_new_session=True)
            entry['pid']=child.pid;save()
            try:stdout,stderr=child.communicate(timeout=60)
            except subprocess.TimeoutExpired:
                os.killpg(child.pid,signal.SIGKILL);stdout,stderr=child.communicate()
                entry.update(actual_exit=child.returncode,stdout=stdout,stderr=stderr,status='timed-out');save()
                raise TimeoutError('normal git command timed out; no retry/force')
            entry.update(actual_exit=child.returncode,stdout=stdout,stderr=stderr)
            if child.returncode or os.path.lexists(path):raise RuntimeError('normal git refused; no retry/force')
            if module.git('rev-parse',item['retained_ref'])!=head:raise RuntimeError('retained ref changed')
            entry.update(status='removed-normally-ref-retained',spaces_after=module.space(),adopted_children_after_reap=reap());save()
            if entry['adopted_children_after_reap']:raise RuntimeError('unexpected child residue')
        for rel,expected in fresh['protected_root'].items():
            if module.checked_hash(ROOT/rel)['sha256']!=expected['sha256']:raise RuntimeError('protected original changed after removals')
        receipt.update(status='completed',protected685_root_hashes_after_equal=True,
            protected_aliases_after=module.aliases(),external_source_alias_scans_after=module.external_source_aliases(),
            final_process_references=module.process_refs(),final_owned_after_reap=reap())
        if receipt['final_owned_after_reap']:raise RuntimeError('unexpected final child residue')
    except BaseException as error:
        receipt.update(status='failed-or-held',error_type=type(error).__name__,error=str(error))
    finally:
        # Any adopted descendants are ours. Reap zombies; never signal global
        # unrelated processes or infer clean ownership from a live-only scan.
        for row in reap():
            p=Path('/proc')/str(row['pid'])
            try:
                text=(p/'stat').read_text();fields=text[text.rfind(')')+2:].split()
                if fields[19]==row['start'] and int(fields[1])==os.getpid():os.kill(row['pid'],signal.SIGKILL)
            except (OSError,ProcessLookupError):pass
        end=time.monotonic()+5
        while reap() and time.monotonic()<end:time.sleep(0.05)
        receipt.update(final_owned_after_reap=reap(),spaces_after=module.space(),elapsed_s=time.monotonic()-started)
        if receipt['final_owned_after_reap']:receipt['status']='failed-or-held'
        save()
    print(json.dumps({'status':receipt['status'],'receipt':str(destination),'sha256':module.sha(destination),
        'spaces_before':receipt['spaces_before'],'spaces_after':receipt['spaces_after'],
        'final_owned':receipt['final_owned_after_reap'],'entries':[
            {'path':e['path'],'status':e['status'],'actual_exit':e.get('actual_exit')} for e in receipt['entries']]}),flush=True)
    return 0 if receipt['status']=='completed' else 1


if __name__=='__main__':raise SystemExit(main())
