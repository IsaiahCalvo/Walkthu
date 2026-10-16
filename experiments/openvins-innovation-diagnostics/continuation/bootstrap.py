"""Stdlib-only admission before executing any experiment helper source."""
import time
ENTRY_STARTED = time.monotonic()

import argparse
import hashlib
import importlib.abc
import importlib.util
import json
import os
from pathlib import Path
import sys
import types
import uuid

HERE = Path(__file__).resolve().parent
DIAGNOSTIC = HERE.parent
LEGACY = DIAGNOSTIC.parent / 'openvins-calibration'
DIAGNOSTIC_FREEZE = '91df41de58be997e9204becd091addf3a6b2ff6488e650c913c3bd2b00b14202'
EXTERNAL = Path('/workspace/scratch/openvins-innovation-external')
PHASES = {'controls': ('test_continuation.py', 20), 'hook-build': ('native_build.py', 300),
          'hook-capture': ('gt_free_capture.py', 1080)}


def write_receipt(root, result):
    data = (json.dumps(result, indent=2, allow_nan=False) + '\n').encode()
    pending = root / 'receipt.pending'
    with pending.open('xb') as stream:
        stream.write(data); stream.flush(); os.fsync(stream.fileno())
    os.replace(pending, root / 'receipt.json')
    descriptor = os.open(root, os.O_RDONLY | os.O_DIRECTORY)
    try: os.fsync(descriptor)
    finally: os.close(descriptor)
    return hashlib.sha256(data).hexdigest()


def new_attempt(phase, started, cap):
    parent = EXTERNAL / (phase + '-attempts'); parent.mkdir(exist_ok=True)
    if parent.is_symlink() or any(parent.iterdir()):
        raise ValueError('Prior phase state, including bootstrap orphan, prevents retry')
    root = parent / str(uuid.uuid4()); root.mkdir(mode=0o700)
    result = {'schema': 'walkthu-openvins-innovation-bootstrap-v1', 'phase': phase,
              'status': 'bootstrap-pending', 'started_host_monotonic_s': started, 'cap_s': cap,
              'no_children_remaining': True, 'project_imports_started': False,
              'native_qualified_positions': 0, 'seed_selected': None}
    write_receipt(root, result)
    return root, result


def publish_bootstrap(root, result, started, cap):
    result.update(wall_s=time.monotonic() - started, persisted_wall_is_lower_bound=True,
                  mandatory_postwrite_stdout_required=True)
    result['within_budget'] = result['wall_s'] <= cap
    if not result['within_budget']: result['status'] = 'failed'
    receipt_hash = write_receipt(root, result)
    wall = time.monotonic() - started
    terminal = {'schema': 'walkthu-openvins-innovation-terminal-v1', 'receipt': str(root / 'receipt.json'),
                'receipt_sha256': receipt_hash, 'status': result['status'] if wall <= cap else 'failed',
                'whole_stage_wall_s': wall, 'cap_s': cap, 'within_budget': wall <= cap,
                'after_all_terminal_durable_writes': True, 'no_children_remaining': result['no_children_remaining']}
    print(json.dumps(terminal, allow_nan=False), flush=True)
    return terminal


def checked_bytes(path, expected, deadline, limit=16 * 1024**2):
    path = Path(path)
    if time.monotonic() >= deadline or path.is_symlink() or not path.is_file() or path.stat().st_size > limit:
        raise ValueError('Bootstrap input is unavailable, expired or oversized')
    before = path.stat()
    chunks = []; total = 0; observed = hashlib.sha256()
    with path.open('rb') as stream:
        while block := stream.read(65536):
            if time.monotonic() >= deadline: raise ValueError('Bootstrap deadline exceeded')
            total += len(block)
            if total > limit: raise ValueError('Bootstrap byte cap exceeded')
            chunks.append(block); observed.update(block)
    after = path.stat()
    identity = lambda row: (row.st_dev, row.st_ino, row.st_size, row.st_mtime_ns, row.st_ctime_ns)
    if (identity(before) != identity(after) or not isinstance(expected, str) or len(expected) != 64 or
            observed.hexdigest() != expected):
        raise ValueError('Bootstrap exact input identity differs')
    return b''.join(chunks)


def checked_json(path, expected, deadline):
    # The parsed object and digest always describe the same bytes.
    return json.loads(checked_bytes(path, expected, deadline),
                      parse_constant=lambda _: (_ for _ in ()).throw(ValueError('Nonfinite bootstrap metadata')))


def collect_sources(groups, deadline):
    paths = {}; modules = {}
    for root, pins in groups:
        for name, expected in pins.items():
            path = (root / name).absolute()
            body = checked_bytes(path, expected, deadline)
            if path in paths and paths[path] != body: raise ValueError('Bootstrap source identity conflict')
            paths[path] = body
            if path.suffix == '.py':
                if path.stem in modules and modules[path.stem][0] != path:
                    raise ValueError('Ambiguous imported project module')
                modules[path.stem] = (path, body)
    return paths, modules


class VerifiedLoader(importlib.abc.Loader):
    def __init__(self, path, body): self.path, self.body = path, body
    def create_module(self, spec): return None
    def exec_module(self, module):
        module.__file__ = str(self.path)
        exec(compile(self.body, str(self.path), 'exec'), module.__dict__)


class VerifiedFinder(importlib.abc.MetaPathFinder):
    def __init__(self, modules): self.modules = modules
    def find_spec(self, fullname, path=None, target=None):
        if fullname not in self.modules: return None
        location, body = self.modules[fullname]
        return importlib.util.spec_from_loader(fullname, VerifiedLoader(location, body), origin=str(location))


def admit(args, entry, deadline):
    binding = checked_json(args.binding, args.binding_sha256, deadline)
    if (binding.get('schema') != 'walkthu-openvins-innovation-release-v1' or binding.get('execute') is not True or
            binding.get('released_phase') != args.phase or binding.get('freeze_sha256') != args.freeze_sha256):
        raise ValueError('Exact external phase/freeze release absent')
    frozen = checked_json(HERE / 'freeze.json', args.freeze_sha256, deadline)
    diagnostic = checked_json(DIAGNOSTIC / 'source-freeze.json', DIAGNOSTIC_FREEZE, deadline)
    paths, modules = collect_sources(((HERE, frozen['source_files']), (LEGACY, frozen['legacy_source_files']),
                                      (DIAGNOSTIC, diagnostic['owned_files'])), deadline)
    checked_bytes(HERE.parents[2] / frozen['report']['path'], frozen['report']['sha256'], deadline)
    review = checked_json(binding['source_review']['path'], binding['source_review']['sha256'], deadline)
    if (review.get('schema') != 'walkthu-openvins-innovation-continuation-source-review-v1' or
            review.get('status') != 'source-ack-only' or review.get('freeze_sha256') != args.freeze_sha256 or
            review.get('source_files') != frozen['source_files']):
        raise ValueError('Exact reviewed imported-source closure absent')
    interpreter = diagnostic['interpreter']
    if (sys.executable != interpreter['path'] or sys.version != interpreter['version'] or
            Path(sys.executable).resolve() != Path(interpreter['resolved'])):
        raise ValueError('Pinned bootstrap interpreter differs')
    checked_bytes(interpreter['resolved'], interpreter['resolved_executable_sha256'], deadline, 128 * 1024**2)
    checked_bytes(interpreter['venv_config'], interpreter['venv_config_sha256'], deadline)
    if any(name in sys.modules for name in modules if name != 'bootstrap'):
        raise ValueError('Project module was imported before the source guard')
    return frozen, paths[HERE / entry], modules


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--phase', choices=PHASES, required=True)
    parser.add_argument('--freeze-sha256', required=True)
    parser.add_argument('--binding', type=Path, required=True)
    parser.add_argument('--binding-sha256', required=True)
    parser.add_argument('--execute', action='store_true')
    args = parser.parse_args()
    entry, cap = PHASES[args.phase]
    if not args.execute: raise ValueError('Explicit phase execution release absent')
    root, result = new_attempt(args.phase, ENTRY_STARTED, cap)
    try:
        preflight = 60 if args.phase == 'hook-build' else 90 if args.phase == 'hook-capture' else 18
        frozen, body, modules = admit(args, entry, ENTRY_STARTED + preflight)
        code = compile(body, str(HERE / entry), 'exec')
    except Exception as error:
        result.update(status='failed', failure_type=type(error).__name__, failure=str(error))
        publish_bootstrap(root, result, ENTRY_STARTED, cap)
        raise SystemExit(1)
    result.update(status='bootstrap-verified-entry-outcome-pending', project_imports_started=None,
                  freeze_sha256=args.freeze_sha256, binding_sha256=args.binding_sha256, no_children_remaining=None)
    write_receipt(root, result)
    sys.meta_path.insert(0, VerifiedFinder(modules))
    # Execute the verified cached entry bytes and serve all local project imports
    # from that same verified byte cache, rather than reopening a changed helper.
    sys.argv = ([str(HERE / entry), '-v'] if args.phase == 'controls' else
                [str(HERE / entry), '--binding', str(args.binding), '--binding-sha256', args.binding_sha256, '--execute'])
    namespace = {'__name__': '__main__', '__file__': str(HERE / entry),
                 '_VERIFIED_BOOTSTRAP': {'started': ENTRY_STARTED, 'freeze_sha256': args.freeze_sha256,
                                         'binding_sha256': args.binding_sha256, 'phase': args.phase,
                                         'whole_cap_s': cap, 'project_source_modules': len(modules), 'attempt_root': str(root)}}
    module = types.ModuleType('__main__'); module.__dict__.update(namespace); sys.modules['__main__'] = module
    try:
        exec(code, module.__dict__)
    except SystemExit as exit_result:
        if args.phase != 'controls': raise
        result.update(status='passed' if not exit_result.code else 'failed', exit_code=int(exit_result.code or 0),
                      no_children_remaining=True, project_imports_started=True,
                      authored_controls=frozen['authored_continuation_controls'], prior_continuation_controls_review_required=False)
        observed = publish_bootstrap(root, result, ENTRY_STARTED, cap)
        raise SystemExit(0 if observed['status'] == 'passed' and observed['within_budget'] else 1)
    except Exception as error:
        if args.phase != 'controls': raise
        result.update(status='failed', failure_type=type(error).__name__, failure=str(error),
                      no_children_remaining=True, project_imports_started=True)
        publish_bootstrap(root, result, ENTRY_STARTED, cap)
        raise SystemExit(1)


if __name__ == '__main__':
    main()
