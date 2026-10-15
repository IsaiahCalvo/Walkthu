import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const data=source=>`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const require=createRequire(import.meta.url);
const installed=entry=>pathToFileURL(require.resolve(entry).replace("/src/","/dist/").replace(/\.ts$/,".js"));
const diURL=installed("@blocksuite/global/di").href;
const {Container,createIdentifier}=await import(diURL);
const gfxIdentifier=createIdentifier("LifeCycleWatcher")("GfxController");
const gfxModule=data(`import {createIdentifier} from ${JSON.stringify(diURL)};export const GfxControllerIdentifier=createIdentifier("LifeCycleWatcher")("GfxController");`);
const surfaceEntry=installed("@blocksuite/affine-block-surface");
const storeEntry=installed("@blocksuite/store");
const overlaySource=(await readFile(new URL("./renderer/overlay.js",surfaceEntry),"utf8"))
  .replace("'@blocksuite/global/di'",JSON.stringify(diURL))
  .replace("'@blocksuite/global/exceptions'",JSON.stringify(installed("@blocksuite/global/exceptions").href))
  .replace("'@blocksuite/std/gfx'",JSON.stringify(gfxModule))
  .replace("'@blocksuite/store'",JSON.stringify(new URL("./extension/extension.js",storeEntry).href));
const overlayModule=data(overlaySource);
const {OverlayIdentifier}=await import(overlayModule);
const frameSource=await readFile(new URL("./frame-manager.js",installed("@blocksuite/affine-block-frame")),"utf8");
const begin=frameSource.indexOf("export class FrameOverlay extends Overlay"),end=frameSource.indexOf("export const EdgelessFrameManagerIdentifier",begin);
assert.ok(begin>=0 && end>begin,"Installed FrameOverlay source markers must match");
// Native public overlay registration and constructor/clear run unchanged.
const {FrameOverlay}=await import(data(`
import {Overlay} from ${JSON.stringify(overlayModule)};
import {DisposableGroup} from ${JSON.stringify(installed("@blocksuite/global/disposable").href)};
${frameSource.slice(begin,end)}
`));
const rectSource=await readFile(new URL("./edgeless-selected-rect.js",installed("@blocksuite/affine-widget-edgeless-selected-rect")),"utf8");
const rectAST=ts.createSourceFile("native-selected-rect.js",rectSource,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
let cleanup,getter;
function inspect(node) {
  if(ts.isBinaryExpression(node) && ts.isPropertyAccessExpression(node.left) && node.left.name.text==="_dragEndCleanup")cleanup=node.right.getText(rectAST);
  if(ts.isGetAccessorDeclaration(node) && node.name.getText(rectAST)==="frameOverlay")getter=node.getText(rectAST);
  ts.forEachChild(node,inspect);
}
inspect(rectAST);assert.ok(cleanup && getter,"Installed resize cleanup and service getter must match");
const NativeResizeCleanup=new Function("OverlayIdentifier",`return class {
  constructor(std){this.std=std;this._updateCursor=()=>{};this._dragEndCleanup=${cleanup};}
  ${getter}
};`)(OverlayIdentifier);
const engineSource=await readFile(new URL("../src/index.ts",import.meta.url),"utf8");
const engineAST=ts.createSourceFile("index.ts",engineSource,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
let extensions;
function findExtensions(node) {
  if(ts.isNewExpression(node) && node.expression.getText(engineAST)==="BlockStdScope") {
    const property=node.arguments[0].properties.find(item=>item.name?.getText(engineAST)==="extensions");
    extensions=property.initializer.elements;
  }
  ts.forEachChild(node,findExtensions);
}
findExtensions(engineAST);
assert.ok(extensions,"Engine native extension list must be found");
function fixture(register) {
  const container=new Container();
  const gfx={std:{get(){throw new Error("Frame-only services must not be requested for primitive resize cleanup");}}};
  container.addFactory(gfxIdentifier,()=>gfx);
  if(register) for(const extension of extensions)if(extension.getText(engineAST)==="FrameOverlay")FrameOverlay.setup(container);
  const provider=container.provider();
  return {provider,rect:new NativeResizeCleanup({get:identifier=>provider.get(identifier)})};
}

test("native primitive resize cleanup reproduces missing frame overlay service",()=>{
  const {rect}=fixture(false);
  assert.throws(()=>rect._dragEndCleanup(),/Service \[Overlay\]\(frame\) not found in container/);
});

test("engine public FrameOverlay registration satisfies repeated native resize cleanup",()=>{
  const {rect,provider}=fixture(true);
  assert.ok(provider.get(OverlayIdentifier("frame")) instanceof FrameOverlay);
  for(let attempt=0;attempt<3;attempt++)assert.doesNotThrow(()=>rect._dragEndCleanup());
});

test("the native overlay dependency does not register frame creation or storage schema",()=>{
  const {provider}=fixture(true);
  assert.equal(provider.getOptional(createIdentifier("GfxTool")("frame")),undefined);
  assert.equal(provider.getOptional(createIdentifier("BlockSchema")("affine:frame")),undefined);
  assert.equal(provider.getOptional(createIdentifier("GfxExtension")("frame-manager")),undefined);
});
