"""MIT. Derive provided-public Grid32 registry/pipeline only; no target execution."""
from pathlib import Path
import difflib,hashlib,json
HERE=Path(__file__).resolve().parent;BASE=HERE.parent.parent

def replace(s,a,b):
 if s.count(a)!=1:raise ValueError('single-derivation-anchor:'+a[:100])
 return s.replace(a,b)
def main():
 changes={}
 def write(name,s):
  source=(BASE/name).read_text();(HERE/name).write_text(s);changes[name]={'base':{'path':str(BASE/name),'sha256':hashlib.sha256(source.encode()).hexdigest()},'derivedSha256':hashlib.sha256(s.encode()).hexdigest(),'diff':''.join(difflib.unified_diff(source.splitlines(True),s.splitlines(True),fromfile='immutable-provided-grid40/'+name,tofile='separate-grid32/'+name))}
 for name in ['contract.mjs','telemetry.mjs','client.mjs','bridge-factory.mjs','webview-host.mjs','webview-entry.mjs','runtime.mjs','entry.mjs','pipeline.mjs','profile.mjs']:
  s=(BASE/name).read_text().replace("'../basalt-frontend-pipeline/","'../../../basalt-frontend-pipeline/").replace("'../native-worker-vio/","'../../../native-worker-vio/").replace("'../original-flow-native-runtime/","'../../../original-flow-native-runtime/")
  if name=='contract.mjs':
   s=s.replace('fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9','656101f6602030bbd026f77c1e59949894ff7173e4bd9d307e937eb0f3357b3c').replace('bytes:3271389','bytes:3274979').replace('walkthu-provided-public-flow-runtime/v1','walkthu-provided-public-flow-grid32-runtime/v1').replace('walkthu-provided-public-flow-worker/v1','walkthu-provided-public-flow-grid32-worker/v1').replace('walkthu-provided-public-flow-profile/v1','walkthu-provided-public-flow-grid32-profile/v1').replace('walkthu-provided-public-flow-durable/v1','walkthu-provided-public-flow-grid32-durable/v1')
  if name=='entry.mjs':
   s=replace(s,"import{filesSha256}from'./sealed-profile.mjs';","import{filesSha256,frontendFilesSha256}from'./sealed-profile.mjs';")
   s=replace(s,'{filesSha256,ports:', '{filesSha256,frontendFilesSha256,ports:')
  if name=='runtime.mjs':
   s=replace(s,'scope,{filesSha256,ports,','scope,{filesSha256,frontendFilesSha256,ports,')
   s=replace(s,'files:profile.files,frontendModule:','files:profile.files,frontendFiles:profile.frontendFiles,frontendModule:')
   s=replace(s,"lifecycleContract:'strict-leaf-eligible-sticky-v1',filesSha256}","lifecycleContract:'strict-leaf-eligible-sticky-v1',filesSha256,frontendFilesSha256}")
  if name=='pipeline.mjs':
   anchor=" if(JSON.parse(payload.files['config.json']).value0['config.vio_max_iterations']!==7)throw Error('exact-original-eight-attempt-profile');"
   added=anchor+"\n if(!payload.frontendFiles||Object.keys(payload.frontendFiles).sort().join()!=='calibration.json,config.json')throw Error('exact-grid32-frontend-files');\n for(const key of ['calibration.json','config.json']){const value=payload.frontendFiles[key];if(typeof value!=='string'||new TextEncoder().encode(value).length>131072||await hash(new TextEncoder().encode(value))!==artifacts.frontendFilesSha256[key])throw Error('exact-grid32-frontend-file');}\n if(payload.frontendFiles['calibration.json']!==payload.files['calibration.json']||JSON.parse(payload.frontendFiles['config.json']).value0['config.optical_flow_detection_grid_size']!==32||JSON.parse(payload.files['config.json']).value0['config.optical_flow_detection_grid_size']!==40)throw Error('separate-frontend32-backend40');"
   s=replace(s,anchor,added)
   s=replace(s,'frontendModule,files:payload.files','frontendModule,files:payload.frontendFiles')
   s=replace(s,"ready.resolution?.join()!=='240,240'", "ready.resolution?.join()!=='240,240'||ready.detection_grid_size!==32||ready.frontend_profile!=='provided-public-flow-grid32-sensitivity/v1'")
   s=replace(s,"':config:'+artifacts.filesSha256['config.json']", "':config:'+artifacts.filesSha256['config.json']+':frontendGrid32:'+artifacts.frontendFilesSha256['config.json']")
  write(name,s)
 s=(BASE/'materialize.cjs').read_text().replace("path.resolve(HERE,'../..')","path.resolve(HERE,'../../../..')")
 s=replace(s,"const{calibration}=await import(pathToFileURL(path.join(HERE,'profile.mjs')).href);", "const{calibration}=await import(pathToFileURL(path.join(HERE,'profile.mjs')).href);const{splitGrid32Files}=await import(pathToFileURL(path.join(HERE,'../configuration.mjs')).href);")
 s=replace(s,'const files={},inputs=new Set();','const{frontendFiles,backendFiles}=splitGrid32Files(filesText);const frontendFilesSha256=Object.fromEntries(Object.entries(frontendFiles).map(([name,value])=>[name,sha(value)]));const files={},inputs=new Set([path.resolve(HERE,\'../configuration.mjs\')]);')
 s=replace(s,"JSON.stringify(filesSha256)+';'", "JSON.stringify(filesSha256)+';export const frontendFilesSha256='+JSON.stringify(frontendFilesSha256)+';'")
 s=s.replace("'walkthu-provided-public-flow-worker-assets/v1'","'walkthu-provided-public-flow-grid32-worker-assets/v1'").replace("'walkthu-provided-public-flow-profile/v1'","'walkthu-provided-public-flow-grid32-profile/v1'")
 s=replace(s,'filesSha256,files:filesText}', 'filesSha256,files:backendFiles,frontendFilesSha256,frontendFiles}')
 s=s.replace('modules fd775+659 unchanged','new grid32 frontend6561 +unchanged backend659').replace('Separate provided-public TUMVI software experiment.','Separate provided-public TUMVI fixed grid32 sensitivity software experiment.')
 write('materialize.cjs',s)
 s=(BASE/'browser.cjs').read_text().replace("require('./producer-owner.cjs')","require('../../producer-owner.cjs')").replace("require('../basalt-frontend-pipeline/","require('../../../basalt-frontend-pipeline/").replace("HERE,'../jsfeat-device-profiles/","HERE,'../../../jsfeat-device-profiles/").replace("HERE,'producer.py'","HERE,'../../producer.py'")
 neg=(BASE/'negatives/browser.cjs').read_text();original=next(x for x in s.splitlines()if 'c.progressCount=0;binding='in x);target=next(x for x in neg.splitlines()if 'c.progressCount=0;binding='in x);s=replace(s,original,target)
 s=replace(s,"const{ownProducer}=", "const{installBrowserPulse}=require('../../negatives/browser-pulse.cjs');\nconst{ownProducer}=")
 s=replace(s,"unknown:305,cases:", "unknown:305,causalPrefix:{expected:101,exact:null,status:'not-executed',passed:false},cases:")
 s=replace(s,"logical(full))===JSON.stringify(logical(prefix)))exact++;}r.causalPrefix={expected:101,exact,passed:exact===101};", "logical(full))===JSON.stringify(logical(prefix)))exact++;}r.causalPrefix={expected:101,exact,status:'completed',passed:exact===101};")
 s=replace(s,'c.completed++;r.completed++;',"if(name==='empty'&&record.row.features.length!==0)throw Error('empty-actual-frontend-positive');c.completed++;r.completed++;")
 s=replace(s,"c.heartbeat.maximumGapMs>250)","c.heartbeat.maximumGapMs>250||c.heartbeat.clockFailed||c.heartbeat.overflow)")
 s=replace(s,"if(c.pageErrors.length)throw Error('page-error');c.status='passed';", "if(c.pageErrors.length)throw Error('page-error');if((name==='empty'||name==='frozen')&&(c.candidates!==0||c.sourceRejected!==1||c.emitted!==(name==='empty'?0:1)))throw Error('actual-negative-outcomes-required');c.status='passed';")
 s=replace(s,'c.wholeWallMs=performance.now()-began;c.missing=',"c.wholeWallMs=performance.now()-began;if(c.wholeWallMs>plan.caseWholeMs[name]){c.status='failed';c.error??='case-whole-including-cleanup';}c.missing=")
 write('browser.cjs',s)
 s=(BASE/'stage.py').read_text();s=replace(s,'from resources import snapshot,admit,no_new_oom,watch_guard',"sys.path.insert(0,str(Path(__file__).resolve().parents[2]))\nfrom resources import snapshot,accounted,ANON_LIMIT,admit,no_new_oom,watch_guard")
 s=replace(s,'ROOT=HERE.parent.parent','ROOT=HERE.parents[3]');s=replace(s,"choices=['controls','assets','browser']","choices=['assets','browser']")
 s=replace(s,"/(a.action+'-'+str(uuid.uuid4()))","/('grid32-'+a.action+'-'+str(uuid.uuid4()))")
 s=s.replace("'walkthu-provided-public-flow-worker-assets/v1'","'walkthu-provided-public-flow-grid32-worker-assets/v1'")
 s=replace(s,"if a.action=='browser':\n   baselineMemory=snapshot();r['initialCgroup']=baselineMemory;r['resourceAdmission']=admit(baselineMemory)","if a.action in ['assets','browser']:\n   baselineMemory=snapshot();r['initialCgroup']=baselineMemory;no_new_oom(baselineMemory,baselineMemory)\n   if a.action=='browser':r['resourceAdmission']=admit(baselineMemory)\n   elif accounted(baselineMemory)+536870912>ANON_LIMIT:raise ValueError('materialization512MiB-estimate')")
 s=replace(s,"if a.action=='browser':\n     def watch():", "if a.action in ['assets','browser']:\n     def watch():")
 s=replace(s,'watch_guard(baselineMemory,value)','watch_guard(baselineMemory,value);disk()')
 write('stage.py',s)
 (HERE/'derivation.json').write_text(json.dumps({'schema':'grid32-public-runtime-source-derivation/v1','changes':changes,'backendAndRawSourceUnchanged':True,'noTargetExecuted':True},indent=2)+'\n')
if __name__=='__main__':main()
