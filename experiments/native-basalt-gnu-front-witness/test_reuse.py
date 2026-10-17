# SPDX-License-Identifier: MIT
"""Authored metadata faults only; no compiler, real object or sensor input reads."""
import copy
from pathlib import Path
import tempfile
import unittest
import reuse as r
from build_worker import deps,candidate_inputs


def fixture():
    sources=[r.ORIGIN+'/full-build/host_consumer.cpp']+[
        '/authored/gnu-core-'+str(i)+'.cpp' for i in range(1,20)]+[
        r.ORIGIN+'/prepared/backend.cpp',r.ORIGIN+'/prepared/frontend.cpp']
    entries=[];known={};depfiles={};linked={};signatures={};headers={}
    pin={'bytes':17,'sha256':'1'*64,'realpath':'/authored/header.h'}
    for i,source in enumerate(sources):
        obj=r.HOST+'/CMakeFiles/walkthu_basalt_host.dir/unit'+str(i)+'.cpp.o'
        argv=['/usr/bin/c++','-DBASALT_INSTANTIATIONS_DOUBLE','-DEIGEN_DONT_PARALLELIZE','-DNDEBUG',
              '-I'+r.ORIGIN+'/include','-I'+r.ORIGIN+'/prepared','-I/authored/system',
              '-O1','-fPIC','-fexceptions','-frtti','-pthread','-std=gnu++17','-g0','-o',obj,'-c',source]
        entries.append({'file':source,'directory':r.HOST,'arguments':argv})
        known[source]={**pin,'realpath':source};known['/authored/header.h']=pin
        linked[obj]={**pin,'realpath':obj}
        depfiles[source]={'depfile':obj+'.d','depfile_identity':{**pin,'realpath':obj+'.d'},
                          'header_count':1,'matches_admitted_preprocessor_paths':True}
        signatures[source]=r.signature(argv);headers[source]=['/authored/header.h']
    build={'status':'passed-GNU-core-build-and-ELF-only','source_pre_guard':True,'source_post_guard':True,
           'final_cleanup':{'remaining_owned_children':[]},'final_groups':[{'absent':True}],
           'actual_compiler_depfiles':depfiles,'actual_link_inputs':linked}
    dep={'status':'passed-dependency-discovery-only','compile_signatures':signatures,
         'preprocessor_TU_headers':headers,'measured_header_closure':{'/authored/header.h':copy.deepcopy(pin)}}
    full={'math_TU_count':14,'math_translation_units':sources[1:15],'candidate_source_tool_platform_closure':known}
    return entries,build,dep,full


class ReuseTests(unittest.TestCase):
    def test_exact19_and_fresh3(self):
        f=fixture();table=r.core_table(*f);cmd=r.commands(f[0],table,'/authored/fresh','/authored/source')
        self.assertEqual([x['original_index'] for x in table],list(range(1,20)))
        self.assertEqual([x['name'] for x in cmd['fresh_jobs']],['consumer.cpp','backend.cpp','frontend.cpp'])
        self.assertEqual(cmd['ordered_objects'][1:20],[x['object'] for x in table])
        self.assertFalse(cmd['JNI_compiled']);self.assertFalse(cmd['math_compilation'])

    def fault(self,change):
        f=fixture();change(*f)
        with self.assertRaises((ValueError,KeyError)):r.core_table(*f)

    def test_foreign_compiler(self):
        self.fault(lambda e,*_:e[1]['arguments'].__setitem__(0,'/ndk/clang++'))
    def test_foreign_target_even_with_matching_saved_signature(self):
        self.fault(lambda e,*_:e[1]['arguments'].insert(1,'--target=wasm32'))
    def test_changed_define(self):
        self.fault(lambda e,*_:e[1]['arguments'].insert(1,'-DNEW_NUMERICAL_MODE'))
    def test_changed_ordered_include(self):
        def change(e,*_):e[1]['arguments'][4:6]=reversed(e[1]['arguments'][4:6])
        self.fault(change)
    def test_changed_optimization(self):
        self.fault(lambda e,*_:e[1]['arguments'].insert(1,'-O3'))
    def test_missing_core(self):
        self.fault(lambda e,*_:e.pop(8))
    def test_duplicate_source(self):
        def change(e,*_):e[8]=copy.deepcopy(e[7])
        self.fault(change)
    def test_duplicate_object(self):
        def change(e,*_):e[8]['arguments'][e[8]['arguments'].index('-o')+1]=r.output_of(e[7])
        self.fault(change)
    def test_wrong_depfile(self):
        self.fault(lambda e,b,*_:b['actual_compiler_depfiles'][e[1]['file']].__setitem__('depfile','/authored/not-actual.d'))
    def test_depfile_set_not_admitted(self):
        self.fault(lambda e,b,*_:b['actual_compiler_depfiles'][e[1]['file']].__setitem__('matches_admitted_preprocessor_paths',False))
    def test_header_count_mismatch(self):
        self.fault(lambda e,b,*_:b['actual_compiler_depfiles'][e[1]['file']].__setitem__('header_count',2))
    def test_legacy_wrapper_dependency(self):
        def change(e,b,d,f):d['preprocessor_TU_headers'][e[1]['file']]=[r.ORIGIN+'/include/batch.h']
        self.fault(change)
    def test_missing_header_byte_pin(self):
        def change(e,b,d,f):d['measured_header_closure'].clear();f['candidate_source_tool_platform_closure'].pop('/authored/header.h')
        self.fault(change)
    def test_conflicting_header_pin(self):
        self.fault(lambda e,b,d,f:d['measured_header_closure']['/authored/header.h'].__setitem__('sha256','2'*64))
    def test_unlinked_object(self):
        self.fault(lambda e,b,*_:b['actual_link_inputs'].pop(r.output_of(e[1])))
    def test_historical_failed_build(self):
        self.fault(lambda e,b,*_:b.__setitem__('status','failed'))
    def test_historical_cleanup_unknown(self):
        self.fault(lambda e,b,*_:b['final_groups'][0].__setitem__('absent',None))
    def test_wrong_math_cohort(self):
        self.fault(lambda e,b,d,f:f['math_translation_units'].__setitem__(0,'/authored/foreign-math.cpp'))
    def test_preflight_and_compile_same_options(self):
        f=fixture();cmd=r.commands(f[0],r.core_table(*f),'/authored/fresh','/authored/source')
        for job in cmd['fresh_jobs']:
            self.assertEqual(r.signature(job['preprocess_argv']),r.signature(job['compile_argv']))
            self.assertEqual(job['compile_argv'][-1],job['source'])
            self.assertIn('-MD',job['compile_argv']);self.assertIn('-M',job['preprocess_argv'])
            self.assertEqual(job['compile_argv'][1:3],['-I/authored/fresh/prepared/include','-I/authored/fresh/prepared'])

    def test_actual_link_recipe_matches_order(self):
        e,*_=fixture();body='build walkthu_basalt_host: CXX_EXECUTABLE_LINKER__Release '+ ' '.join(r.output_of(x) for x in e)+'\n'
        body+='  FLAGS = -O1 -DNDEBUG\n  LINK_LIBRARIES = -ldl\n  LINK_FLAGS = -Wl,-Map='+r.HOST.rsplit('/host',1)[0]+'/host-link.map,--trace    -Wl,--no-undefined -pthread -Wl,--dependency-file=CMakeFiles/walkthu_basalt_host.dir/link.d\n'
        self.assertEqual(len(r.verify_link_recipe(body,e)['ordered_objects']),22)
        with self.assertRaises(ValueError):r.verify_link_recipe(body.replace('-O1 -DNDEBUG','-O3 -DNDEBUG'),e)

    def test_link_recipe_cannot_replace_or_reorder_objects(self):
        e,*_=fixture();body='build walkthu_basalt_host: CXX_EXECUTABLE_LINKER__Release '+ ' '.join(r.output_of(x) for x in reversed(e))+'\n  FLAGS = -O1 -DNDEBUG\n'
        with self.assertRaisesRegex(ValueError,'order differs'):r.verify_link_recipe(body,e)

    def test_linker_phony_rules_are_not_dependencies(self):
        with tempfile.TemporaryDirectory() as d:
            f=Path(d)/'authored.d';f.write_text('target: /authored/one.o \\\n /authored/two.a\n\n/authored/two.a:\n')
            self.assertEqual(deps(f,d),['/authored/one.o','/authored/two.a'])

    def test_dependency_escaped_space_and_relative_source(self):
        with tempfile.TemporaryDirectory() as d:
            f=Path(d)/'authored.d';f.write_text('target: ../source.cpp /authored/two\\ words.h\n')
            self.assertEqual(deps(f,d),sorted([str((Path(d)/'../source.cpp').resolve()),'/authored/two words.h']))

    def test_wrapper_only_GNU_measured_header_is_candidate(self):
        f=fixture();extra={'bytes':12,'sha256':'3'*64,'realpath':'/authored/GNU-wrapper-only-dlfcn.h'}
        f[2]['measured_header_closure'][extra['realpath']]=extra
        known=candidate_inputs(f[3],f[2],{})
        self.assertEqual(known[extra['realpath']],extra)
        self.assertNotIn('/authored/unobserved-header.h',known)

    def test_header_candidate_alias_conflict_rejects(self):
        f=fixture();f[2]['measured_header_closure']['/authored/header.h']['sha256']='9'*64
        with self.assertRaisesRegex(ValueError,'conflicting canonical'):candidate_inputs(f[3],f[2],{})


if __name__=='__main__':unittest.main()
