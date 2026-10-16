"""Fixed authored negative matrix. Candidate counts retained even when undesirable."""
import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path
from pipeline import MotionActivityAdmissionPipeline


def fixtures(rate, kind):
    for index in range(12*rate+1):
        t=index/rate
        value=1.0
        if kind in {'periodic-walk-like','identical-periodic-hand','authored-turn-same-magnitude'}:
            value+=.1*math.sin(2*math.pi*2*t)
        elif kind=='dc-step'and t>=6:
            value+=.2
        elif kind=='handling-pulse'and 6<=t<6.2:
            value+=.5
        elif kind=='18hz-point-sampling':
            value+=.1*math.sin(2*math.pi*18*t)
        xyz=[0.,0.,value]
        if kind in {'periodic-walk-like','identical-periodic-hand','authored-turn-same-magnitude'}:
            xyz=[.3,.4,value]
            if kind=='authored-turn-same-magnitude'and t>=6:
                xyz=[-.4,.3,value]
        yield {'source_clock':'authored-source-clock','frame_id':'authored-device','epoch':'one',
               'adapter_epoch':'identity','clock_kind':'native-source','sample_index':index,
               'timestamp_ns':str(index*(1_000_000_000//rate)),'raw_timestamp':None,
               'source_domain_available_ns':None,'derived_schedule_target_ns':None,
               'source_to_session_mapping':None,'acceleration_unit':'g','gravity_included':True,
               'acceleration_g':xyz}


def run():
    result={'scope':'authored controls, not physical or held-phone performance','cases':{},
            'native_qualified_positions':0,'all_position_and_heading_unknown':True}
    for name,rate,target,derived in [('native20-authored',20,20,False),('native50-authored',50,50,False),
                                     ('derived20-from50-authored',50,20,True)]:
        result['cases'][name]={}
        for kind in ['stationary','periodic-walk-like','identical-periodic-hand','authored-turn-same-magnitude',
                     'dc-step','handling-pulse','18hz-point-sampling']:
            candidate=MotionActivityAdmissionPipeline(target,derived_from_50hz=derived)
            counts=Counter();full=Counter();reasons=Counter();digest=hashlib.sha256();cue_digest=hashlib.sha256()
            for event in fixtures(rate,kind):
                digest.update((json.dumps(event,sort_keys=True,separators=(',',':'))+'\n').encode())
                cue=candidate.accept(event)['cue']
                if cue is None:
                    continue
                counts[cue['state']]+=1;reasons[cue['reason']]+=1
                if cue['window_start_ns']is not None:
                    full[cue['state']]+=1
                cue_digest.update((json.dumps(cue,sort_keys=True,separators=(',',':'),allow_nan=False)+'\n').encode())
                for field in ['walking_heading_rad','position_m','floor','native_hardware_qualification','physical_stationary_proof']:
                    if cue[field]is not None:
                        raise ValueError('Activity cannot qualify movement/heading')
            result['cases'][name][kind]={'all_query_states':dict(counts),'full_window_states':dict(full),
                                        'reasons':dict(reasons),'source_packet_sha256':digest.hexdigest(),
                                        'candidate_output_sha256':cue_digest.hexdigest()}
        first=result['cases'][name]['periodic-walk-like']
        if first!=result['cases'][name]['identical-periodic-hand']:
            raise ValueError('Same sensor packets must not invent walking truth')
        turn=result['cases'][name]['authored-turn-same-magnitude']
        if turn['source_packet_sha256']==first['source_packet_sha256']:
            raise ValueError('Turn control must actually alter nonzero lateral vectors')
        if any(turn[key]!=first[key]for key in ['all_query_states','full_window_states']):
            raise ValueError('Unchanged magnitude cannot invent heading from a turn')
    result['passed']=True
    return result


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--output',required=True,type=Path);args=parser.parse_args()
    value=run();args.output.write_text(json.dumps(value,indent=2,allow_nan=False)+'\n')
    print(json.dumps({'passed':value['passed'],'cases':21,'native_qualified_positions':0}))
