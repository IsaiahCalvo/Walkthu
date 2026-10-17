# SPDX-License-Identifier: MIT
"""Three author recordings: seal feature-blind windows, then inspect sparse labels."""
import dataclasses,hashlib,json,pathlib,sys
from source_format import parse_uci343,feature_blind_windows,segment_membership
from negative_universe import assess

def sha(p):return hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
def durable(p,value):
    import os
    with pathlib.Path(p).open('x')as f:json.dump(value,f,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())

def audit(receipt_path,out):
    receipt=json.loads(pathlib.Path(receipt_path).read_text());out=pathlib.Path(out);out.mkdir()
    if receipt['status']!='passed'or receipt['request_count']!=1 or not receipt['directory_and_selected_members_validated']or len(receipt['selected'])!=3:raise ValueError('exact successful bounded source acquisition required')
    episodes={};windows={};source_rows={}
    # No segment numeric values are parsed before ALL selected window inventories seal.
    for item in receipt['selected']:
        p=pathlib.Path(item['path'])
        if p.stat().st_size!=item['bytes']or sha(p)!=item['sha256']:raise ValueError('selected-source-byte-guard')
        e=parse_uci343(p.read_bytes(),item['name'],with_segments=False);episodes[e.identity]=e;windows[e.identity]=feature_blind_windows(e);source_rows[e.identity]=item
    inventory=[{'episode':name,'role':source_rows[name]['role'],'windows':[dataclasses.asdict(w)for w in rows]}for name,rows in windows.items()]
    durable(out/'private-feature-blind-window-inventory.json',inventory);sealed=sha(out/'private-feature-blind-window-inventory.json')
    count={};selected=[]
    for name,pre in episodes.items():
        p=pathlib.Path(source_rows[name]['path']);post=parse_uci343(p.read_bytes(),name)
        if post.sha256!=pre.sha256 or post.captures!=pre.captures:raise ValueError('source-or-sensor-prefix-changed-before-labels')
        for w in windows[name]:
            state=segment_membership(post,w)['status'];count[state]=count.get(state,0)+1
        selected.append({'role':source_rows[name]['role'],'sensor_rows':len(post.captures),'segments':len(post.segments),'window_count':len(windows[name]),'possible_index_bases':post.possible_index_bases,'boundary_complete_bases':post.boundary_complete_bases,'reference_kind':post.reference_kind,'clock':'author-Unix-ms-not-acquisition-attestation','independent_trial_group':None})
    training=tuple(w for name,rows in windows.items()if source_rows[name]['role']=='training'for w in rows)
    queries=tuple((w,None)for name,rows in windows.items()if source_rows[name]['role']=='test'for w in rows)
    # Neither selected pilot files nor their endpoint labels define all270 old episodes.
    result=assess(training,queries,lambda w:None,official_training_complete=False,source_evidence_sealed=True)
    result.update({'schema':'walkthu-UCI343-independent-negative-readiness/v1','selected':selected,'membership_statuses':count,'feature_blind_window_inventory_sha256':sealed,'window_inventory_durable_before_segment_label_values':True,'all_official_training_recordings':270,'all_official_testing_recordings':11,'selected_training_recordings':2,'selected_testing_recordings':1,'official_universe_complete':False,'continuous_pose_reference_available':False,'interpolated_or_fabricated_pose_rows':0,'matcher_or_DTW_executed':False,'predictions_executed':False,'reference_or_magnetic_threshold_tuning':False,'source_acquisition_receipt_sha256':sha(receipt_path),'dataset':'UJIIndoorLoc-Mag DOI10.24432/C5D311, Torres-Sospedra/Rambla/Montoliu/Belmonte/Huerta, CC-BY-4.0','evidence_limits':['Three lexicographic author recordings, not all281 or a population sample.','Corridor sample memberships are not continuous pose labels or bounded physical paths.','Independent participant/trial group, physical reference uncertainty and acquisition clock mapping unknown.','No learned matcher/prediction evaluation or false-positive rate was performed.']})
    for item in receipt['selected']:
        if sha(item['path'])!=item['sha256']:raise ValueError('final-source-guard')
    durable(out/'summary.json',result);return result

if __name__=='__main__':
    r=audit(*sys.argv[1:]);print(json.dumps({'status':'audit-complete-reference-insufficient','queries':r['counts']['all_queries'],'negative_denominator':r['counts']['fully_labeled_negative_queries'],'population_FPR':None}))
