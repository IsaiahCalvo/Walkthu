"""Explicitly admitted small source/tool freeze; never installs or edits original inputs."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import resource
import shutil
import subprocess
import time

from memory_accounting import read_snapshot

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
ORIGINAL = Path('/workspace/scratch/indoor-runtime')
OLD_OWNER = '/tmp/walkthu-viewer-browser-gauge/'
BASE = '05dfc9ada8e7a72315cbbbbd6fb2856e31002b52'
MIB = 1024**2
started = time.monotonic()
parser = argparse.ArgumentParser()
parser.add_argument('--execute', action='store_true', required=True)
parser.add_argument('--expected-head', required=True)
parser.add_argument('--other-growth-bytes', required=True, type=int)
parser.add_argument('--output-directory', type=Path, required=True)
args = parser.parse_args()
assert args.other_growth_bytes >= 0
resource.setrlimit(resource.RLIMIT_AS, (128*MIB, 128*MIB))
resource.setrlimit(resource.RLIMIT_FSIZE, (16*MIB, 16*MIB))


def guard():
    assert time.monotonic()-started < 20, 'freeze-deadline'
    memory = read_snapshot()
    assert memory['conservativeAccountedBytes'] + 128*MIB + args.other_growth_bytes + 1024*MIB < 15*1024*MIB, 'freeze-resource-admission'
    assert shutil.disk_usage(ROOT).free >= 128*MIB and shutil.disk_usage('/tmp').free >= 512*MIB, 'freeze-filesystem-floor'


def git(*argv, body=None):
    guard()
    return subprocess.check_output(['git', '-c', 'core.preloadIndex=false', '-c', 'index.threads=1', '-c', 'checkout.workers=1', *argv], input=body, cwd=ROOT, timeout=max(.1, 20-(time.monotonic()-started)))


def digest(path):
    value = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(MIB), b''):
            guard()
            value.update(block)
    return value.hexdigest()


guard()
assert git('rev-parse', 'HEAD').decode().strip() == args.expected_head, 'unexpected-source-head'
assert not git('status', '--porcelain', '--untracked-files=no').strip(), 'tracked-source-dirty'
out = args.output_directory.resolve()
assert not out.exists() and not out.is_relative_to(ROOT) and not out.is_relative_to(ORIGINAL), 'new-external-output-required'
old = json.loads(git('show', BASE+':apps/web/src/components/viewer/indoor-tracking/browser-gauge/checks/boundary-focused-plan.json'))
source = [pin for pin in old['pins'] if pin['path'].startswith(OLD_OWNER)]
assert len(source) == 1030 and sum(pin['bytes'] for pin in source) == 12798472, 'reviewed-source-forecast-changed'
paths = sorted({pin['path'][len(OLD_OWNER):] for pin in source})
paths = sorted(set(paths) | {'apps/web/eslint.config.mjs', 'apps/web/package.json', 'apps/mobile/tsconfig.json', 'apps/mobile/package.json', 'packages/shared/package.json', 'packages/shared/tsconfig.json', 'package-lock.json', 'package.json'})
paths = sorted(set(paths) | {'apps/mobile/modules/walkthu-native-basalt/tsconfig.mount.json', 'apps/mobile/modules/walkthu-native-basalt/tsconfig.final.json', 'apps/mobile/modules/walkthu-native-basalt/tsconfig.async.json'})
paths = sorted(set(paths) | set(git('ls-tree', '-r', '--name-only', 'HEAD', 'docs/research/carry-heading-current-audit-new').decode().splitlines()))
# Sparse checkout writes only new working-tree source copies; existing committed
# panel/test bodies remain at this worktree's own immutable Git commit.
literal_pattern = lambda path: '/'+''.join('\\'+char if char in '\\*?[]!#' else char for char in path)+'\n'
git('sparse-checkout', 'add', '--stdin', body=''.join(literal_pattern(path) for path in paths).encode())
source_bytes = sum((ROOT/path).stat().st_size for path in paths)
assert source_bytes <= 32*MIB, 'declared-new-source-allocation-bound'
alias = ROOT/'node_modules'
target = ORIGINAL/'node_modules'
if alias.is_symlink():
    assert alias.readlink() == target, 'unexpected-new-dependency-alias'
else:
    assert not alias.exists(), 'refuse-existing-node-modules-path'
    alias.symlink_to(target, target_is_directory=True)
out.mkdir()
baseline = out/'audit-base-panel.tsx.txt'
baseline.write_bytes(git('show', BASE+':apps/web/src/components/viewer/indoor-tracking/indoor-tracking-panel.tsx'))
baseline.chmod(0o444)
pin_paths = {ROOT/path for path in paths}
pin_paths.update(Path(pin['path']) for pin in old['pins'] if not pin['path'].startswith(OLD_OWNER))
pin_paths.update(path for path in HERE.iterdir() if path.is_file())
pin_paths.add(baseline)
# These complete package implementation bodies supplement the tiny CLI shims.
# React/jsdom and remaining installed transitives retain the separate historical
# full-body guard scope; this focused freeze is not a new whole-install audit.
for package, directory in [('vitest', 'dist'), ('vite', 'dist/node'), ('eslint', 'lib'), ('esbuild', 'lib')]:
    home = target/package
    pin_paths.add(home/'package.json')
    pin_paths.update(path for path in (home/directory).rglob('*') if path.is_file() and path.suffix in {'.js', '.mjs', '.cjs', '.json'})
pin_paths.add(target/'eslint/bin/eslint.js')
pin_paths.update({target/'expo/package.json', target/'expo/tsconfig.base.json'})
esbuild_binary = target/'@esbuild/linux-x64/bin/esbuild'
assert esbuild_binary.is_file(), 'exact-linux-esbuild-required'
pin_paths.add(esbuild_binary)
pins = []
for path in sorted(pin_paths):
    guard()
    before = path.stat()
    hashed = digest(path)
    after = path.stat()
    identity = lambda stat: [stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_mode]
    assert identity(before) == identity(after), 'freeze-body-mutated'
    pins.append({'path': str(path), 'sha256': hashed, 'bytes': before.st_size, 'identity': identity(before)})
assert git('rev-parse', 'HEAD').decode().strip() == args.expected_head
assert not git('status', '--porcelain', '--untracked-files=no').strip()
node = '/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'
vitest = str(target/'vitest/vitest.mjs')
config = str(HERE/'focused.config.mts')
common = [node, '--max-old-space-size=640', vitest, 'run', '--config', config, '--configLoader', 'runner']
plan = {
    'schema': 'walkthu-carry-heading-order-boundary-frozen/v1', 'sourceHead': args.expected_head,
    'auditBase': BASE, 'root': str(ROOT), 'pins': pins,
    'aliases': [{'path': str(alias), 'target': str(target)}],
    'otherReservationBytes': args.other_growth_bytes, 'memoryFloorBytes': 1024*MIB,
    'globalBoundBytes': 15*1024*MIB, 'memoryAccounting': read_snapshot()['accounting'],
    'wholeSeconds': 40, 'workSeconds': 25, 'outputBytes': 256*1024, 'cpu': [0],
    'cachePaths': ['/tmp/walkthu-carry-heading-order-boundary-test-cache-v1'], 'cacheBytes': 64*MIB,
    'baseline': str(baseline),
    'phases': {
        'red': {'command': common+['--testNamePattern', 'withdraws the active arrow on rejected source-clock rollback and cannot revive that context'], 'cwd': str(ROOT), 'ownRssBytes': 768*MIB},
        'green': {'command': common, 'cwd': str(ROOT), 'ownRssBytes': 768*MIB},
        'lint': {'command': [node, '--max-old-space-size=320', str(target/'eslint/bin/eslint.js'), '--config', str(ROOT/'apps/web/eslint.config.mjs'), str(ROOT/'apps/web/src/components/viewer/indoor-tracking/indoor-tracking-panel.tsx'), str(ROOT/'apps/web/src/components/viewer/indoor-tracking/indoor-tracking-panel.test.tsx')], 'cwd': str(ROOT/'apps/web'), 'ownRssBytes': 512*MIB},
    },
    'expectedGreenTests': 25, 'expectedGreenFiles': 1,
    'dependencyScope': 'Exact declared 1030-source closure plus explicit full Vitest/Vite/ESLint/esbuild implementation bodies and lock/entry/version pins; remaining installed transitive bodies rely on separately recorded prior unchanged original-body audit, not independently rehashed here.',
}
plan_path = out/'frozen-plan.json'
plan_path.write_text(json.dumps(plan, indent=2)+'\n')
guard()
receipt = {'schema': 'walkthu-carry-heading-order-boundary-freeze-result/v1', 'sourceHead': args.expected_head,
           'planPath': str(plan_path), 'planSha256': digest(plan_path), 'pinCount': len(pins),
           'declaredSourceBytes': source_bytes,
           'elapsedSeconds': time.monotonic()-started, 'peakSelfRssBytes': resource.getrusage(resource.RUSAGE_SELF).ru_maxrss*1024,
           'testsExecuted': False, 'originalInputsEdited': False, 'success': True}
(out/'freeze-receipt.json').write_text(json.dumps(receipt, indent=2)+'\n')
print(json.dumps(receipt))
