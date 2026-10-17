"""MIT. Freeze a separately selected actual case; never execute an estimator."""
from pathlib import Path
import argparse,hashlib,json,math,os,stat

MAX_CASE=16*1024*1024

def need(condition,reason):
    if not condition:raise ValueError(reason)
def digest(value):return type(value)is str and len(value)==64 and all(c in '0123456789abcdef'for c in value)
def label(value):return type(value)is str and 0<len(value)<=256 and all(32<=ord(c)<=126 for c in value)
def integer(value,cap):return type(value)is int and 0<=value<=cap
def ns(value):return type(value)is str and 0<len(value)<=19 and (len(value)==1 or value[0]!='0')and value.isascii()and value.isdecimal()and int(value)<2**63

def raw_file(path,cap):
    need(type(path)is str and path.startswith('/'),'absolute-input-path')
    fd=os.open(path,os.O_RDONLY|os.O_CLOEXEC|os.O_NOFOLLOW)
    try:
        before=os.fstat(fd);need(stat.S_ISREG(before.st_mode)and 0<before.st_size<=cap,'bounded-regular-input')
        data=bytearray()
        while len(data)<before.st_size:
            block=os.read(fd,min(65536,before.st_size-len(data)));need(bool(block),'input-complete-read');data.extend(block)
        after=os.fstat(fd);need((before.st_dev,before.st_ino,before.st_size,before.st_mtime_ns)==(after.st_dev,after.st_ino,after.st_size,after.st_mtime_ns),'input-changed-during-hash')
        return bytes(data)
    finally:os.close(fd)
def strict_json(data):
    def pairs(items):
        result={}
        for k,v in items:need(k not in result,'duplicate-json-key');result[k]=v
        return result
    def bad(_):raise ValueError('nonfinite-json-value')
    return json.loads(data,object_pairs_hook=pairs,parse_constant=bad)
def file_pin(pin,cap):
    need(type(pin)is dict and set(pin)=={'path','bytes','sha256'}and integer(pin['bytes'],cap)and digest(pin['sha256']),'exact-file-pin')
    data=raw_file(pin['path'],cap);need(len(data)==pin['bytes']and hashlib.sha256(data).hexdigest()==pin['sha256'],'input-byte-digest-match');return data

def freeze(case_path,expected):
    need(digest(expected),'expected-case-sha256');data=raw_file(case_path,MAX_CASE);need(hashlib.sha256(data).hexdigest()==expected,'prospectively-selected-case-byte-hash');case=strict_json(data)
    need(type(case)is dict and set(case)=={'schema','derivation','model','frames'}and case['schema']=='walkthu-native-core-case/v1','exact-case-schema')
    deriv=case['derivation'];need(type(deriv)is dict and set(deriv)=={'source_kind','clock_basis','raw_to_grid_identity','evidence'},'explicit-derivation-keys')
    need(all(label(deriv[k])for k in ['source_kind','clock_basis','raw_to_grid_identity']),'explicit-source-clock-and-pairing-derivation')
    model=case['model'];need(type(model)is dict and set(model)=={'calibration','config','declaration'},'model-file-triplet')
    pins=[{'path':case_path,'bytes':len(data),'sha256':expected},deriv['evidence'],*model.values()]
    file_pin(deriv['evidence'],65536);cal=file_pin(model['calibration'],65536);cfg=file_pin(model['config'],65536);declaration=strict_json(file_pin(model['declaration'],8192))
    need(declaration.get('schema')=='walkthu-native-jni-model-declaration/v1'and declaration.get('calibration_sha256')==hashlib.sha256(cal).hexdigest()and declaration.get('config_sha256')==hashlib.sha256(cfg).hexdigest(),'declaration-matches-frozen-model-bodies')
    maximum=strict_json(cfg)['value0']['config.vio_max_iterations'];need(type(maximum)is int and maximum in [7,15],'independent-loaded-config-7-or15')
    frames=case['frames'];need(type(frames)is list and 1<=len(frames)<=601,'all-causal-frames-1-to601')
    previous=-1;grid_total=0
    def grid(rows):
        nonlocal grid_total
        need(type(rows)is list and len(rows)<=128,'declared-paired-grid-bound')
        for r in rows:
            need(type(r)is list and len(r)==7 and ns(r[0])and all(type(v)in [int,float]and math.isfinite(v)for v in r[1:]),'exact-paired-grid-row');grid_total+=1
    for ordinal,frame in enumerate(frames):
        need(type(frame)is dict and set(frame)=={'ordinal','source_ns','capture_id','source_valid','width','height','row_stride','gray','paired_grid','pump_batches'},'exact-frame-schema')
        need(integer(frame['ordinal'],600)and frame['ordinal']==ordinal and ns(frame['source_ns'])and int(frame['source_ns'])>previous,'complete-chronological-source-frames');previous=int(frame['source_ns'])
        need(type(frame['source_valid'])is bool and label(frame['capture_id']),'explicit-source-valid-and-capture')
        need(integer(frame['width'],320)and integer(frame['height'],240)and frame['width']>=64 and frame['height']>=64 and integer(frame['row_stride'],16384)and frame['row_stride']>=frame['width'],'native-declared-geometry')
        gray=file_pin(frame['gray'],4*76800);need((frame['height']-1)*frame['row_stride']+frame['width']<=len(gray),'actual-gray-capacity')
        pins.append(frame['gray']);grid(frame['paired_grid']);need(type(frame['pump_batches'])is list and len(frame['pump_batches'])<=4,'bounded-declared-pumps')
        for batch in frame['pump_batches']:grid(batch)
    bypath={}
    for pin in pins:
        if pin['path']in bypath:need(pin==bypath[pin['path']],'same-path-pin-must-match')
        bypath[pin['path']]=pin
    return {'protocol':'walkthu-retirement-native-input-freeze/v1','status':'input-bytes-frozen-no-kernel-execution','case':pins[0],'files':[bypath[p]for p in sorted(bypath)],'frames':len(frames),'paired_grid_records':grid_total,'configured_maximum_index':maximum,'selection':'caller-supplied exact case SHA fixed before any new kernel outputs; no favorable row selection','GT_used':False,'physical_accuracy':None,'source_kind':deriv['source_kind'],'clock_basis':deriv['clock_basis'],'raw_to_grid_identity':deriv['raw_to_grid_identity'],'kernel_executed':False}

def main():
    p=argparse.ArgumentParser();p.add_argument('--case',required=True);p.add_argument('--case-sha256',required=True);p.add_argument('--output',type=Path,required=True);args=p.parse_args()
    result=freeze(args.case,args.case_sha256);args.output.mkdir(mode=0o700,parents=False,exist_ok=False)
    data=(json.dumps(result,indent=2)+'\n').encode();path=args.output/'input-freeze.json'
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
    try:
        with os.fdopen(fd,'wb')as f:f.write(data);f.flush();os.fsync(f.fileno())
    except BaseException:raise
    path.chmod(0o444);print(json.dumps({'freeze':str(path),'sha256':hashlib.sha256(data).hexdigest(),'frames':result['frames'],'kernel_executed':False}))
if __name__=='__main__':main()
