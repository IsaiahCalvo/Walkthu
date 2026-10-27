import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source=await readFile(new URL("../src/canvas-session.ts",import.meta.url),"utf8");
const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {notesFlowWidth,notesInitialViewport,notesPlacementBounds,notesViewport,rememberNotesViewport,notesCanvasOrigin,clampNotesViewport,notesHomeViewport,notesFitWidthViewport,readNotesCanvasOrigin,resolveNotesCanvasOrigin,withNotesCanvasOrigin}=await import(`data:text/javascript;base64,${Buffer.from(output).toString("base64")}`);

test("rail flow stays readable at 100 percent and expanded flow has a bounded line length",()=>{
  for(const width of [320,340,390])assert.ok(notesFlowWidth(width)>=240 && notesFlowWidth(width)<=width-48);
  assert.equal(notesFlowWidth(1200),480);
  const viewport=notesInitialViewport([32,32,292,160],340,600);
  assert.equal(viewport.zoom,1);
  assert.equal(viewport.center[0]-340/2,0);
  assert.equal(viewport.center[1]-600/2,0);
});

test("viewport survives new views while document and readonly sessions remain isolated",()=>{
  const source={zoom:1.6,center:[-720,330]};
  rememberNotesViewport("editable:a",source);
  source.center[0]=999;
  const restored=notesViewport("editable:a");
  assert.deepEqual(restored,{zoom:1.6,center:[-720,330]});
  restored.center[1]=999;
  assert.deepEqual(notesViewport("editable:a"),{zoom:1.6,center:[-720,330]});
  assert.equal(notesViewport("editable:b"),undefined);
  assert.equal(notesViewport("readonly:a"),undefined);
});

test("invalid viewport updates cannot replace the last valid view",()=>{
  rememberNotesViewport("stable",{zoom:1,center:[0,0]});
  for(const viewport of [{zoom:NaN,center:[0,0]},{zoom:5,center:[0,0]},{zoom:.01,center:[0,0]},{zoom:1,center:[Infinity,0]}])rememberNotesViewport("stable",viewport);
  assert.deepEqual(notesViewport("stable"),{zoom:1,center:[0,0]});
});

test("click placement stays in the displayed quadrant and rejects unsavable geometry",()=>{
  assert.deepEqual(notesPlacementBounds(-1000,-250,292,220),[0,0,292,220]);
  assert.deepEqual(notesPlacementBounds(0,0,240,160),[0,0,240,160]);
  assert.deepEqual(notesPlacementBounds(-1000,-250,292,220,[-1100,-300]),[-1000,-250,292,220]);
  for(const bounds of [[NaN,0,240,160],[0,Infinity,240,160],[10_000_001,0,240,160],[0,0,-1,160]])assert.equal(notesPlacementBounds(...bounds),null);
});

test("camera boundary uses the visible top-left at each zoom and viewport size",()=>{
  for(const zoom of [.1,.5,1,2,4])for(const [width,height] of [[340,600],[1200,800],[0,0]]) {
    const bounded=clampNotesViewport({zoom,center:[-500,-200]},width,height);
    assert.equal(bounded.center[0]-width/(2*zoom),0);
    assert.equal(bounded.center[1]-height/(2*zoom),0);
    const moved=clampNotesViewport({zoom,center:[6000,8000]},width,height);
    assert.ok(moved.center[0]-width/(2*zoom)>=0);
    assert.ok(moved.center[1]-height/(2*zoom)>=0);
    assert.deepEqual(clampNotesViewport(bounded,width,height),bounded);
  }
});

test("legacy negative geometry gets a display offset without changing its bounds",()=>{
  const original=[-800,-300,1100,900],before=[...original],origin=notesCanvasOrigin(original);
  assert.deepEqual(origin,[-832,-332]);assert.deepEqual(original,before);
  const home=notesHomeViewport(340,600,1,origin);
  assert.equal(home.center[0]-170,origin[0]);assert.equal(home.center[1]-300,origin[1]);
  assert.deepEqual(notesCanvasOrigin([32,32,292,160]),[0,0]);
  assert.deepEqual(notesCanvasOrigin([-10_000_000,-10_000_000,10,10]),[-10_000_000,-10_000_000]);
});

test("a persisted legacy corner survives moving or deleting its extrema and reload",()=>{
  const saved=resolveNotesCanvasOrigin([-800,-300,1100,900]);
  assert.deepEqual(saved,[-832,-332]);
  assert.deepEqual(resolveNotesCanvasOrigin([32,32,480,160],saved),saved);
  assert.deepEqual(resolveNotesCanvasOrigin(undefined,saved),saved);
  assert.deepEqual(resolveNotesCanvasOrigin([0,0,10,10],JSON.parse(JSON.stringify(saved))),saved);
  assert.deepEqual(resolveNotesCanvasOrigin([-1200,32,200,160],saved),[-1232,-332]);
});

test("origin metadata is a bounded non-positive tuple and the schema default writes nothing",()=>{
  const origin=[-832,0],read=readNotesCanvasOrigin(origin);origin[0]=-1;
  assert.deepEqual(read,[-832,0]);
  for(const value of [null,"[-10,0]",[],[-1],[-1,0,0],[1,0],[-10_000_001,0],[NaN,0],[0,Infinity],[-1,"0"]])assert.equal(readNotesCanvasOrigin(value),undefined);
  const props=()=>({title:"unchanged"}),schema={model:{flavour:"affine:page",version:2,props,toModel:()=>({})}};
  const extended=withNotesCanvasOrigin(schema);
  assert.equal(extended.model.version,2);assert.equal(extended.model.toModel,schema.model.toModel);
  assert.deepEqual(extended.model.props({}),{title:"unchanged",canvasOrigin:undefined});
  assert.equal(schema.model.props,props);assert.deepEqual(schema.model.props({}),{title:"unchanged"});
});

test("fit width keeps long notes readable and starts at their first writing area",()=>{
  const short=notesFitWidthViewport([32,32,480,160],340,600);
  const long=notesFitWidthViewport([32,32,480,100_000],340,600);
  assert.deepEqual(long,short);assert.ok(long.zoom>=.5&&long.zoom<=1);
  assert.equal(long.center[1]-600/(2*long.zoom),0);
  const expanded=notesFitWidthViewport([32,32,480,100_000],1200,800);
  assert.equal(expanded.zoom,1);assert.equal(expanded.center[0]-600,0);
  assert.deepEqual(notesHomeViewport(340,600,2),{zoom:2,center:[85,150]});
});

test("invalid and extreme camera inputs remain finite and inside coordinate limits",()=>{
  const result=clampNotesViewport({zoom:NaN,center:[Infinity,-Infinity]},NaN,Infinity);
  assert.deepEqual(result,{zoom:1,center:[0,0]});
  const far=clampNotesViewport({zoom:.1,center:[1e30,1e30]},340,600);
  assert.equal(far.center[0]-1700,10_000_000);assert.equal(far.center[1]-3000,10_000_000);
});
