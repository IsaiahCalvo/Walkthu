"""Strict current-cache guards; no compiler, numerical estimator or dataset I/O."""
import json
import math
import os
from pathlib import Path
import struct
import build_native as native
from capture_resume_inputs import parse_deps, path_identity
from capture_driver_inputs import action_records, DRIVER_OBJECT, LIBRARY
from resume_contract import object_inventory, validate_headers, verify_source_profile

DRIVER = 'walkthu_calibration_driver'


def elf(path, kind):
    with path.open('rb') as stream: header=stream.read(20)
    if len(header)!=20 or header[:6]!=bytes([127,69,76,70,2,1]) or struct.unpack('<HH',header[16:20])!=(kind,62):
        raise ValueError('Unexpected ELF class/endianness/type/machine')


def validate_cache(cache, baseline, capture, phase):
    if phase not in ('before','failed','after'): raise ValueError('Unknown cache phase')
    objects={row['path'] for row in baseline['objects']}
    allowed=objects|{DRIVER_OBJECT}
    actual=object_inventory(cache)
    if len(objects)!=35 or not objects<=actual<=allowed: raise ValueError('Unexpected/missing current cached objects')
    if phase=='before' and actual!=objects: raise ValueError('Driver object exists before reviewed one-shot stage')
    if phase=='after' and actual!=allowed: raise ValueError('Completed driver object absent')
    for row in baseline['objects']:
        path=cache/row['path'];elf(path,1)
        if native.sha(path)!=row['sha256']: raise ValueError('Current cached object changed')
    library=cache/LIBRARY;elf(library,3)
    if native.sha(library)!=baseline['library']['sha256']: raise ValueError('Original library relinked/changed')
    records=action_records(cache);cached=capture['cached_action_records']
    if set(cached)!=objects|{LIBRARY}: raise ValueError('Starting action set is not35objects and library')
    if not set(cached)<=set(records)<=set(cached)|{DRIVER_OBJECT,DRIVER}: raise ValueError('Unexpected/missing action')
    for name,fields in cached.items():
        if records[name]!=fields: raise ValueError('Cached Ninja action replaced/rebuilt')
    if phase=='before' and records!=cached: raise ValueError('New action before reviewed launch')
    if phase=='after' and set(records)!=set(cached)|{DRIVER_OBJECT,DRIVER}: raise ValueError('Target action set incomplete')
    for name in set(records)-set(cached): elf(cache/name,1 if name==DRIVER_OBJECT else 3)
    if phase=='before' and (cache/DRIVER).exists(): raise ValueError('Executable exists before launch')
    for name,digest in capture['cache_descriptors'].items():
        if phase!='before' and name in ('.ninja_log','.ninja_deps'): continue
        if native.sha(cache/name)!=digest: raise ValueError('Build descriptor changed/regenerated')
    return {'cached_objects_preserved':35,'cached_library_preserved':True,
            'cached_action_records_preserved':36,'new_actions':sorted(set(records)-set(cached))}


def driver_compilation_evidence(cache, capture):
    records=action_records(cache)
    if DRIVER_OBJECT not in records: return None
    if DRIVER_OBJECT in capture['cached_action_records']: raise ValueError('Driver was already cached')
    elf(cache/DRIVER_OBJECT,1)
    return {'path':DRIVER_OBJECT,'sha256':native.sha(cache/DRIVER_OBJECT),
            'bytes':(cache/DRIVER_OBJECT).stat().st_size,'ninja_action':records[DRIVER_OBJECT]}


def audit_dependencies(text, cache, closure, source, source_pins, prefix, prefix_pins, complete):
    records=parse_deps(text)
    cached={**closure['compile_records'],**closure['link_records']}
    required=set(cached)|({DRIVER_OBJECT,DRIVER} if complete else set())
    if not required<=set(records)<=set(cached)|{DRIVER_OBJECT,DRIVER}: raise ValueError('Dependency output set missing/extra')
    for name,row in cached.items():
        if records.get(name)!=row: raise ValueError('Cached compile/link dependency record changed')
    count=0
    for output,row in records.items():
        if output not in cached: elf(cache/output,1 if output==DRIVER_OBJECT else 3)
        for name in row['paths']:
            path=Path(name) if Path(name).is_absolute() else cache/name
            key=os.path.abspath(path)
            if key in closure['files']:
                if path_identity(path)!=closure['files'][key]: raise ValueError('Pre-stage consumed input changed')
            elif path.resolve().is_relative_to(source):
                if source_pins.get(str(path.resolve().relative_to(source)))!=native.sha(path): raise ValueError('Unpinned/changed source dependency')
            elif path.resolve().is_relative_to(prefix):
                if prefix_pins.get(str(path.resolve().relative_to(prefix)))!=native.sha(path): raise ValueError('Unpinned/changed prefix dependency')
            elif output==DRIVER and path==cache/DRIVER_OBJECT:
                # New executable link may consume only its separately observed new object.
                if DRIVER_OBJECT not in records: raise ValueError('Driver link input has no compile dependency record')
                elf(path,1)
            else: raise ValueError('Consumed input lacks a pre-stage pin')
            count+=1
    return {'compile_records':sum(name.endswith('.o') for name in records),
            'link_records':sum(name in (LIBRARY,DRIVER) for name in records),
            'dependency_occurrences':count,'cached_records_preserved':True,
            'all_new_consumed_inputs_pre_stage_pinned_except_new_driver_object':True,
            'historical_cached_header_attestation':False,'historical_link_input_attestation':False}


def validate_prior_history(external,receipts,expected_wall):
    expected={row['path'] for row in receipts}
    actual={str(path) for folder in ('build-attempts','resume-attempts')
            for path in (external/folder).glob('*/receipt.json')}
    if actual!=expected: raise ValueError('Prior stage receipt set changed')
    charged=0
    if len({row['path'] for row in receipts})!=len(receipts): raise ValueError('Duplicate prior stage receipt')
    for row in receipts:
        path=Path(row['path'])
        if native.sha(path)!=row['sha256']: raise ValueError('Prior stage receipt changed')
        receipt=json.loads(path.read_text());wall=receipt['wall_s']
        if receipt['status']=='pending' or type(wall) not in (int,float) or not math.isfinite(wall) or wall<0: raise ValueError('Prior stage wall unknown')
        charged+=wall
    if not math.isfinite(charged) or charged!=expected_wall: raise ValueError('Prior stage aggregate changed')


def verify_profile(here,external,profile,phase):
    native.verify_files(here,profile['owned_files'])
    if native.sha(here/'resume-freeze.json')!=profile['resume_freeze_sha256']: raise ValueError('Earlier600source freeze changed')
    old=json.loads((here/'resume-freeze.json').read_text())
    cache,source,preparation,_,_=verify_source_profile(here,external,old,'failed')
    validate_prior_history(external,profile['prior_receipts'],profile['prior_charged_wall_s'])
    capture_path=Path(profile['capture_receipt'])
    if native.sha(capture_path)!=profile['capture_receipt_sha256']: raise ValueError('Current capture receipt changed')
    capture=json.loads(capture_path.read_text())
    if capture['status']!='captured-needs-independent-source-review' or capture['cache']!=str(cache): raise ValueError('Wrong cache capture')
    closure_path=Path(capture['closure'])
    if native.sha(closure_path)!=capture['closure_sha256']: raise ValueError('Current dependency closure manifest changed')
    closure=json.loads(closure_path.read_text());validate_headers(closure)
    baseline=json.loads((here/'results/resume-actual-partial-artifacts.json').read_text())
    summary=validate_cache(cache,baseline,capture,phase)
    return cache,source,preparation,capture,closure,summary
