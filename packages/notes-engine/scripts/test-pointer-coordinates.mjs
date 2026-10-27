import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const data = source => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const require = createRequire(import.meta.url);
const stdEntry = pathToFileURL(require.resolve("@blocksuite/std"));
const installed = entry => pathToFileURL(require.resolve(entry).replace("/src/", "/dist/").replace(/\.ts$/, ".js")).href;
const base = data((await readFile(new URL("../dist/event/base.js", stdEntry), "utf8")).replace("'@blocksuite/global/exceptions'", JSON.stringify(installed("@blocksuite/global/exceptions"))));
const state = data((await readFile(new URL("../dist/event/state/pointer.js", stdEntry), "utf8")).replace("'../base.js'", JSON.stringify(base)));
const sourceState = data((await readFile(new URL("../dist/event/state/source.js", stdEntry), "utf8")).replace("'../base.js'", JSON.stringify(base)));
const nativeSource = await readFile(new URL("../dist/event/control/pointer.js", stdEntry), "utf8");
function section(start, end) {
  const from = nativeSource.indexOf(start), to = nativeSource.indexOf(end, from);
  assert.ok(from >= 0 && to > from, "Installed native controller source markers must match");
  return nativeSource.slice(from, to);
}
// Execute the installed controllers/states/viewport unchanged. The only fixture
// substitutes are DOM events, ResizeObserver and the public dispatcher shell.
const { PointerEventForward, ClickController, DragController } = await import(data(`
import { UIEventState, UIEventStateContext } from ${JSON.stringify(base)};
import { PointerEventState } from ${JSON.stringify(state)};
import { EventScopeSourceType, EventSourceState } from ${JSON.stringify(sourceState)};
import { isFarEnough } from ${JSON.stringify(new URL("../dist/event/utils.js", stdEntry).href)};
const IS_IPAD = false;
${section("function createContext(", "\nconst POLL_INTERVAL")}
${section("class PointerControllerBase", "\nclass PointerEventForward")}
${section("class PointerEventForward", "\nclass ClickController")}
${section("class ClickController", "\nclass DragController")}
${section("class DragController", "\nclass DualDragControllerBase")}
export { PointerEventForward, ClickController, DragController };
`));
const viewportSource = (await readFile(new URL("../dist/gfx/viewport.js", stdEntry), "utf8"))
  .replace("'@blocksuite/global/gfx'", JSON.stringify(installed("@blocksuite/global/gfx")))
  .replace("'lodash-es/debounce'", JSON.stringify(pathToFileURL(require.resolve("lodash-es/debounce.js")).href))
  .replace("'rxjs'", JSON.stringify(pathToFileURL(require.resolve("rxjs")).href));
const { Viewport } = await import(data(viewportSource));
const output = ts.transpileModule(await readFile(new URL("../src/pointer-coordinates.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { installPointerCoordinateNormalization } = await import(data(output));
class BaseTool {}
const placementSource = ts.transpileModule(await readFile(new URL("../src/placement-tool.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const NotesPlacementTool = new Function("BaseTool", placementSource.replace(/^import .*;\n/gm, "").replace("export class NotesPlacementTool", "class NotesPlacementTool") + "\nreturn NotesPlacementTool;")(BaseTool);
const defaultSource=await readFile(new URL("./tool/default-tool.js",installed("@blocksuite/affine-block-surface")),"utf8");
const defaultAST=ts.createSourceFile("native-default.js",defaultSource,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
let doubleClick;
function findDoubleClick(node) {
  if(ts.isMethodDeclaration(node) && node.name.getText(defaultAST)==="doubleClick")doubleClick=node.getText(defaultAST);
  ts.forEachChild(node,findDoubleClick);
}
findDoubleClick(defaultAST);assert.ok(doubleClick,"Installed DefaultTool doubleClick must match");
const NativeDefaultTool=new Function("BaseTool",`return class extends BaseTool {${doubleClick}};`)(BaseTool);
const dblSource=await readFile(new URL("./dblclick-add-edgeless-text.js",installed("@blocksuite/affine-gfx-text")),"utf8");
const dblBegin=dblSource.indexOf("export class DblClickAddEdgelessText"),dblEnd=dblSource.indexOf("//# sourceMappingURL",dblBegin);
assert.ok(dblBegin>=0 && dblEnd>dblBegin,"Installed native empty-space text handler must match");
const DblClickAddEdgelessText=new Function("InteractivityExtension","FeatureFlagService","TelemetryProvider","insertEdgelessTextCommand","addText",dblSource.slice(dblBegin,dblEnd).replace("export class","class")+"\nreturn DblClickAddEdgelessText;")(class {},Symbol(),Symbol(),Symbol(),()=>{});

class Pointer extends Event {
  constructor(type, init = {}) {
    super(type);
    Object.assign(this, { pointerId: 1, pointerType: "mouse", isPrimary: true, clientX: 0, clientY: 0, button: 0, buttons: 1, pressure: .5, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false }, init);
  }
  get x() { return this.clientX; }
  get y() { return this.clientY; }
}
function fixture(compatible = true, scale = 1, zoom = 1) {
  const collapsed = { left: 1095, top: 300, width: 340 * scale, height: 663 * scale };
  let rect = { ...collapsed }, active = true;
  const observers = [];
  globalThis.ResizeObserver = class {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe() {} unobserve() {} disconnect() { this.disconnected=true; }
  };
  const root = new EventTarget();
  globalThis.document = root;
  const host = new EventTarget(); host.ownerDocument = root;
  host.getBoundingClientRect = () => ({ ...rect });
  Object.defineProperty(host, "offsetWidth", { get: () => rect.width / scale });
  const handlers = new Map(), disposals = [], events = [], placed = [], textCreated = [], hitTests = [];
  const dispatcher = {
    host,
    add(name, fn) {
      const runners = handlers.get(name) ?? []; runners.unshift(fn); handlers.set(name, runners);
      return () => handlers.set(name, handlers.get(name).filter(item => item !== fn));
    },
    disposables: {
      add: fn => disposals.push(fn),
      addFromEvent: (target, type, fn) => { target.addEventListener(type, fn); disposals.push(() => target.removeEventListener(type, fn)); },
    },
    run(name, context) { if (active) for (const fn of handlers.get(name) ?? []) if (fn(context)) break; },
  };
  const std = { host, event: dispatcher }; host.std = { dnd: { monitor: () => () => {} } };
  const viewport = new Viewport(); viewport.setShellElement(host); viewport.setViewport(zoom, [104 + collapsed.width / (2 * zoom), 7.5 + collapsed.height / (2 * zoom)]);
  const tool = new NotesPlacementTool(); tool.doc = { readonly: false }; tool.gfx = { viewport };
  tool.activatedOption = { place: (x, y) => placed.push([x, y]) };
  let dblHandler;
  const nativeText=new DblClickAddEdgelessText();
  nativeText.event={on:(_name,handler)=>{dblHandler=handler;}};
  nativeText.std={store:{get:()=>({getFlag:()=>true})},command:{exec:(_command,args)=>textCreated.push(args)},getOptional:()=>undefined};
  nativeText.gfx={viewport,getElementByPoint(x,y){hitTests.push([x,y]);return x>=240 && x<=270 && y>=70 && y<=90 ? {id:"existing-title"} : null;}};
  nativeText.mounted();
  const nativeDefault=new NativeDefaultTool();nativeDefault.doc={readonly:false};
  nativeDefault.interactivity={dispatchEvent:(_name,event)=>dblHandler({event})};
  for (const name of ["pointerDown", "pointerMove", "pointerUp", "click", "doubleClick", "dragStart", "dragMove", "dragEnd"])
    dispatcher.add(name, context => {
      const pointer = context.get("pointerState");
      events.push({ name, point: { ...pointer.point }, world: viewport.toModelCoord(pointer.x,pointer.y), start: { ...pointer.start }, delta: { ...pointer.delta }, offset: { ...pointer.containerOffset }, pressure: pointer.pressure, button: pointer.button });
      if (name === "click") tool.click(pointer);
      if (name === "doubleClick") nativeDefault.doubleClick(pointer);
    });
  const disposeNormalization = compatible ? installPointerCoordinateNormalization(std, viewport, () => active) : () => {};
  const cachedRect = () => ({ ...collapsed });
  new PointerEventForward(dispatcher, cachedRect).listen();
  new ClickController(dispatcher, cachedRect).listen();
  new DragController(dispatcher, cachedRect).listen();
  return {
    host, root, viewport, events, placed, textCreated, hitTests,
    expand() {
      // Native root requests resize, then native viewport observer invalidates
      // its dimensions, before the release's debounced resize has completed.
      viewport.onResize(); rect = { left: 133, top: 220, width: 1098 * scale, height: 663 * scale }; observers[0].callback();
    },
    expandBeforeObservers() { rect = { left: 133, top: 220, width: 1098 * scale, height: 663 * scale }; },
    collapseBeforeObservers() { rect = { ...collapsed }; },
    hide() { rect = { ...rect, width: 0, height: 0 }; },
    deliverObservers() { for(const observer of observers)if(!observer.disconnected)observer.callback(); },
    relocate(top) { rect = { ...rect, top }; },
    setActive(value) { active = value; },
    send(type, x, y, init = {}) {
      const event = new Pointer(type, { clientX: x, clientY: y, ...init });
      host.dispatchEvent(event);
      if (type !== "pointerdown") root.dispatchEvent(event);
    },
    releaseDocument(x,y) { root.dispatchEvent(new Pointer("pointerup",{clientX:x,clientY:y,buttons:0})); },
    dispose() { disposeNormalization(); disposals.reverse().forEach(fn => fn()); viewport.dispose(); },
  };
}

test("installed pointer controllers reproduce immediate expanded placement offset", () => {
  const f = fixture(false);
  try {
    f.expand(); f.viewport.setZoom(1, undefined, false, true);
    f.send("pointerdown", 283, 290); f.send("pointerup", 283, 290);
    assert.deepEqual(f.placed, [[-708, -2.5]]);
  } finally { f.dispose(); }
});

test("public placement click uses live expanded geometry and completes pending native resize", () => {
  const f = fixture();
  try {
    f.expand();
    f.send("pointerdown", 283, 290); f.send("pointerup", 283, 290);
    assert.deepEqual(f.placed, [[254, 77.5]]);
    assert.deepEqual([f.viewport.centerX, f.viewport.centerY], [653, 339]);
    assert.deepEqual(f.events.find(event => event.name === "click").point, { x: 150, y: 70 });
    assert.deepEqual([f.viewport.left, f.viewport.top], [133, 220]);
  } finally { f.dispose(); }
});

test("native forward and drag states share raw movement without rect-cache jumps", () => {
  const f = fixture();
  try {
    f.expand();
    f.send("pointerdown", 283, 290, { pressure: .8 });
    f.send("pointermove", 303, 305, { pressure: .7 });
    f.send("pointermove", 333, 330, { pressure: .6 });
    f.send("pointerup", 333, 330, { pressure: 0, buttons: 0 });
    const start = f.events.find(event => event.name === "dragStart"), end = f.events.find(event => event.name === "dragEnd");
    assert.deepEqual(start.point, { x: 150, y: 70 });
    assert.deepEqual(end.point, { x: 200, y: 110 });
    assert.deepEqual(end.start, { x: 150, y: 70 });
    assert.deepEqual({ width: end.point.x - start.point.x, height: end.point.y - start.point.y }, { width: 50, height: 40 });
    for (const name of ["pointerMove", "dragMove"]) assert.deepEqual(f.events.filter(event => event.name === name).map(event => event.delta), [{ x: 20, y: 15 }, { x: 30, y: 25 }]);
    assert.equal(start.pressure, .8); assert.equal(end.pressure, 0); assert.equal(end.button, 0);
  } finally { f.dispose(); }
});

test("host relocation preserves client deltas and updates native start coordinates", () => {
  const f = fixture();
  try {
    f.expand(); f.send("pointerdown", 283, 290); f.send("pointermove", 303, 305);
    f.relocate(173); f.send("pointermove", 333, 330); f.send("pointerup", 333, 330);
    const moved = f.events.filter(event => event.name === "dragMove").at(-1);
    assert.deepEqual(moved.delta, { x: 30, y: 25 });
    assert.deepEqual(moved.point, { x: 200, y: 157 });
    assert.deepEqual(moved.start, { x: 150, y: 117 });
    assert.deepEqual(moved.offset, { x: 133, y: 173 });
  } finally { f.dispose(); }
});

test("hidden session does not dispatch creation", () => {
  const f = fixture();
  try {
    f.setActive(false); f.expand(); f.send("pointerdown", 283, 290); f.send("pointerup", 283, 290);
    assert.deepEqual(f.placed, []);
    assert.deepEqual(f.events, []);
  } finally { f.dispose(); }
});

test("first placement before native observer delivery preserves camera, scale and world coordinates",()=>{
  const f=fixture();
  try {
    f.expandBeforeObservers();
    f.send("pointerdown",283,290);f.send("pointerup",283,290);
    assert.deepEqual(f.placed,[[254,77.5]]);
    assert.deepEqual([f.viewport.width,f.viewport.viewScale,f.viewport.centerX,f.viewport.centerY],[340,1,274,339]);
    f.deliverObservers();
    assert.deepEqual([f.viewport.width,f.viewport.viewScale,f.viewport.centerX,f.viewport.centerY],[1098,1,653,339]);
    assert.deepEqual(f.viewport.toModelCoordFromClientCoord([283,290]),[254,77.5]);
    assert.equal(f.viewport.zoom,1);
  } finally {f.dispose();}
});

test("observer delivery settles expansion before any pointer without changing the painted model origin",()=>{
  const f=fixture();
  try {
    const before=f.viewport.toModelCoord(150,70);
    f.expandBeforeObservers();f.deliverObservers();
    assert.deepEqual(f.viewport.toModelCoord(150,70),before);
    assert.deepEqual([f.viewport.centerX,f.viewport.centerY],[653,339]);
    f.send("pointerdown",283,290);f.send("pointerup",283,290);
    assert.deepEqual(f.placed,[before]);
  } finally {f.dispose();}
});

test("native rapid double-click hits the existing title before and after resize observers",()=>{
  for(const deliverFirst of [false,true]) {
    const f=fixture();
    try {
      f.expandBeforeObservers();if(deliverFirst)f.deliverObservers();
      for(let click=0;click<2;click++){f.send("pointerdown",283,290);f.send("pointerup",283,290);}
      assert.deepEqual(f.hitTests,[[254,77.5]]);
      assert.deepEqual(f.textCreated,[]);
      f.deliverObservers();
      assert.deepEqual(f.viewport.toModelCoordFromClientCoord([283,290]),[254,77.5]);
    } finally {f.dispose();}
  }
});

test("pending expansion retains native zoom and CSS host scaling",()=>{
  for(const [scale,zoom] of [[2,1],[1,1.5],[2,1.5]]) {
    const f=fixture(true,scale,zoom);
    try {
      const client=[133+150*scale,220+70*scale],expected=[104+150/zoom,7.5+70/zoom];
      f.expandBeforeObservers();f.send("pointerdown",...client);f.send("pointerup",...client);
      assert.equal(f.placed.length,1);expected.forEach((value,index)=>assert.ok(Math.abs(f.placed[0][index]-value)<1e-9));
      assert.equal(f.viewport.viewScale,scale);assert.equal(f.viewport.zoom,zoom);
      f.deliverObservers();
      const world=f.viewport.toModelCoordFromClientCoord(client);expected.forEach((value,index)=>assert.ok(Math.abs(world[index]-value)<1e-9));
      assert.equal(f.viewport.viewScale,scale);assert.equal(f.viewport.zoom,zoom);
      assert.ok(Math.abs(f.viewport.centerX-(104+1098*scale/(2*zoom)))<1e-9);
    } finally {f.dispose();}
  }
});

test("the first native drag keeps its world start and extent across observer delivery",()=>{
  const f=fixture();
  try {
    f.expandBeforeObservers();f.send("pointerdown",283,290);f.send("pointermove",303,305);
    f.deliverObservers();f.send("pointermove",333,330);f.send("pointerup",333,330);
    const start=f.events.find(event=>event.name==="dragStart"),end=f.events.find(event=>event.name==="dragEnd");
    assert.deepEqual(start.world,[254,77.5]);assert.deepEqual(end.world,[304,117.5]);
    assert.deepEqual(end.world.map((value,index)=>value-start.world[index]),[50,40]);
  } finally {f.dispose();}
});

test("a release after the host hides retains the last visible camera for restoration",()=>{
  const f=fixture();
  try {
    f.expandBeforeObservers();f.deliverObservers();
    f.send("pointerdown",283,290);f.send("pointermove",303,305);
    f.hide();f.releaseDocument(303,305);f.deliverObservers();
    f.collapseBeforeObservers();f.deliverObservers();
    assert.deepEqual([f.viewport.centerX,f.viewport.centerY,f.viewport.zoom],[274,339,1]);
    assert.deepEqual(f.viewport.toModelCoord(150,70),[254,77.5]);
  } finally {f.dispose();}
});
