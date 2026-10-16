"""MIT. Fixed feature/IMU interventions; no truth or output dependent selection."""
import copy
import json
import math

CASES=('baseline','wrong-current-ID-coordinate-association','pixel-shift','gyro-bias')


def bounded_source(data):
    if len(data)>16*1024*1024:raise ValueError('Selected source byte cap')
    rows=[json.loads(line) for line in data.splitlines() if line.strip()]
    if not rows or rows[0].get('type')!='metadata':raise ValueError('Metadata required')
    metadata=rows[0]
    if metadata.get('qualification')!='authored-simulation-only' or metadata.get('mode')!='stereo':raise ValueError('Fixed authored stereo required')
    for field in ('source_clock','clock_epoch','frame_epoch'):
        if type(metadata.get(field)) is not str or not 1<=len(metadata[field])<=256:raise ValueError('Exact source scope')
    selected=[];cameras=[];last=None;stop=False
    for row in rows[1:]:
        timestamp=row.get('t_ns')
        if type(timestamp) is not int or not 0<=timestamp<=2**63-1 or (last is not None and timestamp<last):raise ValueError('Exact ordered source ns')
        last=timestamp
        if row.get('type')=='camera':
            if len(cameras)==80:raise ValueError('Camera80 before required lookahead')
            cameras.append(row)
            observations=row.get('observations')
            if type(observations) is not list or len(observations)!=2:raise ValueError('Two actual camera arrays')
            for camera in observations:
                if type(camera) is not list or len(camera)>512:raise ValueError('Observation cap')
                ids=set()
                for observation in camera:
                    if type(observation) is not list or len(observation)!=3:raise ValueError('Observation tuple')
                    ident,x,y=observation
                    if type(ident) is not int or not 0<=ident<=2**31-1 or ident in ids:raise ValueError('Exact unique internal ID including0')
                    ids.add(ident)
                    if any(type(v) not in (int,float) or not math.isfinite(v) for v in (x,y)):raise ValueError('Finite feature coordinates')
        elif row.get('type')=='imu':
            for field in ('accel','gyro'):
                if type(row.get(field)) is not list or len(row[field])!=3 or any(type(v) not in (int,float) or not math.isfinite(v) for v in row[field]):raise ValueError('Finite raw vector')
        else:raise ValueError('Only actual IMU/camera rows')
        selected.append(row)
        if len(cameras)==80 and row['type']=='imu' and timestamp>cameras[-1]['t_ns']:
            stop=True;break
    if not stop:raise ValueError('Missing final strict raw lookahead')
    return metadata,selected,[row['t_ns'] for row in cameras]


def intervene(metadata,source,targets,case):
    if case not in CASES or len(targets)!=80:raise ValueError('Fixed intervention/denominator')
    rows=copy.deepcopy(source);ordinal=-1;changed=0
    for row in rows:
        if row['type']=='camera':
            ordinal+=1
            if ordinal<60:continue
            for camera in row['observations']:
                if case==CASES[1] and len(camera)>1:
                    ordered=sorted(camera,key=lambda item:item[0]);coords=[item[1:] for item in ordered]
                    replacement={item[0]:coords[(i+1)%len(coords)] for i,item in enumerate(ordered)}
                    for item in camera:item[1:]=replacement[item[0]];changed+=1
                elif case=='pixel-shift':
                    for item in camera:item[1]+=8;changed+=1
        elif case=='gyro-bias' and targets[60]<=row['t_ns']<=rows[-1]['t_ns']:
            row['gyro'][0]+=1;changed+=1
    # Every earlier source row, including all IMU preceding camera60, is exact.
    if any(a!=b for a,b in zip(source,rows) if a['t_ns']<targets[60]):raise ValueError('Causal prefix changed')
    return [metadata,*rows],{'case':case,'camera_queries':80,'intervention_camera_queries':20,'changed_scalar_or_assignment_count':changed,
        'source_timestamps_and_order_unchanged':all(a['t_ns']==b['t_ns'] for a,b in zip(source,rows)),
        'authored_intervention':case!='baseline','canonical_frontend_evidence':False}
