"""Read-only, bounded allocation forecast AFTER the H8 owner releases its root.

This command writes only NEW external evidence. It creates no worktree, source
body, dependency hardlink or .next link. Input hashes and exact stat snapshots
make the result consumable by a separately admitted materialization phase.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import stat
import subprocess
import time

START = time.monotonic()
M = 1024 ** 2
G = 1024 ** 3
q = argparse.ArgumentParser()
q.add_argument('--canonical', required=True, type=Path)
q.add_argument('--browser', required=True, type=Path)
q.add_argument('--dependencies', required=True, type=Path)
q.add_argument('--dependencies-sha256', required=True)
q.add_argument('--donors', required=True, type=Path)
q.add_argument('--donors-sha256', required=True)
q.add_argument('--browser-terminal', required=True, type=Path)
q.add_argument('--browser-terminal-sha256', required=True)
q.add_argument('--browser-released', action='store_true')
q.add_argument('--source-head', required=True)
q.add_argument('--future-root', required=True, type=Path)
q.add_argument('--output', required=True, type=Path)
q.add_argument('--allocation-model', choices=('legacy64', 'split-metadata'), default='legacy64')
a = q.parse_args()
canonical = a.canonical.resolve()
browser = a.browser.resolve()
future = a.future_root.absolute()
assert a.browser_released and not a.output.exists() and not future.exists()
assert future.is_relative_to('/tmp') and browser.is_relative_to('/tmp')
assert a.output.is_relative_to('/dev/shm')
assert browser != canonical and os.stat(browser).st_dev == os.stat(future.parent).st_dev


def meta(path):
    s = Path(path).stat()
    assert stat.S_ISREG(s.st_mode) and not Path(path).is_symlink(), str(path)
    return {name: getattr(s, name) for name in
            ('st_dev', 'st_ino', 'st_size', 'st_mtime_ns', 'st_ctime_ns', 'st_nlink')}


def sha(path):
    assert time.monotonic() - START < 85, 'forecast work85s'
    before = meta(path)
    with Path(path).open('rb') as stream:
        digest = hashlib.file_digest(stream, 'sha256').hexdigest()
    assert before == meta(path), 'body metadata changed while hashing'
    return digest


def source_hashes(path):
    before = meta(path)
    body = hashlib.sha256()
    blob = hashlib.sha1(('blob ' + str(before['st_size']) + '\0').encode())
    with Path(path).open('rb') as stream:
        while chunk := stream.read(M):
            assert time.monotonic() - START < 85, 'forecast work85s'
            body.update(chunk)
            blob.update(chunk)
    assert before == meta(path), 'source changed while hashing'
    return body.hexdigest(), blob.hexdigest()


def git(directory, *args):
    return subprocess.check_output(['git', *args], cwd=directory, timeout=10)


def git_tree(directory):
    result = {}
    for item in git(directory, 'ls-tree', '-rz', 'HEAD').split(b'\0'):
        if item:
            fields, relative = item.split(b'\t', 1)
            mode, kind, blob = fields.decode().split()
            result[relative.decode()] = {'mode': mode, 'kind': kind, 'blob': blob}
    return result


def immutable_source(relative):
    # Only declared tracked ordinary source may donate bodies. Build/cache paths
    # stay independent even if someone accidentally committed one previously.
    return not any(part in ('node_modules', '.next', '.vite', '.vite-temp', '__pycache__',
                            'dist', 'build', 'cache', '.cache') for part in Path(relative).parts) \
        and not relative.endswith('.tsbuildinfo')


def choose_source(relative, intended, original, expected, intended_blob, donors):
    if immutable_source(relative):
        for donor in donors:
            candidate = donor['root'] / relative
            if (donor['tree'].get(relative) == intended and candidate.is_file()
                    and not candidate.is_symlink()
                    and candidate.resolve(strict=True) == candidate
                    and bool(candidate.stat().st_mode & 0o111) == (intended['mode'] == '100755')):
                candidate_sha, candidate_blob = source_hashes(candidate)
                if candidate_sha == expected and candidate_blob == intended_blob:
                    return candidate, str(donor['root'])
    return original, None


def allocation_models(copy_bytes, directory_count, observed_directory_blocks, pointer_bytes,
                      free, conservative):
    """Prospective engineering reserves; observed zero blocks is not an OS bound."""
    directory_pages = directory_count * 4096
    legacy_metadata = max(64 * M, directory_pages + 16 * M)
    split_tmp_metadata = max(32 * M, observed_directory_blocks) + pointer_bytes
    workspace_git = 8 * M
    kernel_metadata = max(32 * M, directory_pages)
    models = {}
    for name, tmp_metadata, workspace_metadata, kernel in (
            ('legacy64', legacy_metadata, 0, 0),
            ('split-metadata', split_tmp_metadata, workspace_git, kernel_metadata)):
        new_tmp = copy_bytes + tmp_metadata
        new_global = new_tmp + workspace_metadata + kernel
        row = {'allocationModel': name, 'metadataAllowanceBytes': tmp_metadata,
               'newTmpAllocationReserveBytes': new_tmp,
               'workspaceGitMetadataReserveBytes': workspace_metadata,
               'globalKernelMetadataReserveBytes': kernel,
               'newGlobalAllocationReserveBytes': new_global,
               'tmpRequiredBeforeMaterializationBytes': new_tmp + 128 * M + 512 * M + 32 * M,
               'workspaceRequiredBeforeMaterializationBytes': 128 * M + workspace_metadata}
        row['tmpForecastFits'] = free['/tmp'] >= row['tmpRequiredBeforeMaterializationBytes']
        row['workspaceForecastFits'] = free['/workspace'] >= row['workspaceRequiredBeforeMaterializationBytes']
        row['devshmForecastFits'] = free['/dev/shm'] >= 256 * M + 128 * M + 512 * M
        row['materializationGlobalForecastFits'] = conservative + new_global + 512 * M + 128 * M + G < 15 * G
        row['finalGlobalForecastFits'] = conservative + new_global + 3 * G + 128 * M + G + 256 * M + 128 * M + 128 * M < 15 * G
        models[name] = row
    return models


def observe():
    s = {k: int(v) for k, v in
         (x.split() for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())}
    e = {k: int(v) for k, v in
         (x.split() for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())}
    assert not any(e[k] for k in ('oom', 'oom_kill', 'oom_group_kill'))
    return {'memory_current': int(Path('/sys/fs/cgroup/memory.current').read_text()),
            'memory_stat': s, 'events': e,
            'conservative': sum(s[k] for k in
                                ('anon', 'shmem', 'kernel', 'file_dirty', 'file_writeback', 'unevictable')),
            'free': {p: os.statvfs(p).f_bavail * os.statvfs(p).f_frsize
                     for p in ('/tmp', '/workspace', '/dev/shm')}}


assert sha(a.dependencies) == a.dependencies_sha256
assert sha(a.donors) == a.donors_sha256
assert sha(a.browser_terminal) == a.browser_terminal_sha256
assert git(canonical, 'rev-parse', 'HEAD').decode().strip() == a.source_head
assert not git(canonical, 'status', '--porcelain', '--untracked-files=all').strip()
before = observe()
assert before['conservative'] + 256 * M + 128 * M + G < 15 * G
rows = []
parents = set()
intended_tree = git_tree(canonical)
donor_spec = json.loads(a.donors.read_bytes())
assert donor_spec['schema'] == 'walkthu-final-source-donors/v1'
assert donor_spec['donors'] and len(donor_spec['donors']) <= 4
donors = []
for entry in donor_spec['donors']:
    donor = Path(entry['root'])
    assert entry['ownerReleased'] is True and entry['scope'] == 'tracked-ordinary-source-only'
    assert donor.is_relative_to('/tmp') and donor.is_dir() and not donor.is_symlink()
    assert donor.resolve(strict=True) == donor, 'donor alias/parent symlink forbidden'
    assert donor.resolve() != canonical and donor.stat().st_dev == os.stat(future.parent).st_dev
    assert git(donor, 'rev-parse', 'HEAD').decode().strip() == entry['head']
    assert donor not in [item['root'] for item in donors], 'duplicate donor root'
    donors.append({'root': donor, 'head': entry['head'], 'tree': git_tree(donor)})
tracked = git(canonical, 'ls-files', '-z').decode().rstrip('\0').split('\0')
for relative in tracked:
    assert relative and not Path(relative).is_absolute() and '..' not in Path(relative).parts
    original = canonical / relative
    expected, intended_blob = source_hashes(original)
    intended = intended_tree[relative]
    assert intended['kind'] == 'blob' and intended['mode'] in ('100644', '100755')
    assert intended_blob == intended['blob'], 'canonical body differs from intended Git blob'
    assert bool(original.stat().st_mode & 0o111) == (intended['mode'] == '100755')
    selected, chosen_donor = choose_source(relative, intended, original, expected, intended_blob, donors)
    link = chosen_donor is not None
    selected_stat = meta(selected)
    rows.append({'relative': relative, 'sha256': expected, 'selected': str(selected),
                 'hardlinked': link, 'donorRoot': chosen_donor, 'intendedGitBlob': intended_blob,
                 'canonicalStat': meta(original), 'selectedStat': selected_stat,
                 'logicalBytes': selected_stat['st_size'],
                 'newBodyAllocationBytes': 0 if link else ((selected_stat['st_size'] + 4095) // 4096) * 4096})
    parents.update(str(p) for p in Path(relative).parents if str(p) != '.')
deps = json.loads(a.dependencies.read_bytes())
assert deps['files']
regular_paths = set()
dependency_parents = set()
for row in deps['files']:
    path = Path(row['target'])
    assert path.is_relative_to(browser) and path not in regular_paths
    relative = path.relative_to(browser)
    assert relative.parts[0] == 'node_modules' or relative.parts[:3] in (
        ('apps', 'web', 'node_modules'), ('apps', 'mobile', 'node_modules'),
        ('packages', 'shared', 'node_modules'))
    assert not path.is_symlink() and meta(path)['st_size'] == row['bytes']
    regular_paths.add(path)
    dependency_parents.update(str(p) for p in relative.parents if str(p) != '.')
git_directory = Path(git(browser, 'rev-parse', '--path-format=absolute', '--git-dir').decode().strip())
git_common = Path(git(browser, 'rev-parse', '--path-format=absolute', '--git-common-dir').decode().strip())
assert git_directory.is_relative_to('/workspace') and git_common.is_relative_to('/workspace')
assert git_directory.stat().st_dev == Path('/workspace').stat().st_dev
assert git_common.stat().st_dev == Path('/workspace').stat().st_dev
directory_observations = []
for relative in sorted(parents | dependency_parents):
    existing = browser / relative
    if existing.is_dir() and not existing.is_symlink():
        value = existing.stat()
        directory_observations.append({'relative': relative, 'device': value.st_dev,
                                       'allocatedBytes': value.st_blocks * 512})
directory_allocated = sum(row['allocatedBytes'] for row in directory_observations)
pointer_stat = (browser / '.git').stat()
assert (browser / '.git').is_file() and not (browser / '.git').is_symlink()
git_metadata = {'pointerTmpAllocatedBytes': pointer_stat.st_blocks * 512,
                'pointerTmpLogicalBytes': pointer_stat.st_size, 'pointerDevice': pointer_stat.st_dev,
                'gitDirectory': str(git_directory), 'gitCommonDirectory': str(git_common),
                'gitDirectoryDevice': git_directory.stat().st_dev,
                'gitCommonDevice': git_common.stat().st_dev,
                'existingWorktreeIndexAllocatedBytes': (git_directory / 'index').stat().st_blocks * 512,
                'observedTmpDirectories': len(directory_observations),
                'observedTmpDirectoryAllocatedBytes': directory_allocated,
                'observedTmpDirectoriesWithNonzeroBlocks': sum(row['allocatedBytes'] > 0 for row in directory_observations),
                'futureAllocationGuarantee': False}
copy_bytes = sum(row['newBodyAllocationBytes'] for row in rows)
post = observe()
models = allocation_models(copy_bytes, len(parents | dependency_parents), directory_allocated,
                           max(4096, pointer_stat.st_blocks * 512), post['free'], post['conservative'])
budget = {'sourceCopyPageRoundedBytes': copy_bytes,
          'sameHashHardlinkedSourceFiles': sum(row['hardlinked'] for row in rows),
          'trackedSourceFiles': len(rows), 'installedHardlinkFiles': len(regular_paths),
          'installedBodiesNewAllocationBytes': 0, 'newDirectoryCount': len(parents | dependency_parents),
          'normalTmpGrowthReserveBytes': 128 * M, 'tmpFloorBytes': 512 * M,
          'additionalTmpMarginBytes': 32 * M, 'newNextDevshmReserveBytes': 256 * M,
          'newEvidenceDevshmReserveBytes': 128 * M, 'devshmFloorBytes': 512 * M,
          'materializationOwnFutureBytes': 512 * M, 'otherFutureBytes': 128 * M,
          'insideMarginBytes': G, 'strictGlobalBytes': 15 * G,
          'finalOneWorkerOwnFutureBytes': 3 * G,
          **models[a.allocation_model]}
assert sha(a.dependencies) == a.dependencies_sha256
assert sha(a.donors) == a.donors_sha256
assert sha(a.browser_terminal) == a.browser_terminal_sha256
assert git(canonical, 'rev-parse', 'HEAD').decode().strip() == a.source_head
assert not git(canonical, 'status', '--porcelain', '--untracked-files=all').strip()
for donor in donors:
    assert git(donor['root'], 'rev-parse', 'HEAD').decode().strip() == donor['head']
for row in rows:
    assert meta(canonical / row['relative']) == row['canonicalStat']
    assert meta(row['selected']) == row['selectedStat']
a.output.mkdir(mode=0o700)
manifest = a.output / 'source-candidates.json'
manifest.write_text(json.dumps(rows, indent=2) + '\n')
result = {'schema': 'walkthu-final-source-allocation-forecast/v1',
          'status': 'forecast-complete', 'runtimeAdmission': False,
          'sourceHead': a.source_head, 'canonicalRoot': str(canonical), 'browserRoot': str(browser),
          'futureRoot': str(future), 'sourceManifest': {'path': str(manifest), 'sha256': sha(manifest)},
          'dependencies': {'path': str(a.dependencies), 'sha256': a.dependencies_sha256},
          'donors': {'path': str(a.donors), 'sha256': a.donors_sha256},
          'browserTerminal': {'path': str(a.browser_terminal), 'sha256': a.browser_terminal_sha256},
          'budget': budget, 'allocationModels': models, 'gitAndDirectoryMetadata': git_metadata,
          'before': before, 'after': post, 'elapsed_s': time.monotonic() - START,
          'evidenceLimits': ['Read-only source hash/stat forecast, not materialization or Next qualification.',
                             'Dependency sizes/path scope checked against sealed manifest; installed body hashes require materialization and final guards.',
                             'Metadata overhead is a conservative allowance, not a filesystem allocation guarantee.',
                             'Final verification admission must be repeated after actual materialization and freeze allocations.',
                             'H8 terminal identity and explicit owner release required; no physical tracking accuracy claim.',
                             'Only ordered, owner-released, exact-HEAD donor tracked ordinary source with intended Git blob and raw SHA256 matching is linked; mutable output/cache paths are copied instead.']}
receipt = a.output / 'forecast.json'
receipt.write_text(json.dumps(result, indent=2) + '\n')
assert time.monotonic() - START < 90
print(json.dumps({'forecast': str(receipt), 'sha256': sha(receipt), 'budget': budget,
                  'sourceHead': a.source_head, 'elapsed_s': time.monotonic() - START}), flush=True)
