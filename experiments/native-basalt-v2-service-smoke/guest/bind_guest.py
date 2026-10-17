"""MIT. Bind only an actual built Level2 APK; no SDK/guest or proof fabrication."""
import argparse,contextlib,hashlib,io,json,sys,uuid
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from level1 import admit,read,need
from prepare import pin
from prepare_guest import main as overlay


def main():
    q=argparse.ArgumentParser(description=__doc__)
    for n in ('build-plan','build-plan-sha256','build-receipt','build-receipt-sha256','inspection','inspection-sha256',
              'build-tool','build-tool-sha256','historical-draft','historical-draft-sha256','output'):q.add_argument('--'+n,required=True)
    a=q.parse_args();refs={}
    for key in ('build_plan','build_receipt','inspection','build_tool','historical_draft'):
        refs[key]={**pin(getattr(a,key)),'sha256':getattr(a,key+'_sha256')}
    b,r,i,t,old=(read(refs[k],4*1024**2)for k in ('build_plan','build_receipt','inspection','build_tool','historical_draft'))
    need(b['schema']=='walkthu-production-V2-Service-smoke-build/v1','actual-Level2-build-plan')
    need(admit(b['level1_binding'],b['level1_expected'])==b['level1_proof_sha256'],'genuine-Level1-still-bound')
    need(r['status']=='passed-build-only'and r['remaining_owned']==[]and all(r['group_absence'].values())and r['source_pre_post_held']is True,'actual-built-clean-source-held')
    need(all(x['exit_code']==0 and x['status']=='passed'for x in r['phases']),'actual-all-build-tools-passed')
    need(t['schema']=='walkthu-V2-Service-build-tool/v1'and type(t['actual_tool_exit'])is int and t['actual_tool_exit']==0 and
         0<t['actual_whole_s']<=480 and t['receipt_sha256']==refs['build_receipt']['sha256']and t['inspection_sha256']==refs['inspection']['sha256'],'actual-build-tool-observation')
    need(i['package']=='org.walkthu.basalt.v2servicesmoke'and i['separate_instrumentations']==['ServiceV2Smoke']and i['all_notice_bytes_match']is True,'actual-Level2-package-notices-components')
    need(i['Level1_proof_sha256']==b['level1_proof_sha256']and i['v2_library_sha256']==b['v2_library']['sha256']and i['v2_facade_sha256']==b['v2_facade']['sha256'],'same-Level1-ELF-facade')
    apk=pin(Path(b['output_root'])/'smoke.apk');need(apk['sha256']==r['apk_sha256']==i['apk_sha256'],'actual-signed-Level2-APK')
    need(not Path(apk['path']).stat().st_mode&0o222,'immutable-APK-required-before-guest-binding')
    historical=old['admission_plan'];original=Path(historical['source_directory'])
    for name,sha in historical['source_files_sha256'].items():need(pin(original/name)['sha256']==sha,'historical-runtime-source-held')
    out=Path(a.output).absolute();need(out==out.resolve()and not out.exists(),'fresh-source-binding-output');out.mkdir(parents=True,mode=0o700)
    binding={k:b['level1_expected'][k]for k in ('artifact_sha256','case_sha256')};binding['level1_proof_sha256']=b['level1_proof_sha256']
    bp=out/'service-binding.json';bp.write_text(json.dumps(binding,sort_keys=True)+'\n')
    runs=Path('/workspace/scratch/native-basalt-android-smoke-guest-v2-service-'+uuid.uuid4().hex);runid='v2-service-'+uuid.uuid4().hex
    argv=sys.argv;sys.argv=['prepare','--runtime-source',str(original),'--expected-run-sha256',historical['source_files_sha256']['run.py'],
        '--binding',str(bp),'--binding-sha256',pin(bp)['sha256'],'--output',str(out/'runtime-source'),'--run-output-root',str(runs)]
    try:
        with contextlib.redirect_stdout(io.StringIO()):overlay()
    finally:sys.argv=argv
    source=out/'runtime-source';meta=json.loads((source/'service-overlay.json').read_bytes())
    forecast={**historical['resource_forecast'],'private_copy_bytes':0,'workspace_sparse_copy_bytes':660180992}
    plan={'source_directory':str(source),'interpreter':historical['interpreter'],'run_id':runid,'source_files_sha256':meta['source_files_sha256'],
        'tools_sha256':historical['tools_sha256'],'sdk_files':historical['sdk_files'],'apk':{k:apk[k]for k in ('path','sha256','bytes')},'reuse_checkpoint':historical['reuse_checkpoint'],
        'parent_free_minimum_bytes':1067028480,'resource_forecast':forecast,
        'run_arguments':['--run-id',runid,'--boot-seconds','1800','--smoke-seconds','900','--package-install-seconds','900',
        '--slow-guest-timeout-multiplier','20','--reuse-quarantine',str(Path(historical['reuse_checkpoint']['manifest_path']).parent),
        '--reuse-manifest-sha256',historical['reuse_checkpoint']['manifest_sha256'],'--apk',apk['path'],'--apk-sha256',apk['sha256'],
        '--activity','org.walkthu.basalt.v2servicesmoke/expo.modules.walkthunativebasalt.ServiceV2Smoke']}
    draft={'schema':'walkthu-V2-Service-guest-draft/v1','release':False,'execution_ready':False,'admission_plan':plan,'admission_plan_sha256':hashlib.sha256((json.dumps(plan,indent=2)+'\n').encode()).hexdigest(),'build_refs':refs,
        'level1_proof_sha256':b['level1_proof_sha256'],'new_run_output_root':str(runs),'source_overlay_sha256':pin(source/'service-overlay.json')['sha256'],
        'cleanup_source_sha256':meta['cleanup_sha256'],'source_quarantine_SDK_unchanged':True,'outer_TERM_s':3990,'outer_KILL_grace_s':20,
        'automatic_cleanup':False,'runtime_proof_produced':False}
    (out/'plan.json').write_text(json.dumps(plan,indent=2)+'\n')
    (out/'draft.json').write_text(json.dumps(draft,indent=2)+'\n');print(json.dumps({'status':'bound-source-only-unreleased','draft':pin(out/'draft.json')}))


if __name__=='__main__':main()
