"""Freeze a future exclusive full gate. Does not cut over output or run npm."""
import argparse
import ast
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import uuid
from next_binding import snapshot
from shared_dist_binding import snapshot_directory, snapshot_build_info

HERE = Path(__file__).resolve().parent


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', required=True, type=Path)
    parser.add_argument('--plan', required=True, type=Path)
    parser.add_argument('--label', required=True)
    parser.add_argument('--output-parent', type=Path, default=Path('/workspace/scratch'))
    parser.add_argument('--output-readers-released', action='store_true')
    parser.add_argument('--release', action='store_true')
    args = parser.parse_args()
    if not args.output_readers_released:
        raise RuntimeError('Freeze only after exclusive output ownership is released')
    root = args.root.resolve(strict=True)
    parent = args.output_parent.resolve(strict=True)
    if not str(parent).startswith('/workspace/scratch') or args.plan.exists():
        raise RuntimeError('Need workspace output parent and fresh plan')
    supervisor = root / 'scripts/check-application-gate.py'
    trees = next(ast.literal_eval(n.value) for n in ast.parse(supervisor.read_text()).body
                 if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'source_paths' for t in n.targets))
    def git(*argv):
        return subprocess.check_output(['git', *argv], cwd=root, text=True, timeout=10).strip()
    if git('status', '--porcelain', '--untracked-files=all', '--', *trees):
        raise RuntimeError('Protected application source must be clean')
    node = Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
    npm = node.parent / 'npm'
    version = subprocess.check_output([str(node), '--version'], text=True, timeout=5).strip()
    if version != 'v22.23.3':
        raise RuntimeError('Cached Node22 identity differs')
    output = parent / ('walkthu-final-gate-v18-' + str(uuid.uuid4()))
    paths = {'wrapper': HERE/'run.py', 'monitor': HERE/'resource_watch.py',
             'binding': HERE/'next_binding.py', 'dist_binding': HERE/'shared_dist_binding.py', 'supervisor': supervisor, 'node': node,
             'npm': npm, 'python': Path(sys.executable).resolve(), 'git': Path(shutil.which('git')).resolve()}
    plan = {'schema': 'walkthu-final-gate-resource-plan-v12', 'release': args.release,
            'label': args.label, 'root': str(root), 'command': ['npm', 'run', 'verify:lint'],
            'workers': 1, 'node_options': '--max-old-space-size=2048',
            'phase_caps_s': {'preflight': 30, 'execution': 3600, 'cleanup': 20, 'postcheck': 30},
            'outer_cap_s': 3740, 'resource_period_s': .5, 'resource_samples_capacity': 8000,
            'projected_extra_bytes': 3221225472,
            'source_commit': git('rev-parse', 'HEAD'),
            'source_trees': {path: git('rev-parse', 'HEAD:' + path) for path in trees},
            'tools': {name: {'path': str(path), 'sha256': digest(path)} for name, path in paths.items()},
            'output_directory': str(output), 'output_readers_released': True,
            'next_binding': snapshot(root/'apps/web/.next'),
            'shared_dist_binding': snapshot_directory(root/'packages/shared/dist'),
            'build_info_binding': snapshot_build_info(root/'apps/web/tsconfig.tsbuildinfo'),
            'output_limits': {'tmp_floor_bytes': 536870912, 'workspace_floor_bytes': 134217728,
                              'workspace_prospective_admission_bytes': 419430400,
                              'sampled_not_disk_quota': True},
            'variant': 'v18-workspace-output-temp-default-Next-and-shared-dist-cutover/v2'}
    plan['tools']['node']['version'] = version
    args.plan.parent.mkdir(parents=True, exist_ok=True)
    with args.plan.open('x') as stream:
        stream.write(json.dumps(plan, indent=2)+'\n')
    sha = digest(args.plan)
    print(json.dumps({'plan': str(args.plan), 'sha256': sha, 'release': args.release,
        'output': str(output), 'command': [str(paths['python']), str(paths['wrapper']),
        '--plan', str(args.plan), '--plan-sha256', sha]}))


if __name__ == '__main__':
    main()
