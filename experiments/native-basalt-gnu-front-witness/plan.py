# SPDX-License-Identifier: MIT
"""Freeze saved metadata and exact future GNU commands; never executes them.

This reads saved receipts/compile-index JSON and small owned/frozen source only.
It deliberately does not read current objects, compiler binaries, SDK headers,
pixels, paired vectors, the old runtime stream, or execute preparation/compiler.
"""
import argparse
import hashlib
import json
from pathlib import Path
import reuse

HERE=Path(__file__).resolve().parent
ROOT=Path('/workspace/scratch/indoor-runtime')
EXTERNAL=Path('/workspace/scratch/native-basalt-jni-external')
V2=Path(reuse.ORIGIN)/'frontend-witness-v2'
FUTURE='/workspace/scratch/native-basalt-gnu-front-witness-external/actual-v1'


def pin(path):
    b=path.read_bytes()
    return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'realpath':str(path.resolve())}


def main(output):
    if output.exists():raise ValueError('fresh source plan only')
    metadata={
        'build':EXTERNAL/'gnu-build-completion-v1/receipt.json',
        'dependency':EXTERNAL/'gnu-dependency-completion-v1/receipt.json',
        'index':EXTERNAL/'gnu-full-host-v1/host/compile_commands.json',
        'ninja':EXTERNAL/'gnu-full-host-v1/host/build.ninja',
        'full':ROOT/'experiments/native-basalt-jni/full-build/plan.json',
        'v2':V2/'source-plan.json',
        'v2_controls':V2/'results/metadata-completion-v1/summary.json',
        'thin':EXTERNAL/'gnu-601-thin-build-v1/receipt.json',
        'paced':EXTERNAL/'gnu-601-runtime-v1/receipt.json',
    }
    raw={k:p.read_bytes() for k,p in metadata.items()}
    data={k:json.loads(b) for k,b in raw.items() if k!='ninja'}
    table=reuse.core_table(data['index'],data['build'],data['dependency'],data['full'])
    actual_link_recipe=reuse.verify_link_recipe(raw['ninja'].decode(),data['index'])
    expected_v2='e40b182d0aeb9088f3c73a0b905739b30456d7fbdbc1f6df56b6f66f503381ea'
    if hashlib.sha256(raw['v2']).hexdigest()!=expected_v2:raise ValueError('wrong final native/proof source manifest')
    native_pins=data['v2']['pins']
    # Verify only this small source manifest now. Large/current artifact admission
    # stays explicitly pending and cannot be inferred from the historical table.
    for p,v in native_pins.items():
        if pin(Path(p))!=v:raise ValueError('small canonical v2 source drift')
    known={**data['full']['candidate_source_tool_platform_closure'],**data['dependency']['measured_header_closure']}
    header_paths=sorted({p for row in table for p in data['dependency']['preprocessor_TU_headers'][row['source']]})
    command=reuse.commands(data['index'],table,FUTURE,str(HERE))
    owned={str(p):pin(p) for p in sorted(HERE.iterdir()) if p.suffix in ('.py','.cpp','.ts','.md') or p.name=='LICENSE'}
    plan={
        'schema':'walkthu-gnu-front-witness-source-plan/v1',
        'status':'SOURCE-PREPARED-NOT-EXECUTION-ADMISSION','released':False,
        'source_namespace':str(HERE),'metadata_inputs':{str(metadata[k]):{'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'realpath':str(metadata[k].resolve())} for k,b in raw.items()},
        'owned_source':owned,'canonical_v2_source':native_pins,'canonical_v2_manifest_sha256':expected_v2,
        'reuse':{'cohort':table,'original_compile_indices':list(range(1,20)),
            'GNU_objects':19,'original_math_TUs':14,'fresh_GNU_TUs':3,'JNI_compilation':False,
            'NDK_or_WASM_object_reuse':False,'legacy_wrapper_headers_in_all19_core_dep_sets':0,
            'selected_core_header_pins':{p:known[p] for p in header_paths},
            'current_bytes_verified':False,'historical_objects_admitted_for_new_build':False},
        'future_preparation_argv':['python3','-B',str(V2/'prepare.py'),'--output',FUTURE+'/prepared'],
        'future_commands':command,
        'actual_original_link_recipe':actual_link_recipe,
        'actual_old_link_inputs':data['build']['actual_link_inputs'],
        'future_guard_requirements':[
            'Caller-pinned plan; all code/receipt metadata pinned before import/spawn. Fresh owned external output only.',
            'Before and after: current19 source/object/.d/header/compiler/link-input bytes and realpaths match exact saved GNU pins; no foreign object substitution.',
            'Actual compiler identity and include/DEFINE/semantic flags match every saved signature. Preserve ordered literal argv except declared v2 include/source/output substitutions.',
            'Fresh preparation verifies full41-pin canonical source and reversible original backend derivation; no preview-source authority.',
            'Three GNU -M preflights before compilation: every consumed source/header admitted, current bytes sealed; no JNI translation unit. Actual -MD sets must equal each preflight exactly.',
            'Preserve all22-object link order with only0/20/21 replaced. Verify actual link-map and link.d closure, ELF ABI/dynamic loader and current executable byte identity.',
            'Independent native creation requires actual child PID/executable file/model/declaration bytes, before first frame; no artifact identity learned from a pose.',
            'Enable Linux child subreaper before first process. Each new group owned by PID/starttime; timeout kills/reaps only owned descendants; zombies/unknown ownership fail success.',
            'Every verification/publication charged to bounded outer owner; persisted lower bounds not exact unmeasured return tail; require receipt, terminal and actual tool exit.',
        ],
        'public_case':{'path':str(EXTERNAL/'gnu-601-preparation-v2/case/case.json'),
            'bytes':1528415,'sha256':'a653a7ecf00fc10411ae3a254d25dbcb4793b9bab9cc48980b5811c974920736',
            'frames':601,'input_semantics':'unchanged measured320x240 DS/config15/author raw paired grid; no resize, epoch fit or new interpolation',
            'input_bodies_read_by_this_planner':False},
        'runtime_semantics':{'mode':'offline-file-throughput-not-source-paced-or-Android',
            'fixed_frames':601,'no_GT_or_model_fitting':True,'raw_outputs_external_only':True,
            'mandatory_actual_case_file_hashes_before_ABI':True,'every_call_in_order':True,
            'qualification':'independent prebackend witness AND unchanged strict/provider/model quality',
            'retired_policy':'never recreated or invoked again; all remaining inputs retained as policy-retired/no-candidate while independent raw proof cursor continues all601',
            'retirement':'full601 actual native close validated ONLY by complete raw proof cursor; never falsely close earlier-retired policy with full601 retirement',
            'prefixes':[1,8,32,128,300],
            'prefix_kind':'pure saved-prefix qualification, no extra estimator calls',
            'same_world_recovery_qualified':False,'native_qualified':False,'physical_accuracy':None},
        'prospective_limits':{
            'controls':{'whole_s':60,'CPU_workers':1,'forecast_bytes':939524096,'AS_bytes':536870912,'raw_reads':False,'tests_authored':24,'tests_run':False},
            'build':{'whole_s':900,'compile_each_s':240,'link_s':90,'workers':1,'forecast_bytes':2147483648,'AS_bytes':2147483648,'retained_output_bytes':268435456},
            'runtime':{'whole_s':300,'work_s':270,'cleanup_and_publication_reserve_s':30,'workers':1,'forecast_bytes':1073741824,'AS_bytes':2147483648,'retained_output_bytes':536870912,'file_limit_bytes':536870912},
            'analysis':{'whole_s':180,'node_heap_MiB':512,'workers':1,'forecast_bytes':1342177280,'retained_output_bytes':67108864},
            'fresh_admission':{'anon_shmem_kernel_ceiling_bytes':16106127360,'all_other_future_growth_charged':True,'OOM_delta':0,'watch_s':0.5,'tmp_untouched_reserve_bytes':536870912,'output_FS_untouched_reserve_bytes':134217728,'output_FS_margin_bytes':33554432,'no_OS_reservation_claim':True},
            'actual_resource_lease':None},
        'historical_scope':{'old_GNU_full_build':'passed build/ELF only;381.860s conservative historical charge',
            'old_GNU_ELF':data['build']['elf'],'old_GNU_ELF_kind':'executable-not-shared-library',
            'old601_ELF':data['thin'].get('elf'),
            'old601_geometry':'UNKNOWN: ABI1 current frontend witness unavailable; not upgraded by new metadata',
            'old_v2_controls':data['v2_controls'],
            'no_old_failure_relabeling':True},
        'pending_before_execution':['bounded owner/resource/receipt source ACK and authored controls actual result',
            'current large GNU/tool/header/object closure hashing under explicit resource lease',
            'new GNU3TU compilation/link/ELF admission','all601 actual v2 raw replay and native retirement',
            'sealed postanalysis independent witness/strict/model qualification and prefix comparisons'],
    }
    output.write_text(json.dumps(plan,indent=2,allow_nan=False)+'\n')
    print(json.dumps({'status':plan['status'],'plan_sha256':pin(output)['sha256'],'reused_GNU_objects':len(table),
        'selected_historical_core_headers':len(header_paths),'fresh_TUs':3,'current_large_bytes_verified':False,
        'tests_or_compiler_or_estimator_executed':False}))


if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);a=p.parse_args();main(a.output)
