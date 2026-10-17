#!/usr/bin/env python3
"""MIT. Preserve the exact late final stdout before NEW-owned AVD teardown.

Original metadata/cleanup stays unchanged. Only namespace.log may have the one
source-emitted terminal JSON line appended after its earlier receipt inventory.
No general hash override, file deletion outside the original new-AVD helper, or
successful runtime qualification is provided by this adapter.
"""
import argparse
import ast
import hashlib
import json
import math
from pathlib import Path
import sys
from level1_audit import need,parse,sha
from prepare_guest import cleanup_source

BASE_SHA='f76fcb6c312b33b9ee03434658d02fd771faeedfcfa20d3b0faffb241e33dbcd'
STATEMENT="print(json.dumps({'receipt': str(path), 'status': receipt['status'], 'post_write_elapsed_lower_bound_seconds': time.monotonic() - boot_start}), flush=True)"


def complete_namespace(data,expected_prefix_sha,receipt_path,status,actual_whole_s):
    need(type(data) is bytes and 0<len(data)<=8*1024**2 and data.endswith(b'\n'),'complete-bounded-final-namespace-line')
    lines=data.splitlines(keepends=True); prefix=b''.join(lines[:-1]); suffix=lines[-1]
    need(sha(prefix)==expected_prefix_sha,'exact-original-hashed-namespace-prefix')
    value=parse(suffix,65536)
    keys=['receipt','status','post_write_elapsed_lower_bound_seconds']
    need(type(value) is dict and list(value)==keys and value['receipt']==str(receipt_path) and value['status']==status,'exact-source-terminal-dictionary')
    elapsed=value[keys[2]]
    need(type(elapsed) is float and math.isfinite(elapsed) and 0<elapsed<=actual_whole_s<=3990,'actual-final-write-time-within-observed-whole')
    need(suffix==(json.dumps(value)+'\n').encode(),'exact-single-source-JSON-print-and-newline')
    return {'original_prefix_sha256':expected_prefix_sha,'original_prefix_bytes':len(prefix),'final_stdout_bytes':len(suffix),
        'final_stdout_sha256':sha(suffix),'postterminal_sha256':sha(data),'postterminal_bytes':len(data),
        'original_receipt_rewritten':False,'scope':'one-source-emitted-final-stdout-append-only'}


def derive():
    source=cleanup_source(); need(sha(source.encode())==BASE_SHA,'exact-reviewed-dual-cleanup-source')
    old="""        if path.is_symlink() or not path.is_file() or body_hash(path) != expected:
            raise ValueError('retained-log-digest-mismatch')
        retained[name] = {'sha256': expected, 'bytes': path.stat().st_size}
"""
    new="""        if path.is_symlink() or not path.is_file():
            raise ValueError('retained-log-digest-mismatch')
        actual = body_hash(path)
        if actual != expected:
            if name != 'namespace.log':
                raise ValueError('retained-log-digest-mismatch')
            data = path.read_bytes()
            if hashlib.sha256(data).hexdigest() != actual:
                raise ValueError('late-namespace-changed-after-inventory')
            completed_late_logs[name] = complete_namespace(data, expected, root / 'receipt.json', receipt['status'], actual_tool_whole_s)
        retained[name] = {'sha256': actual, 'bytes': path.stat().st_size}
"""
    need(source.count(old)==1 and source.count('    retained = {}\n')==1,'exact-single-cleanup-retention-anchor')
    source=source.replace(old,new).replace('    retained = {}\n','    retained = {}\n    completed_late_logs = {}\n')
    marker="'retained': retained, 'only_deletion_root': 'avd',"
    need(source.count(marker)==1,'exact-original-inventory-anchor')
    return source.replace(marker,"'retained': retained, 'completed_late_logs': completed_late_logs, 'only_deletion_root': 'avd',")


def main():
    p=argparse.ArgumentParser(add_help=False)
    for name in ('root-tool','root-tool-sha256','plan','plan-sha256'): p.add_argument('--'+name,required=True)
    args,remaining=p.parse_known_args()
    def checked(path,expected):
        raw=Path(path).read_bytes();need(len(raw)<=4*1024**2 and sha(raw)==expected,'same-byte-original-cleanup-metadata');return raw,parse(raw)
    _,tool=checked(args.root_tool,args.root_tool_sha256);_,plan=checked(args.plan,args.plan_sha256)
    def arg(name):
        need(remaining.count(name)==1,'one-exact-original-cleanup-option');return remaining[remaining.index(name)+1]
    root=Path(arg('--run-root')).absolute();_,receipt=checked(root/'receipt.json',arg('--receipt-sha256'));_,outer=checked(root/'outer.json',arg('--outer-sha256'))
    need(tool['schema']=='walkthu-dual-guest-tool-observation/v1' and tool['caller_status']=='terminal-observed'
         and type(tool['actual_tool_exit']) is int and tool['actual_tool_exit']==outer['exit']
         and tool['final_owned']==[] and tool['remaining_groups']==[] and tool['all_observed_owned_groups_absent'] is True
         and tool['source_pre_post_held'] is True and tool['plan_pre_post_held'] is True,'actual-root-terminal-and-owned-absence')
    need(tool['plan_sha256']==args.plan_sha256 and tool['outer_sha256']==arg('--outer-sha256') and tool['receipt_sha256']==arg('--receipt-sha256')
         and root.name==plan['run_id']==receipt['run_id'] and outer['new_workspace_identity']['run_root']==str(root),'same-original-tool-plan-outer-receipt')
    run_source=Path(plan['source_directory'])/'run.py';raw=run_source.read_bytes();need(sha(raw)==plan['source_files_sha256']['run.py'],'unchanged-inner-source-print-producer')
    wanted=ast.dump(ast.parse(STATEMENT).body[0],include_attributes=False)
    matches=[n for n in ast.walk(ast.parse(raw)) if isinstance(n,ast.Expr) and ast.dump(n,include_attributes=False)==wanted]
    need(len(matches)==1,'exact-one-known-final-source-print-statement')
    whole=tool['actual_whole_s'];need(type(whole) in (int,float) and math.isfinite(whole) and 0<whole<=3990,'actual-known-whole-bound')
    source=derive(); namespace={'__name__':'completed_namespace_cleanup','complete_namespace':complete_namespace,'actual_tool_whole_s':whole}
    exec(compile(source,'<exact-reviewed-new-only-cleanup-with-terminal-namespace-binding>','exec'),namespace)
    old=sys.argv;sys.argv=['new-cleanup',*remaining]
    try:return namespace['main']()
    finally:sys.argv=old


if __name__=='__main__':raise SystemExit(main())
