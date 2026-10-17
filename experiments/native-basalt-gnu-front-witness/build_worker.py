# SPDX-License-Identifier: MIT
"""Fresh GNU3TU worker. Invoke only through the pinned outer run.py owner."""
import hashlib
import json
import os
from pathlib import Path
import shlex
import subprocess
import struct
import sys
import time
import reuse


def identity(path):
    p=Path(path);before=p.stat();h=hashlib.sha256()
    with p.open('rb') as f:
        for b in iter(lambda:f.read(1024**2),b''):h.update(b)
    after=p.stat()
    if (before.st_dev,before.st_ino,before.st_mtime_ns,before.st_ctime_ns,before.st_size)!=(after.st_dev,after.st_ino,after.st_mtime_ns,after.st_ctime_ns,after.st_size):
        raise ValueError('input changed while hashing')
    return {'bytes':after.st_size,'sha256':h.hexdigest(),'realpath':str(p.resolve())}


def read(pin):
    p=Path(pin['path']);body=p.read_bytes()
    if {'bytes':len(body),'sha256':hashlib.sha256(body).hexdigest(),'realpath':str(p.resolve())}!={k:pin[k] for k in ['bytes','sha256','realpath']}:
        raise ValueError('metadata byte drift')
    return json.loads(body)


def deps(path,cwd):
    b=Path(path).read_text().replace('\\\n',' ')
    if ':' not in b:raise ValueError('actual Make depfile required')
    # GNU ld appends empty phony rules. Only the primary target's continued
    # prerequisite line is dependency data; those later rule targets are not.
    primary=b.split(':',1)[1].splitlines()[0]
    return sorted({str((Path(v) if Path(v).is_absolute() else Path(cwd)/v).resolve()) for v in shlex.split(primary)})


def candidate_inputs(full,dependency,immutable):
    """Fresh wrappers need the old GNU wrapper headers, not just core union.

    Every candidate remains byte-admitted at its actual preflight use. This map
    never admits arbitrary newly discovered headers or a foreign platform map.
    """
    known={}
    for group in [full['candidate_source_tool_platform_closure'],dependency['measured_header_closure'],immutable]:
        for path,pin in group.items():
            key=pin['realpath']
            if key in known and known[key]!=pin:raise ValueError('conflicting canonical GNU candidate identity')
            known[key]=pin
    return known


def build(execution,out,plan_path,expected_plan_sha):
    started=time.monotonic();p=read(execution['source_plan']);preparation=read(execution['current_preparation'])
    evidence_path=out/'build-evidence.json'
    result={'schema':'walkthu-GNU-v2-three-TU-build/v1','status':'pending','commands':[],
        'reused_GNU_objects':19,'new_GNU_TUs':3,'math_TUs_compiled':0,'JNI_compiled':False,
        'NDK_or_WASM_objects_reused':False,'estimator_executed':False,'Android_executed':False,
        'native_qualified':False,'physical_accuracy':None,'source_pre_guard':False,'source_post_guard':False}
    def save():
        result['elapsed_s_lower_bound']=time.monotonic()-started
        evidence_path.write_text(json.dumps(result,indent=2)+'\n')
    def verify(path,pin):
        if identity(path)!=pin:raise ValueError('exact current input/alias differs:'+str(path))
    immutable=dict(p['metadata_inputs']);immutable.update(p['owned_source']);immutable.update(p['canonical_v2_source'])
    immutable.update(p['reuse']['selected_core_header_pins']);immutable.update(p['actual_old_link_inputs'])
    for row in p['reuse']['cohort']:
        immutable[row['source']]=row['source_pin'];immutable[row['object']]=row['object_pin']
        immutable[row['actual_depfile']['depfile']]=row['actual_depfile']['depfile_identity']
    # Only the current snapshot's compiler/helper entries extend the historical
    # map. Old owned planner source pins are not substituted for the final source.
    for path,pin in preparation['matched_saved_identities'].items():
        if path.startswith('/usr/bin/'):immutable[path]=pin
    immutable.update(preparation['supplementary_current_GNU_helpers_not_historically_pinned'])
    full=read(execution['original_full_plan'])
    dependency=read(execution['original_dependency']);original_index=read(execution['original_index'])
    known=candidate_inputs(full,dependency,immutable)
    generated={};preflight={};compiled={}
    def guard():
        if identity(plan_path)['sha256']!=expected_plan_sha:raise ValueError('execution plan drift')
        for path,pin in immutable.items():verify(path,pin)
        for row in p['reuse']['cohort']:
            if deps(row['actual_depfile']['depfile'],row['compile_cwd'])!=sorted(dependency['preprocessor_TU_headers'][row['source']]):
                raise ValueError('original actual depfile set differs')
        reuse.verify_link_recipe(Path(execution['actual_ninja']['path']).read_text(),original_index)
    def run(name,argv,cap):
        row={'name':name,'argv':argv,'status':'started'};result['commands'].append(row);save();at=time.monotonic()
        try:
            with (out/(name+'.log')).open('xb') as log:
                child=subprocess.Popen(argv,cwd=out,stdout=log,stderr=subprocess.STDOUT)
                row['pid']=child.pid;save();row['exit_code']=child.wait(timeout=cap)
            row['completion_observed_wall_s']=time.monotonic()-at
            if row['completion_observed_wall_s']>=cap or row['exit_code']!=0:raise ValueError('command failed or completion late:'+name)
            row['status']='passed'
        except BaseException as e:
            row.update(status='failed',error_type=type(e).__name__)
            # The outer subreaper owns/reaps every descendant, including compiler
            # grandchildren if this worker is terminated or the leader times out.
            raise
        finally:save()
    def admitted(paths):
        answer={}
        for path in paths:
            pin=generated.get(path,known.get(path))
            if pin is None:raise ValueError('unadmitted fresh GNU dependency:'+path)
            verify(path,pin);answer[path]=pin
        return answer
    try:
        save();guard();result['source_pre_guard']=True
        run('prepare-v2',p['future_preparation_argv'],30)
        for path in (out/'prepared').rglob('*'):
            if path.is_symlink():raise ValueError('generated source symlink')
            if path.is_file():generated[str(path.resolve())]=identity(path)
        result['generated_source_pins']=generated
        jobs=p['future_commands']['fresh_jobs']
        # Preflight ALL3 before any compiler output. Every header must already
        # have an independently frozen byte pin or be fresh derived owned source.
        for job in jobs:
            run(job['name']+'-preflight',job['preprocess_argv'],60)
            preflight[job['name']]=admitted(deps(out/(job['name']+'.pre.d'),out))
        for job in jobs:
            run(job['name']+'-compile',job['compile_argv'],240)
            paths=deps(job['object']+'.d',out)
            if paths!=sorted(preflight[job['name']]):raise ValueError('fresh actual .d differs from admitted preflight')
            admitted(paths);compiled[job['name']]={'object':identity(job['object']),'depfile':identity(job['object']+'.d'),'header_pins':preflight[job['name']]}
        run('link',p['future_commands']['link_argv'],90)
        expected_objects={r['object']:r['object_pin'] for r in p['reuse']['cohort']}
        expected_objects.update({job['object']:compiled[job['name']]['object'] for job in jobs})
        expected_order=p['future_commands']['ordered_objects'];trace={};observed_objects=[]
        old_excluded={reuse.output_of(e) for e in original_index if e['file'] in reuse.EXCLUDED}
        for line in (out/'link.log').read_text().splitlines():
            value=line.strip()
            if not value or any(c.isspace() for c in value):continue
            file=Path(value.split('(',1)[0]);file=file if file.is_absolute() else out/file
            if not file.is_file():continue
            key=str(file.resolve())
            if key in old_excluded:raise ValueError('old ABI1 glue reached new link')
            pin=expected_objects.get(key,p['actual_old_link_inputs'].get(key))
            if pin is None:raise ValueError('unadmitted actual GNU link input:'+key)
            verify(key,pin);trace[key]=pin
            if key in expected_objects:observed_objects.append(key)
        if observed_objects!=expected_order:raise ValueError('actual link object order/cohort differs')
        link_deps=deps(out/'link.d',out)
        # The linker depfile also names its newly produced executable. All other
        # paths must be the exact observed, admitted link input paths.
        executable=out/'walkthu_front_witness'
        if any(path!=str(executable) and path not in trace for path in link_deps):raise ValueError('unaccounted GNU linker dependency')
        with executable.open('rb') as f:elf_header=f.read(64)
        if (len(elf_header)!=64 or elf_header[:7]!=b'\x7fELF\x02\x01\x01' or
                struct.unpack_from('<H',elf_header,16)[0] not in [2,3] or
                struct.unpack_from('<H',elf_header,18)[0]!=62):
            raise ValueError('actual GNU64 little-endian x86 executable ELF required')
        for path,pin in generated.items():verify(path,pin)
        for group in preflight.values():admitted(list(group))
        guard();result.update(status='passed',source_post_guard=True,generated_source_unchanged=True,
            actual_fresh_compilation=compiled,actual_link_inputs=trace,actual_link_order=observed_objects,
            actual_link_depfile=identity(out/'link.d'),ELF=identity(executable),
            ELF_header={'class':64,'endian':'little','machine':'x86_64','type':struct.unpack_from('<H',elf_header,16)[0],
                        'inspection_scope':'file header only; no loaded runtime or Android claim'},
            ELF_kind='GNU-executable-not-shared-library; static/runtime admission still separate',
            no_numerical_or_geometry_runtime_claim=True)
        return result
    except BaseException as e:
        result.update(status='failed',error_type=type(e).__name__,error=str(e)[:400]);raise
    finally:save()
