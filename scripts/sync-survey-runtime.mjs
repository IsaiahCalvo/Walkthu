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
  "utils/viewerSideOverlay.js", "annotation/toolCatalog.js", "utils/pageRasterLod.js", "utils/pageRasterQueue.js", "utils/pageViewDocument.js", "utils/pdfPageCacheTrim.js", "utils/nativeTextDragSelection.js", "utils/pdfjsTextContent.js", "utils/panTextSelect.js",
  ...["arrayExtrema","blankPageSize","calloutGeometry","contextMenuLayout","elasticEdges","floatingUiGeometry",
    "handleStyle","markToolGroup","pageAnchoredControls","pageSelectionOperations","panMomentum","responsiveToolbar",
    "selectModes","zoomGlide","lassoSelection","polyVertices","lineGeometry","lineDragMath","offsetPreservingResize"].map(name=>`utils/${name}.js`),
];
const entries=[];
for(const path of snapshots){
  const sourceFile=path==="annotation/toolCatalog.js"?"supabase/functions/_shared/annotationToolCatalog.js":`src/${path}`;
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

const manifestFile=resolve(target,"source-manifest.json");
const previous=JSON.parse(await readFile(manifestFile,"utf8"));
const adapters=[
  ["src/components/PageGridToggle.jsx","view-options/components/PageGridToggle.jsx","Original grid toggle and glyph."],
  ["src/components/SnappingToggle.jsx","view-options/components/SnappingToggle.jsx","Host keyboard, typing and status adapters."],
  ["src/components/SnapGuidesLayer.jsx","view-options/components/SnapGuidesLayer.jsx","Host accent; original guide drawing."],
  ["src/utils/pageGrid.js","view-options/utils/pageGrid.js","Walkthru preference key."],
  ["src/utils/annotationPreferences.js","view-options/utils/annotationPreferences.js","Walkthru snapping preference key."],
  ["src/utils/snapGuides.js","view-options/utils/snapGuides.js","Original snap math."],
  ["src/utils/drawSnap.js","view-options/utils/drawSnap.js","Original draw snap math."],
  ["src/utils/svgTransformMath.js","view-options/utils/svgTransformMath.js","Original guide transform math."],
  ["src/utils/svgBoundingBox.js","view-options/utils/svgBoundingBox.js","Line endpoint and center excerpts; host omits Fabric storage."],
  ["src/styles/pageGrid.css","view-options/styles/pageGrid.css","Host page selectors, bitmap/markup stacking and accent."],
  ["src/components/PdfjsViewerContainer.jsx","components/PdfPageCanvas.jsx","Retained page raster/cache section; host DPR/error/readiness props and enum adapter."],
  ["src/components/PdfjsTextLayer.jsx","components/PdfjsTextLayer.jsx","Lazy engine import for Next.js client loading; selection and CSS retained."],
  ["src/components/PdfjsViewerContainer.jsx","../use-survey-pan-text-selection.jsx","Pan text hover effect; host viewport, keyboard and mark target adapters."],
  ["src/Icons.jsx","SurveyIcon.jsx","Survey SVG renderers with Walkthru asset/palette adapter."],
  ["src/TabBar.jsx","tabs/TabBar.jsx","Walkthru imports, colors, pending state and menu capability adapters."],
  ["src/TabBar.css","tabs/TabBar.css","Scoped Walkthru theme variables."],
  ["src/components/Tooltip.jsx","tabs/Tooltip.jsx","Walkthru geometry import and hook lint adapters."],
  ["src/reorder/flatReorderUtils.js","tabs/flatReorderUtils.js","Original reorder helpers."],
];
// Retain reviewed source ports that are recorded in the manifest. A new port
// must be recorded there before this check can accept its source and target.
for(const entry of previous.entries){
 if(entries.some(item=>item.target===entry.target)||adapters.some(item=>item[1]===entry.target))continue;
 adapters.push([entry.source,entry.target,entry.adaptation??"Original Survey source."]);
}
for(const [sourceFile,file,adaptation] of adapters){
  const original=await readFile(resolve(source,sourceFile),"utf8");
  const contents=await readFile(resolve(target,file),"utf8");
  const sha256=createHash("sha256").update(original).digest("hex");
  const targetSha256=createHash("sha256").update(contents).digest("hex");
  if(!process.argv.includes("--write")){
    const recorded=previous.entries.find(entry=>entry.target===file);
    if(recorded?.sha256!==sha256 || recorded?.targetSha256!==targetSha256)throw Error(`Review adapted Survey source before recording: ${file}`);
  }
  entries.push({source:sourceFile,target:file,sha256,targetSha256,adaptation});
}
if(process.argv.includes("--write"))await writeFile(manifestFile,JSON.stringify({description:"Deployed Survey source snapshots and reviewed Walkthru host adapters.",reference:{repository:"IsaiahCalvo/Survey",commit:"4f3abfb7dc7c75627ac8bae408f42d15162350ac"},entries},null,2)+"\n");
console.log(`Survey runtime source parity verified for ${snapshots.length} snapshots and ${adapters.length} reviewed adapters.`);
