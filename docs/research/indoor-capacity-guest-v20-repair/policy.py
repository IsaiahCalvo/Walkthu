"""MIT. Pure source-only v20 repair policy. No filesystem walk or process starts."""
import math,time

class GuardSchedule:
    def __init__(self,started,now=time.monotonic,whole=240,period=.5):
        self.started=started;self.now=now;self.whole=whole;self.period=period
        self.last=None;self.count=0;self.max_gap=0.
    def clock(self):
        stamp=self.now()
        if not math.isfinite(stamp)or stamp<self.started or stamp-self.started>=self.whole:
            raise TimeoutError('whole240-or-clock-unknown')
        return stamp
    def due(self,force=False):
        stamp=self.clock() # Never sampled away, including file chunks and Git polls.
        return force or self.last is None or stamp-self.last>=self.period
    def complete(self):
        stamp=self.clock()
        if self.last is not None:self.max_gap=max(self.max_gap,stamp-self.last)
        self.last=stamp;self.count+=1
    def facts(self):
        return {'completed_deep_checks':self.count,'largest_observed_completion_gap_s':self.max_gap,
            'intended_period_s':self.period,'continuous_or_hard_resource_enforcement':False}

def metadata_stamp(s):
    return (s.st_dev,s.st_ino,s.st_mode,s.st_nlink,s.st_uid,s.st_size,s.st_mtime_ns,s.st_ctime_ns)

def body_facts(s,sha256):
    # First two fields preserve the original manifest's size/hash joins.
    return [s.st_size,sha256,s.st_mode,s.st_dev,s.st_ino,s.st_mtime_ns,s.st_ctime_ns,s.st_nlink,s.st_uid]

def require_same_body_and_metadata(first,second):
    if first!=second:raise ValueError('candidate-body-or-metadata-post-drift')

def command_observation(label,argv,exit_code,wall,stderr,cap=15):
    import hashlib
    if not math.isfinite(wall)or wall<0:status='unknown-clock'
    elif exit_code is None:status='unknown-or-interrupted'
    elif wall>=cap:status='late'
    elif exit_code!=0:status='nonzero'
    else:status='observed-zero-within-cap'
    return {'label':label,'argv':argv,'exit_code':exit_code,'observed_wall_s':wall,'cap_s':cap,'status':status,
        'stderr_bytes':len(stderr),'stderr_sha256':hashlib.sha256(stderr).hexdigest(),
        'stderr_retained_prefix_bytes':min(len(stderr),8192),'stderr_truncated':len(stderr)>8192}

def fresh_admission(manifest,proposal,now_epoch):
    proposal_paths=[p['path']for p in proposal]
    if manifest.get('schema')!='walkthu-v20-fresh-readonly-capture/v1'or manifest.get('retirement_authorized')is not False:
        raise ValueError('fresh-readonly-capture-required')
    created=manifest.get('captured_epoch_s')
    if type(created)not in(int,float)or not math.isfinite(created)or not 0<=now_epoch-created<=300:
        raise ValueError('fresh-capture-age-unknown-or-stale')
    if set(manifest.get('candidate_paths',[]))!=set(proposal_paths):raise ValueError('exact-ten-candidate-scope')
    refs=manifest.get('candidate_refs',[])
    expected={p['path']:(p['head'],p['branch'])for p in proposal}
    actual={p.get('path'):(p.get('head'),p.get('branch'))for p in refs}
    if len(refs)!=len(expected)or actual!=expected:raise ValueError('fresh-exact-candidate-ref-capture-required')
    owners=manifest.get('required_owner_ids',[]);clearances=manifest.get('owner_clearances',[])
    if not owners or len(owners)!=len(set(owners)):raise ValueError('explicit-current-owner-set-required')
    if {x.get('owner')for x in clearances}!=set(owners)or len(clearances)!=len(owners):raise ValueError('all-current-owner-clearances-required')
    for item in clearances:
        if item.get('current_and_prospective')!='CLEAR'or set(item.get('candidate_paths',[]))!=set(proposal_paths):
            raise ValueError('current-or-future-owner-dependency-held')
    owned=manifest.get('owned_forecast_bytes');other=manifest.get('other_reserved_bytes');joint=manifest.get('joint_forecast_bytes')
    if any(type(v)is not int for v in (owned,other,joint))or owned!=128*1024**2 or other<0 or joint!=owned+other:
        raise ValueError('fresh-owned-plus-other-resource-forecast-required')
    scopes=manifest.get('external_alias_scopes')
    if not isinstance(scopes,list)or not 0<len(scopes)<=32:raise ValueError('fresh-explicit-external-alias-scopes-required')
    for scope in scopes:
        if not isinstance(scope.get('path'),str)or type(scope.get('max_depth'))is not int or not 0<=scope['max_depth']<=4:
            raise ValueError('bounded-fresh-external-alias-scope-required')
    roots=manifest.get('active_source_roots',[])
    if not roots or len(roots)!=len(set(roots))or any(p in roots for p in proposal_paths):raise ValueError('active-checkout-cannot-be-candidate')
    if '/workspace/scratch/native-basalt-model-directory'not in roots:raise ValueError('current-new-native-checkout-must-be-active')
    excluded=manifest.get('active_worktrees_excluded',[])
    if set(excluded)!=set(roots):raise ValueError('active-worktree-exclusion-not-exact')
    head=manifest.get('root_HEAD')
    if not isinstance(head,str)or len(head)!=40 or any(c not in '0123456789abcdef'for c in head):raise ValueError('fresh-root-HEAD-required')
    return roots
