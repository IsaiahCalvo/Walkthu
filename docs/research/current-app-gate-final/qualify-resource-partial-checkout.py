"""Read-only exact NEW partial-checkout duplicate qualification; never unlinks."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import resource
import stat
import subprocess
import time

M = 1024 ** 2
G = 1024 ** 3


def stable_stat(value):
    return tuple(getattr(value, name) for name in
                 ('st_dev', 'st_ino', 'st_mode', 'st_size', 'st_mtime_ns', 'st_ctime_ns', 'st_nlink'))


def parent_fd(path):
    path = Path(path)
    assert path.is_absolute() and '..' not in path.parts
    fd = os.open('/', os.O_RDONLY | os.O_DIRECTORY)
    try:
        for part in path.parts[1:-1]:
            next_fd = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            os.close(fd)
            fd = next_fd
        return fd, path.name
    except BaseException:
        os.close(fd)
        raise


def protection_reason(relative, prefixes, exact):
    path = Path(relative)
    assert relative and not path.is_absolute() and '..' not in path.parts
    if relative in exact or any(relative == prefix.rstrip('/') or relative.startswith(prefix)
                                for prefix in prefixes):
        return 'owner-protected-graph-or-pin'
    lowered = [part.lower() for part in path.parts]
    if any(part in {'.git', '.next', 'node_modules', 'dist', 'build', 'generated', '__pycache__',
                    '.vite', '.vite-temp', '.turbo'} or 'cache' in part for part in lowered):
        return 'output-cache-or-git'
    if any('license' in part or 'licence' in part for part in lowered):
        return 'license'
    if any(token in str(path).lower() for token in ('private', 'customer', 'raw', 'trace', 'recording')):
        return 'raw-private-or-customer'
    if relative.endswith(('.tsbuildinfo', '.log', '.claim', '.wav', '.m4a', '.mp4', '.mov', '.csv', '.zip')):
        return 'raw-output-or-proof'
    return None


def open_hashed(path, expected_identity=None, require_single_link=False):
    parent, name = parent_fd(path)
    fd = None
    try:
        fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW, dir_fd=parent)
        before = os.fstat(fd)
        assert stat.S_ISREG(before.st_mode)
        identity = [before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_mode]
        assert expected_identity is None or identity == expected_identity
        assert not require_single_link or before.st_nlink == 1
        body = hashlib.sha256()
        blob = hashlib.sha1(('blob ' + str(before.st_size) + '\0').encode())
        with os.fdopen(os.dup(fd), 'rb') as stream:
            while chunk := stream.read(M):
                body.update(chunk)
                blob.update(chunk)
        assert stable_stat(before) == stable_stat(os.fstat(fd))
        assert stable_stat(before) == stable_stat(os.stat(name, dir_fd=parent, follow_symlinks=False))
        return {'parent': parent, 'name': name, 'fd': fd, 'stat': before,
                'sha256': body.hexdigest(), 'gitBlob': blob.hexdigest()}
    except BaseException:
        if fd is not None:
            os.close(fd)
        os.close(parent)
        raise


def close_hashed(value):
    os.close(value['fd'])
    os.close(value['parent'])


def qualify_pair(original, target, inventory_row, intended):
    source = copied = None
    try:
        assert intended['kind'] == 'blob' and intended['mode'] in ('100644', '100755')
        source = open_hashed(original)
        copied = open_hashed(target, inventory_row['identity'], require_single_link=True)
        assert (source['stat'].st_dev, source['stat'].st_ino) != (copied['stat'].st_dev, copied['stat'].st_ino)
        assert source['stat'].st_size == copied['stat'].st_size
        assert source['sha256'] == copied['sha256']
        assert source['gitBlob'] == copied['gitBlob'] == intended['blob']
        executable = intended['mode'] == '100755'
        assert bool(source['stat'].st_mode & 0o111) == bool(copied['stat'].st_mode & 0o111) == executable
        for value in (source, copied):
            assert stable_stat(value['stat']) == stable_stat(os.fstat(value['fd']))
            assert stable_stat(value['stat']) == stable_stat(os.stat(value['name'], dir_fd=value['parent'], follow_symlinks=False))
        return {'source': str(original), 'target': str(target), 'bytes': copied['stat'].st_size,
                'sha256': copied['sha256'], 'gitBlob': copied['gitBlob'],
                'sourceStat': dict(zip(('st_dev', 'st_ino', 'st_mode', 'st_size', 'st_mtime_ns', 'st_ctime_ns', 'st_nlink'), stable_stat(source['stat']))),
                'targetStat': dict(zip(('st_dev', 'st_ino', 'st_mode', 'st_size', 'st_mtime_ns', 'st_ctime_ns', 'st_nlink'), stable_stat(copied['stat']))),
                'allocatedBytes': copied['stat'].st_blocks * 512}
    finally:
        if copied:
            close_hashed(copied)
        if source:
            close_hashed(source)


def terminal_ok(receipt, protected_plan_sha):
    return (receipt.get('success') is True and receipt.get('sourcePreHeld') is True
            and receipt.get('sourcePostHeld') is True and receipt.get('expectedCommandOutcomeHeld') is True
            and receipt.get('commandExitCode') == 0 and receipt.get('knownEpochsRemaining') == []
            and receipt.get('remainingGroup') == [] and receipt.get('planSha256') == protected_plan_sha
            and all(int(receipt.get('oomAfter', {}).get(key, -1)) == 0
                    for key in ('oom', 'oom_kill', 'oom_group_kill')))


def main():
    start = time.monotonic()
    q = argparse.ArgumentParser()
    q.add_argument('--plan', required=True, type=Path)
    q.add_argument('--sha256', required=True)
    args = q.parse_args()
    raw = args.plan.read_bytes()
    assert hashlib.sha256(raw).hexdigest() == args.sha256
    plan = json.loads(raw)
    assert plan['schema'] == 'walkthu-new-resource-duplicate-readonly/v1' and plan['release'] is True
    assert plan['mutationAdmission'] is False
    root = Path(plan['candidateRoot'])
    original = Path(plan['originalRoot'])
    out = Path(plan['output'])
    assert root == Path('/tmp/walkthu-streaming-resource-policy')
    assert original == Path('/workspace/scratch/indoor-runtime')
    assert out.is_relative_to('/dev/shm') and not out.exists()
    root_stat = root.lstat()
    assert stat.S_ISDIR(root_stat.st_mode)
    assert [root_stat.st_dev, root_stat.st_ino, root_stat.st_mode] == plan['rootIdentity']

    def pin(row):
        with Path(row['path']).open('rb') as stream:
            assert hashlib.file_digest(stream, 'sha256').hexdigest() == row['sha256']
        return json.loads(Path(row['path']).read_bytes())

    def git(directory, *argv):
        return subprocess.check_output(['git', *argv], cwd=directory, timeout=5)

    def tree(directory):
        result = {}
        for item in git(directory, 'ls-tree', '-rz', 'HEAD').split(b'\0'):
            if item:
                fields, relative = item.split(b'\t', 1)
                mode, kind, blob = fields.decode().split()
                result[relative.decode()] = {'mode': mode, 'kind': kind, 'blob': blob}
        return result

    def root_held():
        assert [root.lstat().st_dev, root.lstat().st_ino, root.lstat().st_mode] == plan['rootIdentity']
        assert git(original, 'rev-parse', 'HEAD').decode().strip() == plan['originalHead']
        assert git(root, 'rev-parse', 'HEAD').decode().strip() == plan['candidateHead']
        assert not git(original, 'status', '--porcelain', '--untracked-files=all').strip()

    samples = []

    def observe():
        mem = {k: int(v) for k, v in (x.split() for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())}
        events = {k: int(v) for k, v in (x.split() for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())}
        conservative = sum(mem[key] for key in ('anon', 'shmem', 'kernel', 'file_dirty', 'file_writeback', 'unevictable'))
        peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024
        samples.append({'elapsed_s': time.monotonic() - start, 'memory_current': int(Path('/sys/fs/cgroup/memory.current').read_text()),
                        'memory_stat': mem, 'events': events, 'python_peak_rss': peak})
        assert not any(events[key] for key in ('oom', 'oom_kill', 'oom_group_kill'))
        assert peak < 256 * M and conservative + plan['otherBytes'] + G < 15 * G
        assert time.monotonic() - start < 55 and len(samples) < 1000
        assert sum(path.stat().st_size for path in out.iterdir() if path.is_file()) < 32 * M

    inventory = pin(plan['inventory'])
    protected = pin(plan['protectedPlan'])
    receipt = pin(plan['enduranceReceipt'])
    controls = pin(plan['guardControls'])
    controls_plan = pin(plan['guardControlsPlan'])
    assert controls['status'] == 'passed' and controls['actual_exit'] == 0
    assert controls['source_pre_post_held'] is True and controls['controls_expected'] == 11
    assert controls['plan_sha256'] == plan['guardControlsPlan']['sha256']
    own_path = str(Path(__file__).resolve())
    own_pin = next(row for row in controls_plan['pins'] if row['path'] == own_path)
    with Path(__file__).open('rb') as stream:
        assert hashlib.file_digest(stream, 'sha256').hexdigest() == own_pin['sha256']
    assert terminal_ok(receipt, plan['protectedPlan']['sha256'])
    assert inventory['root'] == str(root) and inventory['rootIdentity'] == plan['rootIdentity']
    assert inventory['protectedPlanSha256'] == plan['protectedPlan']['sha256']
    assert len(inventory['candidates']) == 4841 and len(protected['pins']) == 112
    root_held()
    source_tree = tree(original)
    candidate_tree = tree(root)
    exact = set(inventory['protectedExact'])
    for row in protected['pins']:
        path = Path(row['path'])
        if path.is_relative_to(root):
            exact.add(str(path.relative_to(root)))
    assert len(inventory['protectedExact']) == 118
    seen = set()
    out.mkdir(mode=0o700)
    decisions = []
    with (out / 'decisions.jsonl').open('x') as stream:
        for index, row in enumerate(inventory['candidates']):
            if index % 64 == 0:
                observe()
            relative = row['path']
            assert relative not in seen
            seen.add(relative)
            reason = protection_reason(relative, inventory['protectedPrefixes'], exact)
            decision = {'relative': relative, 'decision': 'protected' if reason else 'skip', 'reason': reason}
            if not reason:
                try:
                    intended = source_tree[relative]
                    assert candidate_tree.get(relative) == intended
                    body = qualify_pair(original / relative, root / relative, row, intended)
                    decision = {'relative': relative, 'decision': 'qualified-duplicate', **body}
                except (OSError, AssertionError, KeyError, ValueError) as error:
                    decision['reason'] = type(error).__name__
            stream.write(json.dumps(decision, separators=(',', ':')) + '\n')
            decisions.append(decision)
        stream.flush()
        os.fsync(stream.fileno())
    root_held()
    assert args.plan.read_bytes() == raw
    for reference in (plan['inventory'], plan['protectedPlan'], plan['enduranceReceipt']):
        pin(reference)
    observe()
    qualified = [row for row in decisions if row['decision'] == 'qualified-duplicate']
    with (out / 'decisions.jsonl').open('rb') as stream:
        decisions_sha = hashlib.file_digest(stream, 'sha256').hexdigest()
    result = {'schema': 'walkthu-new-resource-duplicate-readonly-result/v1', 'status': 'passed',
              'planSha256': args.sha256, 'mutationAdmission': False, 'originalHead': plan['originalHead'],
              'candidateHead': plan['candidateHead'], 'candidateRows': len(decisions),
              'qualifiedRows': len(qualified), 'qualifiedAllocatedBytes': sum(row['allocatedBytes'] for row in qualified),
              'qualifiedLogicalBytes': sum(row['bytes'] for row in qualified),
              'protectedRows': sum(row['decision'] == 'protected' for row in decisions),
              'skippedRows': sum(row['decision'] == 'skip' for row in decisions),
              'decisions': {'path': str(out / 'decisions.jsonl'), 'sha256': decisions_sha},
              'elapsed_s': time.monotonic() - start, 'samples': samples,
              'evidenceLimits': ['Read-only exact-current protected-original/NEW-target duplicate qualification only.',
                                 'All uncertainty/protection failures are skips; no source original or target removed.',
                                 'Not mutation admission; a new reviewed seal/journal/helper/control/runtime plan is required.',
                                 'Resource observations sampled; independent whole terminal/epoch proof supplied by caller.']}
    with (out / 'qualification.json').open('x') as stream:
        json.dump(result, stream, indent=2)
        stream.write('\n')
        stream.flush()
        os.fsync(stream.fileno())
    assert time.monotonic() - start < 56
    print(json.dumps({key: value for key, value in result.items() if key != 'samples'}), flush=True)


if __name__ == '__main__':
    main()
