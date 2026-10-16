// MIT. Real installed Metro API, narrow authored plumbing entry; no bundle execution.
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{createRequire}=require('node:module');
const started=performance.now(),[phase,root,out]=process.argv.slice(2),project=path.join(root,'apps/mobile');
const projectRequire=createRequire(path.join(project,'package.json'));
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const hashText=s=>crypto.createHash('sha256').update(s).digest('hex');
const need=(v,m)=>{if(!v)throw Error(m);};
async function main(){
 fs.mkdirSync(out,{recursive:true});const configPath=path.join(project,'metro.config.cjs'),config=projectRequire(configPath);
 const defaults=projectRequire('expo/metro-config').getDefaultConfig(project),folder=path.join(root,'experiments/native-auxiliary-adapter');
 need(config.projectRoot===defaults.projectRoot,'project root changed');
 need((defaults.watchFolders??[]).every(p=>config.watchFolders.includes(p)),'default watchFolders lost');
 need(config.watchFolders.includes(folder),'new runtime folder absent');
 for(const [group,key]of [['transformer','babelTransformerPath'],['transformer','asyncRequireModulePath'],['resolver','resolveRequest']]){
  if(typeof config[group][key]!=='function')need(config[group][key]===defaults[group][key],group+'.'+key+' differs');
 }
 const originalConfig=fs.readFileSync(configPath,'utf8').replace('  path.resolve(__dirname, \"../../experiments/native-auxiliary-adapter\"),\n','');
 need(hashText(originalConfig)==='bcabed2e6240cd5c3506e50dff888e15ac82bd28bfa03521c0ea37ce1b3feb4d','config delta exceeds the single approved watch entry');
 const packages={};for(const name of ['expo','metro','@expo/metro-config','react-native']){const file=projectRequire.resolve(name+'/package.json');packages[name]={path:file,version:JSON.parse(fs.readFileSync(file)).version,sha256:sha(file)};}
 const required=['apps/mobile/src/features/capture/native-auxiliary-source.ts','experiments/native-auxiliary-adapter/adapter.ts','experiments/native-auxiliary-adapter/processor-port.ts','experiments/native-auxiliary-adapter/transport.ts','packages/shared/src/indoor/clock-bracket.ts'];
 const before=Object.fromEntries(required.map(p=>[p,sha(path.join(root,p))]));
 const report={phase,status:'pending',config_sha256:sha(configPath),baseline_config_sha256:'bcabed2e6240cd5c3506e50dff888e15ac82bd28bfa03521c0ea37ce1b3feb4d',single_watch_entry_delta_verified:true,projectRoot:config.projectRoot,watchFolders:config.watchFolders,default_watch_folders_retained:true,packages,required_sources_before:before,whole_app_bundle:false,APK_built:false,bundle_executed:false,hardware_qualification:null};
 const save=()=>fs.writeFileSync(path.join(out,phase+'-report.json'),JSON.stringify(report,null,2)+'\n');save();
 if(phase==='bundle'){
  const Metro=projectRequire('metro'),{FileStore}=projectRequire('metro-cache');
  // Artifact placement and worker count only; keep actual default resolver,
  // serializer, Babel transformer and Android polyfills.
  const installedDependencyRoot=fs.realpathSync(path.join(root,"node_modules"));
  if(installedDependencyRoot!==path.join(root,"node_modules"))config.watchFolders=[...config.watchFolders,installedDependencyRoot];
  config.maxWorkers=1;config.fileMapCacheDirectory=path.join(out,'file-map-cache');fs.mkdirSync(config.fileMapCacheDirectory,{recursive:true});fs.mkdirSync(path.join(out,'transform-cache'),{recursive:true});config.cacheStores=[new FileStore({root:path.join(out,'transform-cache')})];
  report.runtime_overrides={maxWorkers:1,cache_placement:'fresh-external-only',isolated_symlink_dependency_watch_root:installedDependencyRoot,production_config_unchanged:true};
  let transformed=0,total=0;config.reporter={update(event){if(event.type==='bundle_transform_progressed'){transformed=event.transformedFileCount;total=event.totalFileCount;}}};
  const result=await Metro.runBuild(config,{entry:path.join(project,'src/features/capture/native-auxiliary-source.ts'),platform:'android',dev:false,minify:false,out:path.join(out,'auxiliary.bundle.js'),sourceMap:true,sourceMapOut:path.join(out,'auxiliary.bundle.map')});
  const map=typeof result.map==='string'?JSON.parse(result.map):result.map;
  need(map&&Array.isArray(map.sources),'actual Metro source map missing');
  report.module_progress={transformed,total};report.source_count=map.sources.length;
  report.required_bundle_sources={};
  for(const relative of required){const matches=map.sources.map((s,i)=>[s,i]).filter(([s])=>s.replaceAll('\\','/').endsWith(relative)||s.replaceAll('\\','/').endsWith(relative.replace('apps/mobile/','')));need(matches.length===1,'required Metro source not unique: '+relative);const [name,index]=matches[0];const content=map.sourcesContent?.[index];need(typeof content==='string'&&hashText(content)===before[relative],'actual Metro source bytes mismatch: '+relative);report.required_bundle_sources[relative]={source_name:name,source_content_sha256:hashText(content)};}
  const closure=[];for(let i=0;i<map.sources.length;i++){const name=map.sources[i];const candidates=[name,path.resolve(project,name),path.resolve(root,name)];const physical=candidates.find(p=>path.isAbsolute(p)&&fs.existsSync(p)&&fs.statSync(p).isFile());if(physical){const digest=sha(physical),content=map.sourcesContent?.[i];need(typeof content==='string'&&hashText(content)===digest,'physical mapped source bytes mismatch');closure.push({path:physical,sha256:digest});}else closure.push({virtual_source:name,source_content_sha256:typeof map.sourcesContent?.[i]==='string'?hashText(map.sourcesContent[i]):null});}
  report.actual_mapped_source_closure=closure;report.bundle_sha256=sha(path.join(out,'auxiliary.bundle.js'));report.map_sha256=sha(path.join(out,'auxiliary.bundle.map'));
 }else need(phase==='config','fixed phase required');
 need(sha(configPath)===report.config_sha256,'config changed');for(const [relative,digest]of Object.entries(before))need(sha(path.join(root,relative))===digest,'source changed');for(const item of Object.values(packages))need(sha(item.path)===item.sha256,'installed package changed');
 report.status='passed';report.wall_ms_lower_bound=performance.now()-started;save();console.log(JSON.stringify({phase,status:report.status,wall_ms_after_report:performance.now()-started,source_count:report.source_count??null,output:out}));
}
main().catch(error=>{console.error(error.stack);process.exitCode=1;});
