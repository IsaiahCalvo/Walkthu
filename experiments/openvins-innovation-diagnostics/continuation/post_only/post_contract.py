"""Make prerequisites are ordered occurrences, not a uniqueness assertion."""
import os
from pathlib import Path
import shlex

from common import identity, check_deadline
from posthoc_runtime_contract import elf_kind


def prerequisites(text, expected_target):
    if len(text.encode()) > 8 * 1024**2: raise ValueError('Dependency byte cap')
    result = None
    for line in text.replace('\\\n', ' ').splitlines():
        if not line.strip(): continue
        if ': ' in line: target, body = line.split(': ', 1)
        elif line.endswith(':'): target, body = line[:-1], ''
        else: raise ValueError('Unsupported dependency syntax')
        if shlex.split(target) == [str(expected_target)]:
            if result is not None: raise ValueError('Duplicate output rule')
            result = shlex.split(body)
        elif body.strip(): raise ValueError('Unexpected populated dependency rule')
    if not result: raise ValueError('Missing output prerequisites')
    return result  # Repeated includes/library groups retain every occurrence.


def audit_dependencies(actions, compile_pins, runtime_pins, before, overlay_pins, deadline):
    generated = {row['output'] for row in actions}
    observations = {}; occurrences = []
    for action in actions:
        path = Path(action['dependency_file'])
        if path.is_symlink() or not path.is_file() or path.stat().st_size > 8 * 1024**2:
            raise ValueError('Exact bounded dependency file absent')
        for raw in prerequisites(path.read_text(), action['output']):
            check_deadline(deadline)
            normalized = os.path.abspath(raw)
            # A lexical ../ spelling is admitted only when actual filesystem
            # resolution agrees; symlink/.. reinterpretation is not normalized away.
            if Path(raw).resolve(strict=True) != Path(normalized).resolve(strict=True):
                raise ValueError('Lexical normalization changes consumed path identity')
            if raw in generated:
                if action['name'].startswith('compile-'): raise ValueError('Compile consumed generated object')
                category = 'recorded-new-output'; expected = None
            elif raw in overlay_pins:
                category = 'recorded-reviewed-overlay'; expected = overlay_pins[raw]
            elif normalized in compile_pins:
                category = 'original-frozen-input'; expected = compile_pins[normalized]
            elif action['name'].startswith('link-') and str(Path(raw).resolve(strict=True)) in runtime_pins:
                elf_kind(raw, 3)
                category = 'approved-canonical-runtime-link-only'
                expected = runtime_pins[str(Path(raw).resolve(strict=True))]
            else: raise ValueError('Unadmitted consumed input: ' + raw)
            if raw not in observations: observations[raw] = identity(raw, deadline)
            observed = observations[raw]
            if expected is not None and observed['sha256'] != expected:
                raise ValueError('Consumed byte identity differs')
            if normalized in before and observed != before[normalized]:
                raise ValueError('Consumed identity differs from original before ledger')
            occurrences.append({'action': action['name'], 'raw_path': raw, 'normalized_path': normalized,
                                'category': category, 'current_identity_key': raw})
    return {'occurrences': occurrences, 'current_raw_observations': observations,
            'historical_extra_raw_alias_chains_attested': False,
            'scope': 'Exact original selected/canonical byte basis plus dedicated current post-only raw observations'}
