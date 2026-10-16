"""Exact-cache/header guards only; no estimator or compiler execution."""
import json
import os
from pathlib import Path
import re
import shlex
import struct
import build_native as native
from capture_resume_inputs import parse_deps, path_identity


def command_words(command):
    words = shlex.split(command)
    result = []; index = 0
    while index < len(words):
        if words[index] == '-MD': index += 1; continue
        if words[index] in ('-MT','-MF'): index += 2; continue
        result.append(words[index]); index += 1
    return result


def parse_plan(text, compilation, expected, cache):
    commands = {}; sequences = []
    for line in text.splitlines():
        if line == 'ninja: Entering directory `' + str(cache) + "'": continue
        if not line: continue
        match = re.fullmatch(r'\[([0-9]+)/([0-9]+)\] (.+)', line)
        if not match: raise ValueError('Unexpected dry-run content or regeneration')
        sequences.append((int(match[1]),int(match[2])))
        command = match[3]; words = shlex.split(command)
        if '-o' not in words or any('cmake' in Path(w).name or Path(w).name == 'ninja' for w in words):
            raise ValueError('Regeneration/unrecognized dry-run command')
        output = words[words.index('-o')+1]
        if output not in expected or output in commands: raise ValueError('Extra/duplicate/cached rebuild output')
        if output.endswith('.o'):
            if output not in compilation or command_words(command) != command_words(compilation[output]):
                raise ValueError('Compiler command differs from original compilation database')
        commands[output] = command
    count=len(expected)
    if set(commands)!=set(expected) or sequences!=[(i,count) for i in range(1,count+1)]:
        raise ValueError('Incomplete/incorrect pending target action sequence')
    return commands


def compilation_commands(cache):
    rows=json.loads((cache/'compile_commands.json').read_text()); result={}
    for row in rows:
        words=shlex.split(row['command']); output=words[words.index('-o')+1]
        if output in result: raise ValueError('Duplicate compiler output')
        result[output]=row['command']
    return result


def object_inventory(cache):
    return {str(p.relative_to(cache)) for p in cache.rglob('*.o') if p.is_file()}


def validate_objects(cache, partial, complete=False, failed_partial=False):
    expected={row['path'] for row in partial['objects']}
    allowed=expected|set(partial['remaining_compile_outputs']) if complete else expected
    actual=object_inventory(cache)
    if failed_partial:
        allowed=expected|set(partial['remaining_compile_outputs'])
        if not expected<=actual<=allowed:raise ValueError('Unexpected/missing failed-partial object set')
    elif actual!=allowed: raise ValueError('Unexpected/missing cached object set')
    for row in partial['objects']:
        p=cache/row['path']
        if native.sha(p)!=row['sha256']: raise ValueError('Completed object changed')
    for name in (expected if failed_partial else allowed):
        with (cache/name).open('rb') as f: data=f.read(20)
        if len(data)!=20 or data[:6]!=bytes([127,69,76,70,2,1]) or struct.unpack('<HH',data[16:20])!=(1,62):
            raise ValueError('Object is not an ELF64 little-endian x86_64 relocatable')


def validate_headers(closure):
    roots=[Path(p) for p in closure['system_roots']]
    actual={str(p) for root in roots for p in root.rglob('*') if p.is_file()}
    actual.update(str(p) for p in Path(closure.get('system_top','/usr/include')).iterdir() if p.is_file())
    if actual!=set(closure['system_include_file_set']): raise ValueError('System include file set changed')
    for path, identity in closure['files'].items():
        if path_identity(path)!=identity: raise ValueError('Source/header/link identity changed')


def validate_receipts(external, original):
    paths=list((external/'build-attempts').glob('*/receipt.json'))
    if {p.parent.name for p in paths}!={x['attempt'] for x in original['attempts']}: raise ValueError('Original attempt set changed')
    for row in original['attempts']:
        p=external/'build-attempts'/row['attempt']/'receipt.json'
        if native.sha(p)!=row['receipt_sha256']: raise ValueError('Original receipt changed')
    return original['charged_whole_wall_s']


def verify_source_profile(here, external, profile, phase):
    if phase not in ('before','after','failed'): raise ValueError('Unknown source profile phase')
    native.verify_files(here,profile['owned_files'])
    # The original cache can refer to its first checkout even when this wrapper
    # is later imported from the integrated root checkout.
    native.verify_files(Path('/'),profile['absolute_build_inputs'])
    if native.sha(here/'preflight-freeze.json')!=profile['native_source_freeze_sha256']:
        raise ValueError('Native source freeze changed')
    source,preparation=native.validate_frozen_inputs(external,json.loads((here/'preflight-freeze.json').read_text()))
    original=json.loads((here/'results/native-original-stage-summary.json').read_text())
    validate_receipts(external,original)
    partial=json.loads((here/'results/native-timeout-partial-inventory.json').read_text())
    cache=Path(profile['cache'])
    if str(cache)!=profile['cache'] or cache!=external/'build-attempts'/partial['attempt']/'build':
        raise ValueError('Cache path differs from original completed objects')
    for name,digest in partial['build_descriptor_files'].items():
        if phase!='before' and name=='.ninja_log': continue
        if native.sha(cache/name)!=digest: raise ValueError('Original cached descriptor changed')
    if phase=='before' and native.sha(cache/'.ninja_deps')!=profile['ninja_deps_sha256']:
        raise ValueError('Original dependency database changed')
    closure_path=Path(profile['header_closure'])
    if native.sha(closure_path)!=profile['header_closure_sha256']: raise ValueError('Header closure manifest changed')
    closure=json.loads(closure_path.read_text());validate_headers(closure)
    validate_objects(cache,partial,complete=phase=='after',failed_partial=phase=='failed')
    if phase!='before':validate_final_ninja_log(cache,partial,complete=phase=='after')
    return cache,source,preparation,partial,closure


def validate_final_ninja_log(cache, partial, complete=True):
    records={}
    for line in (cache/'.ninja_log').read_text().splitlines():
        if line.startswith('#'):continue
        fields=line.split('\t')
        if len(fields)!=5 or fields[3] in records: raise ValueError('Final Ninja action log malformed/duplicate')
        records[fields[3]]=fields
    objects={row['path'] for row in partial['objects']}|set(partial['remaining_compile_outputs'])
    allowed=objects|{'libov_msckf_lib.so','walkthu_calibration_driver'}
    original={row['path'] for row in partial['objects']}
    if (complete and set(records)!=allowed) or (not complete and not original<=set(records)<=allowed):
        raise ValueError('Final Ninja actions incomplete/unexpected')
    for row in partial['objects']:
        fields=records[row['path']]
        if (int(fields[0]),int(fields[1]),fields[4])!=(row['ninja_start_ms'],row['ninja_end_ms'],row['ninja_command_hash']):
            raise ValueError('Completed cached action was replaced')
    return {'completed_compile_actions':sum(name.endswith('.o') for name in records),
            'completed_link_actions':sum(name in records for name in ('libov_msckf_lib.so','walkthu_calibration_driver')),
            'all_original_cached_action_records_preserved':True}


def new_compilation_evidence(cache, partial):
    """Only completed planned actions with real new object bytes prove compile."""
    validate_final_ninja_log(cache,partial,complete=False)
    records={line.split('\t')[3]:line.split('\t') for line in (cache/'.ninja_log').read_text().splitlines()
             if line and not line.startswith('#')}
    evidence=[]
    for name in partial['remaining_compile_outputs']:
        if name not in records:continue
        path=cache/name
        with path.open('rb') as stream:header=stream.read(20)
        if len(header)!=20 or header[:6]!=bytes([127,69,76,70,2,1]) or struct.unpack('<HH',header[16:20])!=(1,62):
            raise ValueError('Newly registered compile output is not an ELF relocatable')
        row=records[name]
        evidence.append({'path':name,'sha256':native.sha(path),'bytes':path.stat().st_size,
                         'ninja_start_ms':int(row[0]),'ninja_end_ms':int(row[1]),'ninja_command_hash':row[4]})
    return evidence


def audit_post_dependencies(text, cache, source, external, baseline, partial, prefix_inventory):
    deps=parse_deps(text)
    expected={row['path'] for row in partial['objects']}|set(partial['remaining_compile_outputs'])
    if set(deps)!=expected: raise ValueError('Final dependency object set incomplete/extra')
    for name,row in baseline['objects'].items():
        if deps[name]!=row: raise ValueError('Cached per-object dependency record changed')
    source_pins=json.loads((native.HERE/'results/observer-preparation.json').read_text())['instrumented_source_hashes']
    count=0
    for row in deps.values():
        for name in row['paths']:
            path=Path(name) if Path(name).is_absolute() else cache/name
            key=str(Path(os.path.abspath(path)))
            if key in baseline['files']:
                if path_identity(path)!=baseline['files'][key]: raise ValueError('Final dependency identity changed')
            else:
                resolved=path.resolve(strict=True)
                if resolved.is_relative_to(source):
                    rel=str(resolved.relative_to(source)); expected_hash=source_pins.get(rel)
                elif resolved.is_relative_to(external/'native-prefix'):
                    rel=str(resolved.relative_to(external/'native-prefix'));expected_hash=prefix_inventory['files'].get(rel)
                else: raise ValueError('New dependency lacks a pre-continuation source/header pin')
                if expected_hash is None or native.sha(resolved)!=expected_hash: raise ValueError('New original dependency changed')
            count+=1
    return {'objects':len(deps),'dependency_occurrences':count,'all_consumed_headers_precontinuation_pinned':True,
            'historical_cached_header_attestation':False}
