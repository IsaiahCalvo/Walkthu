"""MIT. Seal authored Python-reference sequences before the typed port reads them."""
import copy
import hashlib
import json
from pathlib import Path
import sys
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent));sys.path.insert(1,str(HERE.parent.parent))
from test_qualifier import example,phase
from qualifier import Qualifier,SupportedQualifier

def main(output):
    sequences=[]
    def sequence(name,options=None,mutate=None,count=4):
        options=options or {};steps=[];_,context,_,_=example(**options)
        for n in range(count):
            p,_,current,emission=example(target=100+n*100,sequence=n,**options)
            if mutate:p,current,emission=mutate(n,p,current,emission)
            steps.append({'packet':p,'currentInput':current,'diagnosticOutput':emission})
        results={}
        for name_policy,kind in [('older-host-full-huber-pre-post-v1',Qualifier),('post-full-huber-8-host-3-transitions-v1',SupportedQualifier)]:
            q=kind(context,opt_in=True);expected=[]
            for step in steps:
                p=step['packet'];value=q.evaluate(None if p is None else json.dumps(p,separators=(',',':')),step['diagnosticOutput'],step['currentInput'])
                expected.append({k:value[k] for k in ('status','reason','coverage','model_compatibility_eligible','model_lost_for_owner')})
            results[name_policy]=expected
        sequences.append({'name':name,'context':context,'steps':steps,'expected':results})
    sequence('inclusive-boundary-id0',{'pre':1,'post':1})
    sequence('correctable-PRE',{'pre':5,'post':.5})
    sequence('stereo-four-not-eight',{'ids':range(4),'stereo':True})
    sequence('stereo-eight',{'stereo':True})
    sequence('empty',{'ids':[]})
    def missing(n,p,i,e):return (None if n==2 else p),i,e
    sequence('missing-clears-window',mutate=missing,count=7)
    def bad(n,p,i,e):
        if n==4:
            keys=p['post']['keys'];keys[0].update(norm_px=5,squared_error_px2=25);p['post']=phase(keys)
        return p,i,e
    sequence('loss-not-revival',mutate=bad,count=6)
    def outlier(n,p,i,e):
        keys=p['post']['keys'];keys[-1].update(norm_px=5,squared_error_px2=25);p['post']=phase(keys);return p,i,e
    sequence('eight-good-plus-downweighted',{'ids':range(9)},outlier)
    def clock(n,p,i,e):
        p['binding']['clock_epoch']='wrong';return p,i,e
    sequence('wrong-clock-failed',mutate=clock,count=1)
    def model(n,p,i,e):
        p['config_sha256']='d'*64;return p,i,e
    sequence('wrong-model-failed',mutate=model,count=1)
    def count_bad(n,p,i,e):
        p['post']['stored_current_among_retained']+=1;return p,i,e
    sequence('corrupt-count-failed',mutate=count_bad,count=1)
    def recycle(n,p,i,e):
        for name in ['pre','post']:
            keys=p[name]['keys']
            for k in keys:k['host_source_ns']=str(n)
            p[name]=phase(keys)
        return p,i,e
    sequence('recycled-hosts',mutate=recycle)
    out=Path(output);out.parent.mkdir(parents=True,exist_ok=True)
    raw=json.dumps({'sequences':sequences,'authored_only':True},separators=(',',':')).encode();out.write_bytes(raw)
    print(json.dumps({'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'sequences':len(sequences),'policy_steps':sum(len(s['steps']) for s in sequences)*2,'sensor_or_backend_execution':False}))

if __name__=='__main__':main(sys.argv[1])
