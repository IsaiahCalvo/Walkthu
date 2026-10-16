import {createVitest} from '/workspace/scratch/indoor-runtime/node_modules/vitest/dist/node.js';
import fs from 'node:fs';
import path from 'node:path';
const root='/workspace/scratch/indoor-db-integration-plan/apps/web';
const out=path.dirname(new URL(import.meta.url).pathname);
const expected=JSON.parse(fs.readFileSync(root+'/../../docs/research/indoor-db-integration-proposal-partition.json'));
const ctx=await createVitest('test',{root,run:true,watch:false,maxWorkers:1});
try {
 const files=await ctx.getRelevantTestSpecifications([]);
 const actual=files.map(f=>({file:path.relative(root,f.moduleId),project:f.project.name}));
 fs.writeFileSync(out+'/actual-files.json',JSON.stringify(actual,null,2));
 for(const [name,key] of [['unit','expected_unit_paths'],['postgres-integration','expected_postgres_paths']]) {
  const got=actual.filter(f=>f.project===name).map(f=>f.file).sort();
  if(JSON.stringify(got)!==JSON.stringify([...expected[key]].sort()))throw Error('partition mismatch '+name);
 }
 if(new Set(actual.map(f=>f.file)).size!==294||actual.length!==294)throw Error('duplicate or missing files');
 const projects=ctx.projects.map(p=>({name:p.name,testTimeout:p.config.testTimeout,hookTimeout:p.config.hookTimeout,fileParallelism:p.config.fileParallelism,maxWorkers:p.config.maxWorkers,groupOrder:p.config.sequence.groupOrder,include:p.config.include,exclude:p.config.exclude,setupFiles:p.config.setupFiles,environment:p.config.environment,alias:p.vite.config.resolve.alias}));
 fs.writeFileSync(out+'/resolved-settings.json',JSON.stringify(projects,null,2));
 const unit=projects.find(p=>p.name==='unit'),db=projects.find(p=>p.name==='postgres-integration');
 if(unit.testTimeout!==5000||unit.hookTimeout!==10000||unit.groupOrder!==1||db.testTimeout!==30000||db.hookTimeout!==30000||db.groupOrder!==2||db.fileParallelism!==false||db.maxWorkers!==1)throw Error('resolved settings mismatch');
 const collected=await ctx.collect(expected.expected_postgres_paths);
 if(collected.unhandledErrors.length)throw Error('collection errors');
 const cases=collected.testModules.flatMap(m=>[...m.children.allTests()].map(t=>({file:path.relative(root,m.moduleId),name:t.fullName,timeout:t.options.timeout})));
 fs.writeFileSync(out+'/collected-db-case-budgets.json',JSON.stringify(cases,null,2));
 const budgets=Object.fromEntries([...new Set(cases.map(t=>t.timeout))].map(n=>[n,cases.filter(t=>t.timeout===n).length]));
 if(!budgets[20000]||!budgets[30000]||!budgets[60000]||cases.some(t=>![20000,30000,60000].includes(t.timeout)))throw Error('case budget mismatch '+JSON.stringify(budgets));
 fs.writeFileSync(out+'/collection-summary.json',JSON.stringify({passed:true,files:actual.length,unit:286,postgres:8,collectedCases:cases.length,caseBudgets:budgets},null,2));
} finally {await ctx.close();}
