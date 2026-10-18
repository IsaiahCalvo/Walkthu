#!/usr/bin/env node
import {readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const source=resolve(process.argv.find(arg=>arg.startsWith("--source="))?.slice(9)||resolve(root,"../Survey"));
const target=resolve(root,"apps/web/src/components/viewer/survey");
const snapshots=[
  "components/Callout/types.js", "reorder/axisLock.js", "reorder/dragAutoScroll.js", "sidebar/pageMenuItems.js",
  ...["arrayExtrema","blankPageSize","calloutGeometry","contextMenuLayout","elasticEdges","floatingUiGeometry",
    "handleStyle","markToolGroup","pageAnchoredControls","pageSelectionOperations","panMomentum","responsiveToolbar",
    "selectModes","zoomGlide","lassoSelection"].map(name=>`utils/${name}.js`),
];
const entries=[];
for(const path of snapshots){
  const sourceFile=`src/${path}`;
  const original=await readFile(resolve(source,sourceFile),"utf8");
  let contents=original,file=path;
  if(path==="utils/lassoSelection.js"){
    file="utils/lassoGeometry.js";
    contents="// Geometry kernel from Survey/src/utils/lassoSelection.js; object storage is adapted by the host.\nimport { boundsOfPoints } from './arrayExtrema.js';\n\n"+original.slice(original.indexOf("const EPSILON"),original.indexOf("export function resolveLassoHits")).trimEnd()+"\n";
  }
  if(process.argv.includes("--write"))await writeFile(resolve(target,file),contents);
  else if(await readFile(resolve(target,file),"utf8")!==contents)throw Error(`Survey source mismatch: ${file}`);
  entries.push({source:sourceFile,target:file,sha256:createHash("sha256").update(original).digest("hex"),targetSha256:createHash("sha256").update(contents).digest("hex")});
}
if(process.argv.includes("--write"))await writeFile(resolve(target,"source-manifest.json"),JSON.stringify({description:"Survey source snapshots consumed by the shared interaction runtime. Lasso object storage is adapted by Walkthru.",entries},null,2)+"\n");
console.log(`Survey runtime source parity verified for ${entries.length} modules.`);
