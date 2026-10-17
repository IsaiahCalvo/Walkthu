"""Pure GNU reuse planner. Saved metadata is NOT current artifact admission."""
import hashlib
import json
from pathlib import PurePosixPath as Path
import shlex
import re

HOST = '/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host'
ORIGIN = '/workspace/scratch/indoor-generic-cloud-selftest/experiments/native-basalt-jni'
EXCLUDED = {ORIGIN+'/full-build/host_consumer.cpp',
            ORIGIN+'/prepared/backend.cpp', ORIGIN+'/prepared/frontend.cpp'}
GNU_COMPILER = '/usr/bin/x86_64-linux-gnu-g++-14'


def canonical_sha(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':'),allow_nan=False).encode()).hexdigest()


def argv_of(entry):
    argv = entry.get('arguments') or shlex.split(entry['command'])
    if type(argv) is not list or not argv or any(type(v) is not str for v in argv):
        raise ValueError('exact ordered compiler argv required')
    if argv[0] not in ('/usr/bin/c++', GNU_COMPILER):
        raise ValueError('genuine admitted GNU compiler only; no NDK/WASM reuse')
    return argv


def output_of(entry):
    argv=argv_of(entry)
    if argv.count('-o')!=1 or argv.count('-c')!=1 or argv[-1]!=entry['file']:
        raise ValueError('actual compile-only output/source operands required')
    value=Path(argv[argv.index('-o')+1])
    output=str(value if value.is_absolute() else Path(entry['directory'])/value)
    if not output.startswith(HOST+'/CMakeFiles/walkthu_basalt_host.dir/') or not output.endswith('.o') or '..' in Path(output).parts:
        raise ValueError('exact original GNU object namespace required')
    return output


def signature(argv):
    includes=[];defines={};other=[]
    for value in argv[1:]:
        if value.startswith('-I'): includes.append(value[2:])
        elif value.startswith('-D'):
            key,_,body=value[2:].partition('=')
            if key in defines and defines[key]!=body: raise ValueError('conflicting compiler definition')
            defines[key]=body
        elif value.startswith(('-std=','-O','-fexceptions','-frtti','-fPIC','-pthread')):
            other.append(value)
        elif value.startswith(('--target','--sysroot','-sWASM')) or value=='-shared':
            raise ValueError('foreign target/compiler semantics')
    return {'compiler':GNU_COMPILER,'include_order':includes,'defines':defines,'semantic_flags':sorted(set(other))}


def core_table(entries, build, dependency, full):
    if (build['status']!='passed-GNU-core-build-and-ELF-only' or
            dependency['status']!='passed-dependency-discovery-only' or
            build['source_pre_guard'] is not True or build['source_post_guard'] is not True or
            build['final_cleanup']['remaining_owned_children'] or
            any(g['absent'] is not True for g in build['final_groups'])):
        raise ValueError('actual GNU terminal evidence is not successful/clean')
    if len(entries)!=22 or len({e['file'] for e in entries})!=22 or full['math_TU_count']!=14:
        raise ValueError('original22 compile /14math denominator differs')
    if {e['file'] for e in entries if e['file'] in EXCLUDED}!=EXCLUDED:
        raise ValueError('exact old consumer/backend/frontend replacement set required')
    known=dict(full['candidate_source_tool_platform_closure'])
    for path,pin in dependency['measured_header_closure'].items():
        if path in known and known[path]!=pin:
            raise ValueError('conflicting historical source/header byte identity')
        known[path]=pin
    table=[];seen=set()
    for index,entry in enumerate(entries):
        source=entry['file'];argv=argv_of(entry);obj=output_of(entry)
        if obj in seen:raise ValueError('duplicate actual object output')
        seen.add(obj)
        expected=dependency['compile_signatures'][source]
        if signature(argv)!=expected:raise ValueError('GNU define/flag/ordered include signature differs')
        if source in EXCLUDED:continue
        headers=dependency['preprocessor_TU_headers'][source]
        record=build['actual_compiler_depfiles'][source]
        if (record['depfile']!=obj+'.d' or record['header_count']!=len(headers) or
                record['matches_admitted_preprocessor_paths'] is not True or len(set(headers))!=len(headers)):
            raise ValueError('actual GNU .d/header accounting differs')
        # Critical noncommutation condition: the old core must not depend on any
        # legacy batch wrapper header being shadowed for the new three units.
        if any(p.startswith(ORIGIN+'/include/') or p.startswith(ORIGIN+'/prepared/') for p in headers):
            raise ValueError('reused core depends on a changed ABI wrapper header')
        if source not in known or any(p not in known for p in headers):
            raise ValueError('core source/header byte pin missing')
        if obj not in build['actual_link_inputs']:raise ValueError('object not consumed by actual original GNU link')
        table.append({'original_index':index,'source':source,'source_pin':known[source],
            'object':obj,'object_pin':build['actual_link_inputs'][obj],
            'ordered_compile_argv':argv,'compile_cwd':entry['directory'],
            'signature':expected,'actual_depfile':record,'header_count':len(headers),
            'header_set_sha256':canonical_sha(sorted(headers)),
            'header_pin_map_sha256':canonical_sha({p:known[p] for p in sorted(headers)}),
            'legacy_batch_wrapper_dependencies':[]})
    if ([r['original_index'] for r in table]!=list(range(1,20)) or
            len(full['math_translation_units'])!=14 or
            {r['source'] for r in table if r['source'] in full['math_translation_units']}!=set(full['math_translation_units'])):
        raise ValueError('all19 GNU core objects /14original math units required')
    return table


def compile_argv(entry, source, output, prepared):
    """Keep literal GNU options/order; only declared v2 prefix/source/output differ."""
    argv=argv_of(entry);old_output=argv[argv.index('-o')+1]
    result=[argv[0],'-I'+prepared+'/include','-I'+prepared]
    for value in argv[1:]:
        result.append(output if value==old_output else source if value==entry['file'] else value)
    if output_of(entry).endswith('/jni.cpp.o'):raise ValueError('JNI is not part of this GNU executable')
    return result


def commands(entries, table, out, source_root):
    by_source={e['file']:e for e in entries};prepared=out+'/prepared'
    new={ORIGIN+'/full-build/host_consumer.cpp':('consumer.cpp',source_root+'/consumer.cpp'),
         ORIGIN+'/prepared/backend.cpp':('backend.cpp',prepared+'/backend.cpp'),
         ORIGIN+'/prepared/frontend.cpp':('frontend.cpp',prepared+'/frontend.cpp')}
    jobs=[];ordered_objects=[]
    for entry in entries:
        source=entry['file']
        if source not in new:ordered_objects.append(output_of(entry));continue
        name,current=new[source];obj=out+'/'+name+'.o'
        argv=compile_argv(entry,current,obj,prepared)
        # Compiler-generated preflight and real compile .d must have equal sets;
        # all consumed paths require frozen byte admission before the compile.
        pre=argv[:];pre[pre.index('-o'):pre.index('-o')+2]=[];pre.remove('-c')
        pre=pre[:-1]+['-M','-MF',out+'/'+name+'.pre.d','-MT',obj,pre[-1]]
        actual=argv[:-2]+['-MD','-MF',obj+'.d',*argv[-2:]]
        jobs.append({'name':name,'source':current,'object':obj,'preprocess_argv':pre,'compile_argv':actual,
                     'old_argv_source':source,'new_prefix_includes':[prepared+'/include',prepared]})
        ordered_objects.append(obj)
    if len(jobs)!=3 or len(ordered_objects)!=22 or len(table)!=19:
        raise ValueError('exact19reused+3fresh GNU link cohort required')
    return {'fresh_jobs':jobs,'ordered_objects':ordered_objects,
        'link_argv':[argv_of(entries[0])[0],
            '-O1','-DNDEBUG','-Wl,--no-undefined','-pthread',
            '-Wl,-Map='+out+'/link.map,--trace','-Wl,--dependency-file='+out+'/link.d',
            *ordered_objects,'-o',out+'/walkthu_front_witness','-ldl'],
        'JNI_compiled':False,'math_compilation':False,'NDK_or_WASM_object_reuse':False,
        'current_artifact_admission':False}


def verify_link_recipe(ninja,entries):
    """Reconcile the saved actual Ninja edge, rather than assume index ordering."""
    match=re.search(r'^build walkthu_basalt_host: (CXX_EXECUTABLE_LINKER_\S+) (.+)\n((?:  [^\n]*\n)+)',ninja,re.M)
    if not match:raise ValueError('exact original GNU executable link edge required')
    objects=[str(Path(v) if Path(v).is_absolute() else Path(HOST)/v) for v in shlex.split(match[2])]
    if objects!=[output_of(entry) for entry in entries]:raise ValueError('original link edge/index order differs')
    values=dict(line.strip().split(' = ',1) for line in match[3].splitlines() if ' = ' in line)
    expected={'FLAGS':'-O1 -DNDEBUG','LINK_LIBRARIES':'-ldl',
        'LINK_FLAGS':'-Wl,-Map='+HOST.rsplit('/host',1)[0]+'/host-link.map,--trace    -Wl,--no-undefined -pthread -Wl,--dependency-file=CMakeFiles/walkthu_basalt_host.dir/link.d'}
    if any(values.get(k)!=v for k,v in expected.items()):raise ValueError('actual original GNU link options differ')
    return {'ordered_objects':objects,'literal_recorded_options':expected,'target':'GNU-executable'}
