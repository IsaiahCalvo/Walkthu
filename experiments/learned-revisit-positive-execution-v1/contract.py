# SPDX-License-Identifier: MIT
"""Small explicit receipt adapter; no datasets, worker imports or reference reader."""
import hashlib
import json
import math
import os
from pathlib import Path
import stat

M = 1024**2
RESULT_FILES = {'aggregate_sha256': 'aggregate.json',
    'compact_colocation_proxy_sha256': 'compact-colocation-proxy.json',
    'ordered_curve_proxy_sha256': 'ordered-curve-proxy.json',
    'proxy_work_sha256': 'proxy-work.json',
    'pre_category_seal_sha256': 'pre-category-seal.json'}


def captured(pin, maximum=2*M):
    """Parse/execute only the SAME captured bytes that were authenticated."""
    p = Path(pin['path'])
    if not p.is_absolute() or p.is_symlink() or str(p.resolve()) != pin['realpath'] or pin['realpath'] != str(p):
        raise ValueError('canonical-regular-file-required')
    with os.fdopen(os.open(p, os.O_RDONLY | os.O_NOFOLLOW), 'rb') as stream:
        s = os.fstat(stream.fileno())
        if not stat.S_ISREG(s.st_mode) or s.st_size != pin['bytes'] or s.st_size > maximum:
            raise ValueError('bounded-pinned-size')
        raw = stream.read(maximum+1)
    if len(raw) != pin['bytes'] or hashlib.sha256(raw).hexdigest() != pin['sha256']:
        raise ValueError('same-captured-source-or-metadata-drift')
    return raw


def observed_completion(started, now, cap):
    if not all(type(v) in (int, float) and math.isfinite(v) for v in (started, now, cap)) or cap <= 0 or now < started or now-started >= cap:
        raise TimeoutError('completion-observed-at-or-after-phase-deadline')
    return now-started


def controls_admitted(receipt, tool, receipt_sha, plan_sha):
    if not (receipt.get('status') == 'passed' and receipt.get('plan_sha256') == plan_sha and
            receipt.get('source_held') is True and receipt.get('tests_run') == 22 and
            receipt.get('control_count') == 22 and receipt.get('failures') == 0 and
            receipt.get('errors') == 0 and receipt.get('skipped') == 0 and
            receipt.get('final_owned_children') == [] and
            receipt.get('cached_data_or_reference_bodies_read') is False and
            tool.get('actual_tool_exit') == 0 and tool.get('group_absent') is True and
            type(tool.get('actual_wall_s')) in (int, float) and 0 <= tool['actual_wall_s'] < 35):
        raise ValueError('actual22-controls-receipt-and-tool-required')
    terminal = json.loads(tool['stdout'])
    if terminal.get('status') != 'passed' or terminal.get('receipt_sha256') != receipt_sha:
        raise ValueError('actual22-terminal-receipt-join')


def inventory(root, maximum=8*M):
    root = Path(root)
    if not root.exists():
        return {'bytes': 0, 'files': {}}
    if root.is_symlink() or not root.is_dir():
        raise ValueError('owned-output-directory')
    files = {}; total = 0
    for p in sorted(root.rglob('*')):
        s = p.lstat()
        if stat.S_ISLNK(s.st_mode) or not (stat.S_ISDIR(s.st_mode) or stat.S_ISREG(s.st_mode)):
            raise ValueError('owned-output-regular-only')
        if stat.S_ISREG(s.st_mode):
            if s.st_size > M:
                raise ValueError('owned-output-one-MiB-file-cap')
            total += s.st_size
            if total > maximum:
                raise ValueError('owned-output-eight-MiB-combined-cap')
            files[str(p.relative_to(root))] = {'bytes': s.st_size, 'sha256': hashlib.sha256(p.read_bytes()).hexdigest()}
    return {'bytes': total, 'files': files}


def worker_admitted(receipt, plan_sha, output, return_code, observed_wall):
    observed_completion(0, observed_wall, 160)
    if return_code != 0 or not (receipt.get('status') == 'passed' and
            receipt.get('plan_sha256') == plan_sha and receipt.get('queries') == 1374 and
            receipt.get('training') == 171 and receipt.get('source_and_input_postguards_held') is True and
            receipt.get('new_provided_reference_body_read') is True and
            receipt.get('new_sensor_body_read') is False and receipt.get('classifier_or_guard_execution') is False):
        raise ValueError('unchanged-full1374-171-worker-receipt-and-actual-return-required')
    files = inventory(output)['files']
    for key, name in RESULT_FILES.items():
        if name not in files or receipt.get(key) != files[name]['sha256']:
            raise ValueError('worker-result-hash-join')
    seal = json.loads((Path(output)/'pre-category-seal.json').read_bytes())
    if (seal.get('queries') != 1374 or seal.get('training') != 171 or
            seal.get('categories_opened') is not False or seal.get('new_classifier_or_guard_execution') is not False):
        raise ValueError('complete-all-query-pre-category-seal')
    return files


DEPENDENCY_KEYS = {'new_decisions', 'new_seal', 'new_observation', 'new_tool', 'old_categories', 'old_predictions'}


class DependencyError(ValueError):
    def __init__(self, key, cause_class):
        super().__init__('bounded-input-dependency-preflight-failed')
        self.dependency_key = key
        self.dependency_failure_class = cause_class if cause_class in {'FileNotFoundError', 'PermissionError', 'ValueError', 'OSError'} else 'UNKNOWN'


def verify_dependencies(pins):
    """Hash exact six saved metadata dependencies, without semantic label parsing."""
    if set(pins) != DEPENDENCY_KEYS: raise ValueError('exact-six-saved-dependencies')
    hashes = {}; sizes = {}
    for key in sorted(DEPENDENCY_KEYS):
        pin = dict(pins[key]); pin['realpath'] = pin['path']
        try: raw = captured(pin)
        except Exception as error: raise DependencyError(key, type(error).__name__) from None
        hashes[key] = hashlib.sha256(raw).hexdigest(); sizes[key] = len(raw)
    return {'verified_count': 6, 'sha256_by_key': hashes, 'bytes_by_key': sizes,
            'saved_category_dependency_hashed': True, 'semantic_label_parse': False,
            'provided_reference_body_opened': False}
