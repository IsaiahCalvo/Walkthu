// SPDX-License-Identifier: MIT
// Apply the installed production rules to the explicit current source scope, without fixes.
import fs from "node:fs";
import path from "node:path";
import {ESLint} from "/workspace/scratch/indoor-runtime/node_modules/eslint/lib/api.js";
import config from "/workspace/scratch/indoor-runtime/apps/web/eslint.config.mjs";
const root="/workspace/scratch/indoor-witness-compat-scope";
const out=path.resolve(process.argv[2]);
if(!out.startsWith("/workspace/scratch/native-witness-compat-check-external/"))throw Error("owned-output-required");
const scope=["apps/mobile/modules/walkthu-native-basalt/witness-v2/owned-capture-port.ts","apps/mobile/src/features/capture/native-basalt-witness-owned-port.test.ts"];
if(!Array.isArray(scope)||!scope.length||new Set(scope).size!==scope.length||scope.some(p=>typeof p!=="string"||p.startsWith("/")||p.split("/").includes("..")))throw Error("explicit-lint-scope");
// Passing the actual exported rules as overrideConfig gives the supplied scope ROOT's
// base path. No rule is suppressed, overridden or added; the same source files are linted.
const eslint=new ESLint({cwd:root,overrideConfigFile:true,overrideConfig:config,cache:false,fix:false});
const results=await eslint.lintFiles(scope.map(p=>path.join(root,p)));
if(results.length!==scope.length||results.some(r=>r.messages.some(m=>/File ignored|outside of the base path/.test(m.message))))throw Error("all-scope-files-must-actually-be-linted");
const text=await(await eslint.loadFormatter("stylish")).format(results);
process.stdout.write(text);
const summary={schema:"native-basalt-current-production-rules-scoped-lint/v1",files:scope.length,errorCount:results.reduce((n,r)=>n+r.errorCount,0),warningCount:results.reduce((n,r)=>n+r.warningCount,0),fatalErrorCount:results.reduce((n,r)=>n+r.fatalErrorCount,0),rules:"unchanged actual apps/web/eslint.config.mjs export; ROOT base for explicit cross-workspace scope",fixed:false,cache:false,runtimeExecuted:false};
fs.writeFileSync(path.join(out,"scoped-lint-summary.json"),JSON.stringify(summary,null,2)+"\n");
console.log(JSON.stringify(summary));
if(summary.errorCount||summary.fatalErrorCount)process.exitCode=1;
