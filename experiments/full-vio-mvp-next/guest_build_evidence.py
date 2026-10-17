"""MIT. Versioned current ten-phase build evidence; no Android admission by itself."""
import hashlib,json,math
from pathlib import Path

SCHEMA='walkthu-current-dual-build-guest-admission-evidence/v2'
APK='b2d833c62c28f407e583120ddc7872542dd59e5926b21ccac227561157c390e9'
RECEIPT='6bb67ba9f3badccbf9f0c775b4a45f71fecd9f22c2d5c8d865117770f9a3b9f7'
INSPECTION='6642b99f7f002d71226a1768c64fa486fac85b5c7f1541ed0dac7435a26d328a'
PUBLICATION='ee030548b2a73a800441e41dddac41c13140b5fe4f9e13e84c8ddf402bd267a9'
CANDIDATE='19cdc1a65e89666d9b0313d4285d3d7c325834830d82e1fb46fb6dfdead9406c'
BUILDER='8dcd31f1973257a809832f40b7e6b748cb47e7cfea65e029879f641ece8b9793'
CAPS={'javac':25,'kotlin':90,'d8':150,'aapt':15,'align':10,'debug-key':20,'sign':20,'signature':10,'badging':10,'manifest':10}

def need(value,label):
    if not value:raise ValueError('UNKNOWN-or-refused:'+label)

def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def validate(receipt,inspection,tool,inventory):
    """Pure predicate, deliberately different from the historical eight-phase schema.

    The builder does not serialize post_source_guard_returned. Complete external
    Bash/tool exit plus the independently recorded final 160-pin observation is
    required instead; absence of either is UNKNOWN, never invented success.
    """
    need(receipt.get('status')=='passed-build-only' and receipt.get('remaining_owned')==[] and receipt.get('source_pre_post_held')is True,'terminal-source-cleanup')
    need(receipt.get('apk_sha256')==APK and receipt.get('plan_sha256')==CANDIDATE,'exact-APK-candidate')
    phases=receipt.get('phases',[])
    need(len(phases)==len(CAPS) and [p.get('label')for p in phases]==list(CAPS),'ten-ordered-phases')
    groups=receipt.get('group_absence',{})
    for p in phases:
        wall=p.get('wall_s');cap=CAPS[p['label']]
        need(p.get('cap_s')==cap and type(wall)in(int,float) and math.isfinite(wall) and 0<wall<=cap and p.get('exit_code')==0 and p.get('status')=='passed','phase-cap-exit')
        need(type(p.get('pid'))is int and str(p.get('start_ticks','')).isdecimal() and groups.get(str(p.get('group')))is True,'phase-epoch-absence')
    wall=tool.get('full_Bash_observed_seconds')
    need(type(wall)in(int,float) and math.isfinite(wall) and 0<wall<=400 and tool.get('actual_tool_exit_code')==0,'complete-Bash-and-tool')
    need(tool.get('receipt_sha256')==RECEIPT and tool.get('inspection_sha256')==INSPECTION,'independent-exact-artifacts')
    need(tool.get('all_phase_PID_epochs_and_outer_Bash_absent')is True and tool.get('all_phase_status_exit0')is True and tool.get('actual_phase_count')==10,'independent-cleanup')
    observations=tool.get('phase_and_outer_identities',[])
    need(len(observations)==11 and all(x.get('exact_epoch_absent')is True for x in observations),'eleven-independent-epoch-observations')
    need(tool.get('independent_final_unique_pin_count')==160 and tool.get('independent_final_all_pins_held')is True,'independent-post-source-observation')
    need(tool.get('memory_events_post_external')=={'oom':0,'oom_kill':0,'oom_group_kill':0},'independent-post-OOM')
    files=inventory.get('files',[])
    need(len(files)==160 and len({x.get('path')for x in files})==160,'exact-independent-input-inventory')
    need(any(x.get('path','').endswith('/v2-direct/model-directory-rebuild/build.py')and x.get('sha256')==BUILDER for x in files),'exact-original-builder')
    need(inspection.get('all_notice_bytes_match')is True and inspection.get('apk_sha256')==APK and inspection.get('package')=='org.walkthu.basalt.dualsmoke','exact-notices-manifest')
    return {'schema':SCHEMA,'complete_Bash_seconds':wall,'phase_caps':CAPS,'independent_final_pin_count':160,'historical_post_source_guard_returned':'not serialized; not inferred','Level1_or_Level2_produced':False}

def checked_publication(directory,receipt,inspection,tool):
    directory=Path(directory);publication=json.loads((directory/'publication.json').read_bytes())
    need(sha(directory/'publication.json')==PUBLICATION,'exact-publication')
    for name,item in publication['files'].items():
        path=directory/name
        need(path.stat().st_size==item['bytes']and sha(path)==item['sha256'],'publication-file:'+name)
    inventory=json.loads((directory/'final-input-inventory.json').read_bytes())
    return validate(receipt,inspection,tool,inventory)
