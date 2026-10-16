"""Original MIT. Allowlisted metadata projection; no decoding of pose/measurement/residual coordinates."""
import hashlib,json
from json.decoder import scanstring
KEY_FIELDS=('camera','id','status','associated','stored_current','host_source_ns','host_camera','host_kind')
PHASE_FIELDS=('metadata_complete','contract_valid','helper_flags','source_key_count_known','source_keys','retained_keys','dropped_keys','associated_among_retained','stored_current_among_retained','statuses')
GRAPH_FIELDS=('metadata_complete','associated_observation_keys','source_retained_keys','retained_keys','unique_associated_ids','active_landmarks','active_observations')
def need(v,r):
 if not v:raise ValueError(r)
def ws(s,i):
 while i<len(s)and s[i].isspace():i+=1
 return i
def skip(s,i):
 i=ws(s,i);need(i<len(s),'missing-value')
 if s[i]=='"':return scanstring(s,i+1,True)[1]
 if s[i]in '[{':
  stack=[']'if s[i]=='['else'}'];i+=1
  while stack:
   need(i<len(s),'unclosed-container');c=s[i]
   if c=='"':i=scanstring(s,i+1,True)[1];continue
   if c in '[{':stack.append(']'if c=='['else'}')
   elif c in ']}':need(c==stack.pop(),'container-order')
   i+=1
  return i
 end=i
 while end<len(s)and s[end]not in ',}] \t\r\n':end+=1
 need(end>i,'empty-primitive');return end
# Returns raw JSON slices. Unselected numeric arrays/objects are skipped lexically,
# never passed to json.loads and never transformed into coordinate values.
def fields(s):
 i=ws(s,0);need(s[i]=='{','object-required');i+=1;result={}
 while True:
  i=ws(s,i)
  if s[i]=='}':return result
  need(s[i]=='"','field-name');name,i=scanstring(s,i+1,True);need(name not in result,'duplicate-field');i=ws(s,i);need(s[i]==':','field-colon');a=ws(s,i+1);i=skip(s,a);result[name]=s[a:i];i=ws(s,i)
  if s[i]=='}':return result
  need(s[i]==',','field-comma');i+=1
def items(s):
 i=ws(s,0);need(s[i]=='[','array-required');i+=1
 while True:
  i=ws(s,i)
  if s[i]==']':return
  end=skip(s,i);yield s[i:end];i=ws(s,end)
  if s[i]==']':return
  need(s[i]==',','array-comma');i+=1
def own_projection(raw,names):
 f=fields(raw);return{k:json.loads(f[k])for k in names if k in f}
def key_projection(raw):return own_projection(raw,KEY_FIELDS)
def phase(raw):
 f=fields(raw);p=own_projection(raw,PHASE_FIELDS);p['keys']=[key_projection(k)for k in items(f['keys'])]
 if 'older_host'in f:p['older_host_counts']=own_projection(f['older_host'],('finite_count','at_or_below_existing_huber_transition','norm_bin_counts'))
 return p
def project(line,index):
 f=fields(line);need(json.loads(f['source_index'])==index,'selected-source-index');output=fields(f['output']);geo=fields(output['current_observation_reprojection']);o=fields(output['source_support_observer'])
 p={'index':index,'geometryMetadata':{k:json.loads(geo[k])for k in ('available','binding_complete','metadata_complete','dropped_frames','callback_faults_before_seal')},'phases':{k:phase(geo[k])for k in ('pre','post')},'graph':{}}
 for name in ['graph_before','graph_after']:
  g=fields(o[name]);v=own_projection(o[name],GRAPH_FIELDS);v['keys']=[own_projection(k,('camera','internal_lmdb_id','host_source_ns','host_camera'))for k in items(g['observation_keys'])];p['graph'][name]=v
 return p
def canonical(v):return json.dumps(v,sort_keys=True,separators=(',',':'))
def key(k):return(k['camera'],k['id'])
def older(k):return k['host_kind']==2 and k['associated']and k['stored_current']
def summarize(p):
 phases=p['phases'];before={key(k):k for k in phases['pre']['keys']};after={key(k):k for k in phases['post']['keys']};need(set(before)==set(after),'same-input-key-denominator');a={k:v for k,v in before.items()if older(v)};b={k:v for k,v in after.items()if older(v)};lost=set(a)-set(b);gained=set(b)-set(a);common=set(a)&set(b)
 cohorts={}
 for k in lost:
  post=after[k];category=canonical({'status':post['status'],'associated':post['associated'],'stored_current':post['stored_current'],'host_kind':post['host_kind']});cohorts[category]=cohorts.get(category,0)+1
 host_change=sum((a[k]['host_source_ns'],a[k]['host_camera'])!=(b[k]['host_source_ns'],b[k]['host_camera'])for k in common)
 def digest(keys):return hashlib.sha256(canonical(sorted(keys)).encode()).hexdigest()
 def hostdigest(rows):return hashlib.sha256(canonical(sorted((k[0],k[1],v['host_source_ns'],v['host_camera'])for k,v in rows.items())).encode()).hexdigest()
 return{'index':p['index'],'geometryMetadata':p['geometryMetadata'],'currentInputKeys':len(before),'preOlder':len(a),'postOlder':len(b),'commonOlder':len(common),'lostOlderCount':len(lost),'gainedOlderCount':len(gained),'commonHostIdentityChanges':host_change,'prePostOlderSetGateWouldReturnUnknown':set(a)!=set(b),'lostOlderPostCategories':cohorts,'keySetHashes':{'allPre':digest(before),'allPost':digest(after),'olderPre':digest(a),'olderPost':digest(b),'lost':digest(lost),'gained':digest(gained)},'hostIdentityHashes':{'pre':hostdigest(a),'post':hostdigest(b)},'phaseCounts':{name:{k:v for k,v in ph.items()if k!='keys'}for name,ph in phases.items()},'graphCounts':{name:{k:v for k,v in g.items()if k!='keys'}for name,g in p['graph'].items()},'graphHostIdentityHashes':{name:hashlib.sha256(canonical(g['keys']).encode()).hexdigest()for name,g in p['graph'].items()},'projectionFields':{'keys':KEY_FIELDS,'phase':PHASE_FIELDS,'graph':GRAPH_FIELDS},'poseCoordinatesDecoded':False,'residualValuesDecoded':False}
