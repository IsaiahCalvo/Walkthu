"""Exact source derivation from previously executed no-force v17 retirement."""
import argparse
import hashlib
import json
from pathlib import Path

PATHS = ('/workspace/scratch/motion-20hz-admission',
         '/workspace/scratch/indoor-openvins-innovations',
         '/workspace/scratch/indoor-openvins-calibration',
         '/workspace/scratch/indoor-feature-observations')
OLD_BLOB = '''        guard(); before = stamp(path)
        if not stat.S_ISREG(before[2]) or before[3] != 1: raise RuntimeError('not independent regular source')
        h = hashlib.sha1(('blob '+str(before[4])+'\\0').encode())
        with path.open('rb') as source:
            for chunk in iter(lambda: source.read(1024**2), b''): h.update(chunk); guard()
        if stamp(path) != before or h.hexdigest() != expected: raise RuntimeError('source blob drift')
        return expected'''
EDITS = [
    ('import time\n', 'import time\nfrom guards import blob as source_blob, validate_approval, normal_remove_argv\n'),
    ("PATHS = ('/workspace/scratch/indoor-android-cloud-selftest',)", 'PATHS = '+repr(PATHS)),
    ('--published-commit','--approval-commit'),
    ('--root-confirms-push','--root-confirms-committed-approval'),
    ('args.root_confirms_push','args.root_confirms_committed_approval'),
    ('args.published_commit','args.approval_commit'),
    ('published approval required','committed root approval required'),
    ('256*1024**2, 256*1024**2','128*1024**2, 128*1024**2'),
    ('''    if (approval['selected_paths'] != list(PATHS) or approval['status'] != 'root-approved-exact-one' or
            approval['executor_sha256'] != sha(Path(__file__).read_bytes())):
        raise ValueError('exact scope/source not approved')''',
     '''    validate_approval(approval, PATHS, sha(Path(__file__).read_bytes()),
        sha((HERE/'guards.py').read_bytes()), approval['proposal_sha256'])'''),
    ("    out = Path('/workspace/scratch/indoor-capacity-guest-v17-external/actual-v1')",
     "    out = Path(approval['output_directory'])\n    if out.parent != Path('/workspace/scratch/indoor-capacity-emulator-v19-external') or not out.name.startswith('actual-'): raise ValueError('exact fresh workspace output scope')"),
    ("'published_commit': args.approval_commit", "'approval_commit': args.approval_commit"),
    ("'no_force_prune_branch_raw_cache_or_artifact_deletion': True, 'entries': [],", "'no_force_prune_branch_raw_cache_or_artifact_deletion': True, 'entries': [], 'commands': [],"),
    ("+256*1024**2 >= 15*1024**3", "+(2*1024**3+640*1024**2) >= 15*1024**3"),
    ("        guard(); child = subprocess.Popen(argv,", "        if argv[0]=='git': argv=[argv[0],'--no-optional-locks','-c','core.preloadIndex=false','-c','index.threads=1',*argv[1:]]\n        row={'argv':argv,'cap_s':cap,'status':'started'};result['commands'].append(row)\n        guard(); child = subprocess.Popen(argv,"),
    ("            if child.returncode: raise RuntimeError('normal command refused: '+stderr.decode(errors='replace')[:256])\n            return stdout", "            row.update(exit_code=child.returncode,wall_s=time.monotonic()-at)\n            if child.returncode: raise RuntimeError('normal command refused: '+stderr.decode(errors='replace')[:256])\n            row['status']='passed'\n            return stdout"),
    (OLD_BLOB, "        return source_blob(path, expected, guard)"),
    ("docs/research/indoor-capacity-guest-v17/approval.json", "docs/research/indoor-capacity-emulator-v19/approval.json"),
    ("            for row in candidate['protected_large_or_data_like']:\n                p = Path(row['protected_root_path']); rel = str(p.relative_to(ROOT))\n                if root_tree[rel][2] != row['blob']: raise ValueError('protected root Git blob changed')\n                protected[rel] = blob(p, row['blob'])",
     "            for row in candidate['large_files']:\n                if row['root_same_path_same_blob']:\n                    p=ROOT/row['path'];rel=row['path']\n                    if root_tree[rel][2]!=row['git_blob']: raise ValueError('protected root Git blob changed')\n                    protected[rel]=blob(p,row['git_blob'])\n                elif Path(row['path']).name!='package-lock.json' or not row['common_Git_object_exists'] or row['restore_ref']!=candidate['retained_branch_ref']:\n                    raise ValueError('non-root-duplicate data-like source not independently restorable')"),
    ("c['tracked_count']", "c['tracked_index_count']"),
    ("'argv': ['git','-C',str(ROOT),'worktree','remove',str(path)]", "'argv': normal_remove_argv(ROOT,path,PATHS)"),
    ("            files = tree(path)", "            files = tree(path)\n            if len(files)!=c['materialized_files']: raise ValueError('unexpected sparse/materialized source shape')"),
    ("        for c in proposal['candidates']:\n            path = Path(c['path']); guard(); references()",
     "        for c in proposal['candidates']:\n            path = Path(c['path']); guard(); references()\n            for rel,expected in protected.items(): blob(ROOT/rel,expected)"),
    ("            entry = {'path': str(path)", "            # Rehash this exact source immediately before its normal removal.\n            for rel,(mode,kind,expected) in tree(path).items(): blob(path/rel,expected)\n            entry = {'path': str(path)"),
]


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--original',type=Path,required=True)
    parser.add_argument('--destination',type=Path,required=True);args=parser.parse_args()
    raw=args.original.read_bytes();body=raw.decode();records=[]
    for before,after in EDITS:
        count=body.count(before)
        if count<1 or after in body:raise ValueError('unmatched/duplicate derivation anchor: '+before[:70])
        body=body.replace(before,after);records.append({'before':before,'after':after,'occurrences':count})
    reverse=body
    for row in reversed(records):
        if reverse.count(row['after'])!=row['occurrences']:raise ValueError('inverse ambiguity')
        reverse=reverse.replace(row['after'],row['before'])
    assert reverse.encode()==raw
    args.destination.write_text(body)
    args.destination.with_name('retirement-derivation.json').write_text(json.dumps({
        'schema':'capacity-v19-normal-retirement-source-port/v1','original':str(args.original),
        'original_sha256':hashlib.sha256(raw).hexdigest(),'derived_sha256':hashlib.sha256(body.encode()).hexdigest(),
        'edits':records,'inverse_byte_equal':True,'retirement_executed':False},indent=2)+'\n')


if __name__=='__main__':main()
