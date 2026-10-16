"""MIT. Postsealed solver metadata projection; never pose/GT scoring or eligibility rewrite."""
import argparse,hashlib,json,math,signal,time
from pathlib import Path
MAX_REASON='Solver did not converge and reached maximum damping lambda'
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def ranges(values):
 result=[]
 for value in values:
  if result and result[-1][1]+1==value:result[-1][1]=value
  else:result.append([value,value])
 return result

def category(observer):
 b=observer.get('optimizer_begin');f=observer.get('optimizer_finish');l=observer.get('linearizations')
 if observer.get('metadata_complete')is not True or not isinstance(b,dict)or type(b.get('attempted'))is not bool or not isinstance(l,list):return'unknown-or-malformed'
 if b['attempted']is False:return'warmup'if f is None and l==[]else'unknown-or-malformed'
 if not isinstance(f,dict)or any(type(f.get(k))is not bool for k in ['converged','terminated'])or not l:return'unknown-or-malformed'
 it=f.get('iterations');r=f.get('rejected_iterations')
 if type(it)is not int or type(r)is not int or not 0<=r<=it or it<1:return'unknown-or-malformed'
 if any(type(x.get('iteration'))is not int or x.get('numerically_valid')is not True or type(x.get('linearization_error'))not in[int,float]or not math.isfinite(x['linearization_error'])for x in l):return'unknown-or-malformed'
 if l[0]['iteration']!=0 or any(b['iteration']<=a['iteration']for a,b in zip(l,l[1:]))or l[-1]['iteration']>=it:return'unknown-or-malformed'
 if f['converged']:return'converged'if f['terminated']and it>r else'unknown-or-malformed'
 if not f['terminated']:return'iteration-budget-exhausted'if it==16 else'nonconverged-without-termination-other-budget'
 return'maximum-damping'if f.get('source_reason')==MAX_REASON else'other-nonconverged-termination'

def ns(value):
 if not isinstance(value,str)or not value.isascii()or not value.isdecimal()or str(int(value))!=value or not 0<=int(value)<=2**63-1:raise ValueError('exact-int64-ns')
 return int(value)

def summarize(pin):
 p=Path(pin['path'])
 if p.is_symlink()or p.stat().st_size!=pin['bytes']or p.stat().st_size>67108864 or sha(p)!=pin['sha256']:raise ValueError('sealed-raw-pin')
 buckets={};partition={'before_first_loss':{},'first_loss':{},'after_first_loss':{}};first_loss=None;clock=[];source_contract=[];numerics=[];all_rejected=[];has_accepted=[];graph_increases=[];graph_decreases=[];provider={};increased_linearization=[];post_loss_converged=[];active_counts={};iteration_pairs={};previous=-1;count=0
 with p.open()as stream:
  for line in stream:
   if len(line.encode())>1048576 or count>=601:raise ValueError('bounded-denominator')
   row=json.loads(line,parse_constant=lambda _:(_ for _ in()).throw(ValueError('nonfinite-json')));i=row['input']['source_camera_index'];target=ns(row['input']['source_ns']);available=ns(row['input']['available_source_ns']);d=row.get('output');o=(d or{}).get('source_support_observer')or{};state=(row.get('provider')or{}).get('state','unknown')
   if type(i)is not int or i!=count or target<=previous:raise ValueError('exact601-source-order')
   previous=target;count+=1
   if not isinstance(d,dict):raise ValueError('nominal-emission-required')
   consumed=ns(d['consumed_imu_ns'])
   if ns(d['target_ns'])!=target or not target<=consumed<=min(target+10000000,available)or type(d.get('revision'))is not int or d['revision']!=0 or d.get('finite')is not True:clock.append(i)
   if d.get('source_valid')is not True or d.get('source_clock')!='TUMVI-author-common-nanoseconds'or d.get('clock_epoch')!='room1-author-export-1':source_contract.append(i)
   c=category(o);buckets.setdefault(c,[]).append(i);provider[state]=provider.get(state,0)+1
   if state=='lost'and first_loss is None:first_loss=i
   section='before_first_loss'if first_loss is None else'first_loss'if i==first_loss else'after_first_loss'
   partition[section].setdefault(c,[]).append(i)
   if c=='converged'and first_loss is not None and i>first_loss:post_loss_converged.append(i)
   finish=o.get('optimizer_finish')or{};it=finish.get('iterations');rejected=finish.get('rejected_iterations')
   if type(it)is int and type(rejected)is int:
    key=f'{it}/{rejected}';iteration_pairs[key]=iteration_pairs.get(key,0)+1
    if it==rejected:all_rejected.append(i)
    if it>rejected:has_accepted.append(i)
   active=(o.get('optimizer_begin')or{}).get('active_states');active_counts[str(active)]=active_counts.get(str(active),0)+1
   linears=o.get('linearizations')or[]
   if any(x.get('numerically_valid')is not True for x in linears):numerics.append(i)
   if any(b['linearization_error']>a['linearization_error']for a,b in zip(linears,linears[1:])):increased_linearization.append(i)
   pre=(o.get('graph_before')or{}).get('unique_associated_ids');post=(o.get('graph_after')or{}).get('unique_associated_ids')
   if type(pre)is int and type(post)is int:
    if post>pre:graph_increases.append(i)
    if post<pre:graph_decreases.append(i)
 if count!=601:raise ValueError('missing601-denominator')
 grouped=lambda b:{k:{'count':len(v),'inclusive_ranges':ranges(v)}for k,v in b.items()}
 return{'denominator':601,'raw_sha256':pin['sha256'],'raw_bytes':pin['bytes'],'solver':grouped(buckets),'relative_to_first_provider_loss':{k:grouped(v)for k,v in partition.items()},'first_provider_loss_index':first_loss,'provider_states':provider,'clock_finite_revision_violation_indices':clock,'source_contract_violation_indices':source_contract,'nonvalid_linearization_indices':numerics,'all_attempts_rejected_ranges':ranges(all_rejected),'at_least_one_accepted_step_ranges':ranges(has_accepted),'post_loss_converged_ranges':ranges(post_loss_converged),'active_state_count_histogram':active_counts,'attempts_slash_rejections_histogram':iteration_pairs,'linearization_cost_increased_between_outer_loops_ranges':ranges(increased_linearization),'post_graph_association_increased_ranges':ranges(graph_increases),'post_graph_association_decreased_ranges':ranges(graph_decreases),'raw_poses_or_vectors_exported':False,'ground_truth_read':False,'post_loss_recovery_authorized':False,'limits':['mixed robust visual+IMU+bias+prior cost, not raw pixel error','linearizations omit rejected inner-loop EVAL f_diff/l_diff/step/lambda data','PRE before triangulation; POST after optimize and marginalize, not matched LM iteration sets','solver converged does not restore sticky lost provider or qualify physical accuracy']}

def main():
 started=time.monotonic();signal.signal(signal.SIGALRM,lambda *_:(_ for _ in()).throw(TimeoutError('120s-metadata-cap')));signal.alarm(120)
 cli=argparse.ArgumentParser();cli.add_argument('--plan',required=True);cli.add_argument('--sha256',required=True);cli.add_argument('--output',required=True);args=cli.parse_args()
 if sha(args.plan)!=args.sha256:raise ValueError('source-plan-pin')
 plan=json.loads(Path(args.plan).read_text());before={p['path']:sha(p['path'])for p in plan['sources']}
 if any(before[p['path']]!=p['sha256']for p in plan['sources']):raise ValueError('source-identity')
 result={'status':'completed-postsealed-solver-metadata','plan_sha256':args.sha256,'cases':{k:summarize(v)for k,v in plan['raw'].items()},'source_unchanged':before=={p['path']:sha(p['path'])for p in plan['sources']},'elapsed_s':time.monotonic()-started,'new_estimator_execution':False,'physical_accuracy':None,'ground_truth_read':False}
 if not result['source_unchanged']:raise ValueError('source-changed')
 target=Path(args.output);target.parent.mkdir(parents=True,exist_ok=True)
 with target.open('x')as f:f.write(json.dumps(result,indent=2)+'\n')
 print(json.dumps({'status':result['status'],'elapsed_s':result['elapsed_s'],'output':str(target),'sha256':sha(target)}));signal.alarm(0)
if __name__=='__main__':main()
