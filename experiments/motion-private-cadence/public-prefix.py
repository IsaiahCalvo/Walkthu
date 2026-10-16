"""Fixed first30s source-only prefixes; unchanged reference plus saved completed outputs."""
from collections import Counter
import hashlib
import importlib.util
import json
from pathlib import Path
import sys

HERE=Path(__file__).resolve().parent
REPO=HERE.parents[1]
REFERENCE=REPO/'experiments/motion-20hz-admission'
EXTERNAL=Path('/workspace/scratch/motion-private-cadence-external')
BASE=Path('/workspace/scratch/motion-20hz-admission/experiments/motion-20hz-admission/results/public-replay-completion.json')
BASE_SHA='0e318f27578c37031cb02e5926b58aceee3de1fa3e924f373816b7d24de06971'
CACHE=Path('/workspace/scratch/harth-activity-data')
OLD=Path('/workspace/scratch/motion-20hz-admission-external/run-1792149376710527354')
NEW=Path('/workspace/scratch/motion-20hz-admission-completion-external/run-1792150134453127450')
MAX_ROWS=20_000
FILE_CAP=32*1024*1024


def sha(path):
    value=hashlib.sha256()
    with Path(path).open('rb')as handle:
        while data:=handle.read(1024*1024):value.update(data)
    return value.hexdigest()


def projection(cue):
    if cue is None:return None
    names=['state','reason','deviation_g','periodicity','lag_bins','query_kind','query_bin_end_ns',
           'window_start_ns','window_end_ns','window_samples','source_segment']
    out={name:cue[name]for name in names}
    for name in ['query_source_provenance','first_used_source_provenance','last_used_source_provenance']:
        source=cue[name]
        out[name]=None if source is None else {key:source.get(key)for key in
            ['source_clock','frame_id','epoch','adapter_epoch','clock_kind','sample_index','timestamp_ns','source_domain_available_ns']}
    return out


def main():
    receipt=HERE/'results/public-prefix-preparation.json'
    if receipt.exists():raise ValueError('One-shot prefix preparation already exists')
    out={'status':'pending','passed':False,'prefix_source_seconds':30,'labels_accessed':False,
         'cases':{subject:{method:{'status':'not-executed'}for method in ['timebin50','retained20']}for subject in ['S024','S025','S026','S027']}}
    def save():receipt.write_text(json.dumps(out,indent=2,allow_nan=False)+'\n')
    save()
    try:
        frozen=json.loads((HERE/'method-freeze.json').read_text())
        # Guard each imported reference before import, including the nominal50 dependency.
        for name,digest in frozen['public_reference_sources_sha256'].items():
            path=REPO/name
            if path.is_symlink()or not path.resolve().is_relative_to(REPO)or sha(path)!=digest:raise ValueError('Reference source changed')
        if sha(BASE)!=BASE_SHA:raise ValueError('Final completed regression aggregate changed')
        baseline=json.loads(BASE.read_text())
        if baseline.get('passed')is not True or baseline.get('predictions_complete_before_label_access')is not True:
            raise ValueError('Prior complete regression required')
        sys.path.insert(0,str(REFERENCE))
        import public_replay as original
        from admission import TimeBinActivityAdmission
        from retention import PastOnly20HzRetention
        destination=EXTERNAL/'public-prefix-input.jsonl'
        descriptor=destination.open('x');bytes_written=0;rows_written=0
        saved_hashes={};input_hashes={}
        try:
            for subject,(length,digest)in original.FILES.items():
                path=CACHE/(subject+'.csv')
                if path.is_symlink()or path.stat().st_size!=length or sha(path)!=digest:raise ValueError('Fixed source changed')
                input_hashes[subject]=digest
                source_folder=(OLD if subject in ['S024','S025']else NEW)/subject
                handles={};expected={};count=Counter();last_index=-1
                candidates={50:TimeBinActivityAdmission(50),20:TimeBinActivityAdmission(20)}
                retained=PastOnly20HzRetention()
                try:
                    for method in ['timebin50','retained20']:
                        final=source_folder/(method+'.jsonl')
                        expected_digest=baseline['subjects'][subject]['methods'][method]['sha256']
                        if final.is_symlink()or sha(final)!=expected_digest:raise ValueError('Saved final prediction changed')
                        saved_hashes[str(final)]=expected_digest
                        handles[method]=final.open()
                    for event,current,_ in original.rows(path,labels=False):
                        if current['ns']is not None and current['ns']>30_000_000_000:break
                        last_index=current['index']
                        for method,rate in [('timebin50',50),('retained20',20)]:
                            actions=[];cue=None
                            if rate==50:
                                actions.append({'kind':'sample','event':event});cue=candidates[50].accept(event)
                            else:
                                retention=retained.accept(event)
                                if retention['reset_reason']:
                                    actions.append({'kind':'reset','reason':retention['reset_reason']})
                                    cue=candidates[20].reset_external(retention['reset_reason'])
                                if retention['selected']is not None:
                                    actions.append({'kind':'sample','event':retention['selected']})
                                    cue=candidates[20].accept(retention['selected'])
                            if cue is not None:
                                line=handles[method].readline()
                                if not line or json.loads(line)!=original.compact(cue,current):
                                    raise ValueError('Prefix reference differs from saved prior final decision')
                                count[method+'-saved-decisions']+=1
                            value={'subject':subject,'method':method,'raw_callback_index':current['index'],
                                   'actions':actions,'expected':projection(cue)}
                            text=json.dumps(value,separators=(',',':'),allow_nan=False)+'\n'
                            bytes_written+=len(text.encode());rows_written+=1
                            if bytes_written>FILE_CAP or rows_written>MAX_ROWS:raise ValueError('Fixed prefix output cap')
                            descriptor.write(text);count[method+'-callbacks']+=1
                    for method,handle in handles.items():
                        following=handle.readline()
                        if following and json.loads(following)['i']<=last_index:raise ValueError('Saved prefix contains omitted decision')
                        out['cases'][subject][method]={'status':'complete','raw_callbacks':count[method+'-callbacks'],
                            'saved_final_decisions_verified':count[method+'-saved-decisions']}
                    save()
                finally:
                    for handle in handles.values():handle.close()
        finally:descriptor.close()
        for subject,digest in input_hashes.items():
            if sha(CACHE/(subject+'.csv'))!=digest:raise ValueError('Public source changed during prefix')
        for name,digest in saved_hashes.items():
            if sha(Path(name))!=digest:raise ValueError('Prior final output changed during prefix')
        out.update(status='complete',passed=True,generated_rows=rows_written,generated_bytes=bytes_written,
                   generated_sha256=sha(destination),inputs_sha256=input_hashes,
                   final_saved_predictions_sha256=saved_hashes,baseline_aggregate_sha256=BASE_SHA,
                   qualification='known-regression-prefix-not-independent-validation',native_qualified_positions=0)
    except Exception as error:
        out.update(status='failed',passed=False,failure_type=type(error).__name__,failure=str(error))
    finally:save()
    print(json.dumps({key:out.get(key)for key in ['status','passed','generated_rows','labels_accessed']}))
    return 0 if out['passed']else 1


if __name__=='__main__':raise SystemExit(main())
