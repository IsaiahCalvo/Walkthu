"""Source-retirement guards. Never removes or writes an input body."""
import hashlib
import os
from pathlib import Path
import stat


def stamp(path):
    s = Path(path).lstat()
    return (s.st_dev, s.st_ino, s.st_mode, s.st_nlink, s.st_size, s.st_mtime_ns, s.st_ctime_ns)


def blob(path, expected, guard=lambda: None):
    guard()
    path = Path(path)
    before = stamp(path)
    if not stat.S_ISREG(before[2]) or before[3] != 1:
        raise RuntimeError('not independent regular source')
    digest = hashlib.sha1(('blob '+str(before[4])+'\0').encode())
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    try:
        opened = os.fstat(fd)
        actual = tuple(getattr(opened, 'st_'+name) for name in ['dev','ino','mode','nlink','size','mtime_ns','ctime_ns'])
        if actual != before:
            raise RuntimeError('opened file is not the validated source identity')
        while True:
            value = os.read(fd, 1024**2)
            if not value:
                break
            digest.update(value)
            guard()
    finally:
        os.close(fd)
    if stamp(path) != before or digest.hexdigest() != expected:
        raise RuntimeError('source blob drift')
    return expected


def validate_approval(approval, paths, executor_sha, helper_sha, proposal_sha):
    if (approval.get('status') != 'root-approved-exact-four' or
        approval.get('selected_paths') != list(paths) or len(set(paths)) != 4 or
        approval.get('executor_sha256') != executor_sha or
        approval.get('guards_sha256') != helper_sha or
        approval.get('proposal_sha256') != proposal_sha or
        approval.get('current_input_scope_clear') is not True or
        approval.get('owner_dependency_clearances_complete') is not True or
        approval.get('no_retirement_of_unique_raw_or_artifact') is not True):
        raise ValueError('exact source/scope/current dependencies not approved')


def normal_remove_argv(root, path, allowed):
    value = str(path)
    if value not in allowed or str(Path(value)) != value or Path(value).name in ('..','.'):
        raise ValueError('foreign removal path')
    # No --force, manual unlink, prune, branch or object deletion exists here.
    return ['git','-C',str(root),'worktree','remove','--',value]
