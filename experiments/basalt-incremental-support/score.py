"""Independent post-candidate baseline parity/metadata audit; no truth or fitted trajectory."""
import argparse,hashlib,importlib.util,json,sys
from pathlib import Path
from prepare import HERE
from freeze import verify

ORIGINAL=['stereo','mono','empty','stereo-prefix','stereo-future']
NAMES=[*ORIGINAL,'mono-empty','mono-recycled']
RUNTIMES=['native','node','browser']
CONTROLS={'invalid-gyro-shape','invalid-source-valid','fractional-feature-id','fresh-owner-no-stale-packet'}
sha=lambda path:hashlib.sha256(Path(path).read_bytes()).hexdigest()


def load(path):
    path=Path(path)
    if not path.is_file()or path.is_symlink()or path.stat().st_size>16*1024*1024:raise ValueError('Bounded regular result required')
    return json.loads(path.read_text())


def ns(value):
    if type(value)is not str or not value.isascii()or not value.isdecimal()or(len(value)>1 and value[0]=='0')or not 0<=int(value)<=2**63-1:raise ValueError('Exact ns string required')
    return int(value)


def rows(path):
    path=Path(path)
    if not path.is_file()or path.is_symlink()or path.stat().st_size>16*1024*1024:raise ValueError('Bounded regular output required')
    output=[]
    for line in path.read_text().splitlines():
        if not line.strip():continue
        row=json.loads(line)
        for key in ['target_ns','consumed_imu_ns','emission_steady_ns','receipt_steady_ns','maximum_consumed_imu_gap_ns']:row[key]=ns(row[key])
        if type(row.get('revision'))is not int or row['revision']!=0:raise ValueError('Revision must be exact zero')
        if type(row.get('finite'))is not bool or type(row.get('synthetic_support_eligible'))is not bool:raise ValueError('Explicit numeric/diagnostic flags required')
        output.append(row)
    return output


def metadata(values):
    out={'outputs':len(values),'metadata_complete':0,'optimizer_converged':0,'optimizer_not_converged':0,'optimizer_warmup':0,'zero_pre_graph':0,'zero_post_graph':0,'zero_graph_and_converged':0,'native_qualified_positions':0,'all_geometric_qualification_unknown':True}
    for row in values:
        packet=row['source_support_observer']
        if packet.get('available')is not True or packet.get('metadata_complete')is not True:raise ValueError('Actual complete metadata required for this fixed source')
        if type(packet.get('source_emission_revision'))is not int or packet['source_emission_revision']!=0:raise ValueError('Actual observer revision')
        if ns(packet['target_ns'])!=row['target_ns']or ns(packet['consumed_raw_imu_ns'])!=row['consumed_imu_ns']or not row['emission_steady_ns']<=ns(packet['emission_steady_ns'])<=row['receipt_steady_ns']:raise ValueError('Observer raw clock scope mismatch')
        for key in ['source_clock','clock_epoch','frame_epoch']:
            if packet[key]!=row[key]:raise ValueError('Observer source/frame scope mismatch')
        if packet.get('native_qualified_position')is not False or row.get('native_qualified_position')is not False:raise ValueError('Native pose cannot be qualified')
        if any(packet.get(key)is not None for key in ['geometric_inlier_verification','visual_observability','same_world_recovery_qualification']):raise ValueError('Unsupported physical qualification')
        out['metadata_complete']+=1
        before=packet['graph_before']['unique_associated_ids'];after=packet['graph_after']['unique_associated_ids']
        out['zero_pre_graph']+=before==0;out['zero_post_graph']+=after==0
        begin=packet['optimizer_begin'];finish=packet['optimizer_finish']
        if begin['attempted']is False:out['optimizer_warmup']+=1
        elif finish is None:raise ValueError('Attempted optimization missing outcome')
        elif finish['converged']is True:out['optimizer_converged']+=1;out['zero_graph_and_converged']+=before==0 and after==0
        elif finish['converged']is False:out['optimizer_not_converged']+=1
        else:raise ValueError('Explicit solver flag required')
    return out


def parity_helper():
    wasm=HERE.parent/'basalt-vio-wasm'
    closure_path=Path('/workspace/scratch/basalt-vio-wasm-external/build-stage2.json')
    if sha(closure_path)!='512b1dd54598607040a218ad06c4395a20b11972ba05469348fd233dcd679f48':raise ValueError('Original comparison closure receipt changed')
    closure=load(closure_path)['source_freeze']
    if any(sha(wasm/name)!=digest for name,digest in closure.items()):raise ValueError('Original comparison transitive source changed')
    if sha(wasm/'replay.py')!='5695c003d9b1d613f20af0ede5544bfb0a43e47b78763bb64af8c9071eb85d93':raise ValueError('Original parity helper changed')
    old_path=sys.path[:];saved={key:sys.modules.get(key)for key in ['prepare','build']}
    try:
        sys.path.insert(0,str(wasm))
        for key in saved:sys.modules.pop(key,None)
        spec=importlib.util.spec_from_file_location('original_parity',wasm/'replay.py')
        parity=importlib.util.module_from_spec(spec);spec.loader.exec_module(parity)
        return parity
    finally:
        sys.path[:]=old_path
        for key,value in saved.items():
            sys.modules.pop(key,None)
            if value is not None:sys.modules[key]=value


def source_coverage(values,source,expected):
    targets=[ns(event['t_ns'])for event in source['events']if event['type']=='camera']
    if len(targets)!=expected or [row['target_ns']for row in values]!=targets or len(set(targets))!=expected:raise ValueError('Exact ordered source target coverage required')
    for row in values:
        if any(row[key]!=source['metadata'][key]for key in ['source_clock','clock_epoch','frame_epoch']):raise ValueError('Actual source/clock/frame scope mismatch')
    return {'expected_queries':expected,'emitted_queries':len(values),'missing':0,'unexpected':0,'duplicate':0,'target_mismatches':0}


def main():
    parser=argparse.ArgumentParser()
    for runtime in RUNTIMES:parser.add_argument('--'+runtime+'-receipt',required=True)
    args=parser.parse_args();receipts={};folders={}
    # Require every algorithm owner fully exited before opening output rows.
    for runtime in RUNTIMES:
        path=Path(getattr(args,runtime+'_receipt'));supervisor=load(path)
        if supervisor.get('runtime')!=runtime or supervisor.get('execution_integrity_ok')is not True or supervisor.get('within_budget')is not True or supervisor.get('no_child_running')is not True:raise ValueError('Every runtime must exit under its fixed budget')
        runner=Path(supervisor['runner_result'])
        if sha(runner)!=supervisor['runner_result_sha256']:raise ValueError('Actual runtime receipt changed')
        value=load(runner)
        if set(value['cases'])!=set(NAMES)or any(v.get('status')!='completed'for v in value['cases'].values()):raise ValueError('All fixed7cases must complete; missing cases retained as unknown')
        if set(value['controls'])!=CONTROLS or any(v.get('status')!='completed'or v.get('passed')is not True for v in value['controls'].values()):raise ValueError('Malformed/lifecycle control coverage incomplete')
        receipts[runtime]=value;folders[runtime]=runner.parent
    verify(HERE/'component-freeze.json');verify(HERE/'method-freeze.json');verify(HERE/'runtime-freeze.json')
    for runtime in RUNTIMES[1:]:
        for key in ['module_sha256','host_sha256','build_receipt_sha256','preparation_sha256','source_freeze','exact_canonical_input_sha256']:
            if receipts[runtime][key]!=receipts[RUNTIMES[0]][key]:raise ValueError('Candidate source/module/input mismatch across runtimes')
    baseline_path=Path('/workspace/scratch/basalt-vio-wasm-external/execution-stage2.json')
    if sha(baseline_path)!='6420707de8a5a7bcf85ed9bc7f58d0acf3ef3bee9bcd10a7b87f0eb105883de8':raise ValueError('Original baseline receipt changed')
    parity=parity_helper()
    baseline=load(baseline_path);all_rows={};out={'passed':False,'scope':'same-source authored parity and diagnostic metadata, no physical qualification','cases':{},'prefixes':{},'native_qualified_positions':0}
    for runtime in RUNTIMES:
        all_rows[runtime]={};out['cases'][runtime]={}
        for name in NAMES:
            file=folders[runtime]/(name+'-output.jsonl')
            if sha(file)!=receipts[runtime]['cases'][name]['output_sha256']:raise ValueError('Actual output hash changed')
            value=rows(file);expected=61 if name=='stereo-prefix'else 121
            if len(value)!=expected or len({row['target_ns']for row in value})!=expected:raise ValueError('Fixed query denominator/order')
            if any(b['target_ns']<=a['target_ns']for a,b in zip(value,value[1:])):raise ValueError('Strict target order')
            source_path=folders[runtime]/(name+'-input-canonical.json')
            if sha(source_path)!=receipts[runtime]['exact_canonical_input_sha256'][name]:raise ValueError('Actual canonical input changed')
            entry={'metadata':metadata(value),'coverage':source_coverage(value,load(source_path),expected),'expected_queries':expected}
            if name in ORIGINAL:
                reference=baseline_path.parent/'cases-stage2'/name/'output.jsonl'
                if sha(reference)!=baseline['cases'][name]['output_sha256']:raise ValueError('Baseline pose bytes changed')
                entry['original_baseline_parity']=parity.compare(parity.rows(reference),value)
            if name in {'empty','mono-empty'}and any(row['synthetic_support_eligible']for row in value):raise ValueError('Empty input promoted by old diagnostic')
            out['cases'][runtime][name]=entry;all_rows[runtime][name]=value
    for runtime,values in all_rows.items():out['prefixes'][runtime]={name:parity.compare(values['stereo'][:61],values[name][:61],True)for name in ['stereo-prefix','stereo-future']}
    out['cross_runtime']={name:{'native_node':parity.compare(all_rows['native'][name],all_rows['node'][name]),'node_browser':parity.compare(all_rows['node'][name],all_rows['browser'][name])}for name in NAMES}
    out['passed']=all(v['original_baseline_parity']['passed']for cases in out['cases'].values()for v in cases.values()if'original_baseline_parity'in v)and all(v['passed']for cases in out['prefixes'].values()for v in cases.values())and all(v['passed']for cases in out['cross_runtime'].values()for v in cases.values())
    verify(HERE/'component-freeze.json');verify(HERE/'method-freeze.json');verify(HERE/'runtime-freeze.json')
    target=HERE/'results/comparison.json';target.write_text(json.dumps(out,indent=2)+'\n')
    print(json.dumps({'passed':out['passed'],'queries_per_runtime':787,'comparison_sha256':sha(target)}));return 0 if out['passed']else 2


if __name__=='__main__':
    result=HERE/'results/comparison.json';result.write_text(json.dumps({'status':'pending','passed':False,'expected_queries_per_runtime':787})+'\n')
    try:raise SystemExit(main())
    except Exception as error:
        result.write_text(json.dumps({'status':'failed','passed':False,'expected_queries_per_runtime':787,'failure':str(error)})+'\n');raise
