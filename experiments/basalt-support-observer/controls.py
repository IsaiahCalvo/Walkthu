"""Fixed authored event transforms. No reference/pose input or later result use."""
import copy

CASES=('nominal-stereo','nominal-mono','mono-empty','mono-drop','mono-disjoint','mono-recycled')


def transform(metadata,events,case,session):
    if case not in CASES or not session or len(session)>128:raise ValueError('Unknown fixed control/session')
    if metadata.get('mode')!=('stereo'if case=='nominal-stereo'else'mono'):raise ValueError('Wrong base source mode')
    result=copy.deepcopy(events);header=copy.deepcopy(metadata)
    header['observer_session_id']=session;header['observer_control']=case
    index=0
    for event in result:
        if event['type']!='camera':continue
        if case=='mono-empty'or case in {'mono-drop','mono-disjoint','mono-recycled'}and 40<=index<=49:
            event['observations']=[[]for _ in event['observations']]
        elif index>=50 and case in {'mono-disjoint','mono-recycled'}:
            for camera in event['observations']:
                for point in camera:
                    if not isinstance(point[0],int)or isinstance(point[0],bool)or not 0<=point[0]<189:raise ValueError('Frozen source identity range changed')
                    point[0]=point[0]+1_000_000 if case=='mono-disjoint'else(point[0]+97)%189
        index+=1
    return header,result
