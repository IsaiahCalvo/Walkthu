import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

// Execute the adapter's actual public routing closures without loading Lit or
// a browser. The fake native scope records arming and subsequent placement.
const source=await readFile(new URL("../src/index.ts",import.meta.url),"utf8");
const ast=ts.createSourceFile("index.ts",source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
const declarations=new Map(),functions=new Map();
function collect(node) {
  if(ts.isVariableDeclaration(node) && ts.isIdentifier(node.name))declarations.set(node.name.text,node.initializer);
  if(ts.isFunctionDeclaration(node) && node.name)functions.set(node.name.text,node);
  ts.forEachChild(node,collect);
}
collect(ast);
const extract=name=>ts.transpileModule(`const ${name}=${declarations.get(name).getText(ast)};`,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const extractFunction=name=>ts.transpileModule(functions.get(name).getText(ast),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const canvasSource=await readFile(new URL("../src/canvas-session.ts",import.meta.url),"utf8");
const canvasCode=ts.transpileModule(canvasSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {notesFlowWidth,notesPlacementBounds}=await import(`data:text/javascript;base64,${Buffer.from(canvasCode).toString("base64")}`);

function fixture(readOnly=false) {
  const created=[],armed=[],focused=[],selection=[],updated=[];
  let current="default";
  class DefaultTool {static toolName="default";}
  class NotesPlacementTool {static toolName="walkthru-place";}
  class ConnectorTool {static toolName="connector";}
  class BrushTool {static toolName="brush";}
  class HighlighterTool {static toolName="highlighter";}
  class ShapeTool {static toolName="shape";}
  class NotesShapeCreationTool {static toolName="walkthru-shape";}
  class NotesEraserTool {static toolName="walkthru-eraser";}
  class HTMLElement {}
  class Text {constructor(value=""){this.value=value;}toString(){return this.value;}}
  class TableDataManager {addNColumn(count){this.columns=count;}addNRow(count){this.rows=count;}}
  const store={root:{id:"root"},captureSync(){},transact(fn){fn();},addBlock(flavour,props,parent){const id=`block-${created.length}`;created.push({id,flavour,props,parent});return id;},getBlock(id){return {model:{id}};}};
  const std={event:{active:true},selection:{clear(){selection.push("clear");},create(_kind,value){return value;},setGroup(_group,value){selection.push(value);}},command:{exec:()=>[true,{textStyle:{}}],chain:()=>({})}};
  const gfx={tool:{currentToolName$:{peek:()=>current},setTool(Tool,options){current=Tool.toolName;gfx.selection.firstElement=undefined;gfx.selection.selectedElements=[];armed.push({name:current,options});}},selection:{editing:false,selectedElements:[]},viewport:{zoom:1},updateElement(element,patch){updated.push({id:element.id,patch});Object.assign(element,patch);}};
  const entry={store,nativeRevision:0};
  const build=new Function("deps",`
    const {entry,std,gfx,host,DefaultTool,NotesPlacementTool,ConnectorTool,BrushTool,HighlighterTool,ShapeTool,NotesShapeCreationTool,NotesEraserTool,HTMLElement,Text,TableDataManager,notesFlowWidth,notesPlacementBounds,selection,focused}=deps;
    const options={readOnly:deps.readOnly};let disposed=false,active=true,input=false,tool="select",subTool=null,settingTool=false,pendingFocus=null,focusSequence=0,inputRevision;
    const readonlyRoot={getSelection:()=>null},rememberWritingSelection=()=>{},cancelGesture=()=>{};
    const mode="canvas",selectedTable=()=>null,textKind=()=>undefined,notesSelectedCallout=()=>null;
    const selectedTextModels=()=>[],selectedTextObject=()=>undefined,notesModelAlignment=()=>"left",notesViewportOrigin=()=>[0,0];
    const refreshNotesTextSelection=()=>false,captureNotesEditSelection=()=>undefined,restoreEditing=()=>false;
    const selectionKind=()=>gfx.selection.selectedElements.length ? ["brush","highlighter"].includes(gfx.selection.selectedElements[0].type) ? "ink" : "shape" : "none";
    ${extract("DEFAULT_STYLE")}
    let style={...DEFAULT_STYLE},arrowStyle={arrowhead:style.arrowhead,arrowEnds:style.arrowEnds};
    const getGfx=()=>gfx,activate=()=>{entry.activeStyle={...style};},state=()=>deriveStyle(),mark=()=>{};
    const getTextStyle="text-style",isFormatSupported=()=>({run:()=>[false]});
    const paint=value=>({color:value ?? DEFAULT_STYLE.color,opacity:1});
    const PointStyle={None:"none",Arrow:"arrow",Triangle:"triangle"},ConnectorMode={Straight:"straight"};
    const ShapeType={Rect:"rect",Ellipse:"ellipse"};
    const enterEditing=id=>selection.push({editing:id});
    const focusTable=id=>focused.push(id),focusBlock=id=>focused.push(id);
    const focusPrimary=()=>{tool="text";subTool="body";focused.push("primary");},execute=()=>false;
    const NoteDisplayMode={EdgelessOnly:"edgeless"},StrokeStyle={None:"none",Solid:"solid",Dash:"dash"},TableSelection=class {};
    ${extractFunction("rgba")}
    ${extractFunction("notesNativeInputChanged")}
    ${extractFunction("surfaceStyle")}
    ${extract("CAPABILITIES")}
    ${extract("selectedPrimitiveTool")}
    ${extract("deriveStyle")}
    ${extract("getState")}
    ${extract("armPlacement")}
    ${extract("leaveTextEditing")}
    ${extract("setTool")}
    ${extract("setStyle")}
    return {setTool,setStyle,select:element=>{gfx.selection.firstElement=element;gfx.selection.selectedElements=[element];deriveStyle();},getState};
  `);
  return {...build({entry,std,gfx,host:{clientWidth:340,contains:()=>false},DefaultTool,NotesPlacementTool,ConnectorTool,BrushTool,HighlighterTool,ShapeTool,NotesShapeCreationTool,NotesEraserTool,HTMLElement,Text,TableDataManager,notesFlowWidth,notesPlacementBounds,selection,focused,readOnly}),created,armed,selection,focused,updated,get selectedElements(){return gfx.selection.selectedElements;},get activeStyle(){return entry.activeStyle;}};
}

test("public Place table choice arms without changing content, then creates at the clicked world point",()=>{
  const editor=fixture();editor.setTool("table","inline");
  assert.equal(editor.created.length,0);
  assert.equal(editor.armed.at(-1).name,"walkthru-place");
  editor.armed.at(-1).options.place(-250,420);
  assert.equal(editor.created.length,2);
  assert.equal(editor.created[0].flavour,"affine:note");
  assert.deepEqual(JSON.parse(editor.created[0].props.xywh),[0,420,292,220]);
  assert.equal(editor.created[1].flavour,"affine:table");
  assert.equal(editor.created[1].parent,editor.created[0].id);
  assert.deepEqual(editor.focused,[editor.created[1].id]);
});

test("opening the Table parent keeps the editing selection and does not arm placement",()=>{
  const editor=fixture();editor.setTool("table");
  assert.equal(editor.created.length,0);assert.equal(editor.armed.length,0);assert.equal(editor.selection.length,0);
});

test("successful Text box and Table placement returns logical idle while focusing the new content and exposing the next selected shape",()=>{
  for(const [parent,child] of [["text","text-box"],["table","inline"]]) {
    const editor=fixture();editor.setTool(parent,child);editor.armed.at(-1).options.place(80,260);
    assert.equal(editor.armed.at(-1).name,"default");assert.equal(editor.getState().tool,"select");assert.equal(editor.getState().subTool,null);
    assert.deepEqual(editor.focused,[editor.created[1].id]);assert.ok(editor.selection.some(value=>value?.editing === editor.created[0].id));
    const shape={id:"existing",type:"shape",shapeType:"rect",strokeColor:"#d8eee0",strokeWidth:2,isLocked:()=>false};editor.select(shape);
    assert.equal(editor.getState().tool,"select");assert.equal(editor.getState().contextTool,"shapes");assert.equal(editor.getState().selectedSubTool,"rectangle");
    editor.setStyle({width:5});assert.deepEqual(editor.updated.map(value=>value.id),["existing"]);assert.equal(editor.created.length,2);
  }
});

test("a readonly session cannot arm or create a table through the public tool route",()=>{
  const editor=fixture(true);editor.setTool("table","inline");
  assert.equal(editor.created.length,0);assert.equal(editor.armed.length,0);
});

test("the primary Text action enters flowing writing directly without arming a placement tool",()=>{
  const editor=fixture();editor.setTool("text");
  assert.deepEqual(editor.focused,["primary"]);assert.equal(editor.armed.length,0);assert.equal(editor.created.length,0);
  assert.equal(editor.getState().tool,"text");assert.equal(editor.getState().subTool,"body");
});

test("selected shape and ink settings project their own context while Select remains the active tool",()=>{
  const editor=fixture();editor.select({type:"shape",shapeType:"ellipse",strokeColor:"#3b82f6",strokeWidth:5});
  assert.equal(editor.getState().tool,"select");assert.equal(editor.getState().contextTool,"shapes");assert.equal(editor.getState().selectedSubTool,"ellipse");assert.equal(editor.getState().style.width,5);
  editor.select({type:"highlighter",color:"#75ddb7",lineWidth:16});
  assert.equal(editor.getState().contextTool,"draw");assert.equal(editor.getState().selectedSubTool,"highlighter");assert.equal(editor.getState().style.width,16);
});

test("readonly command capabilities disable paragraph alignment and explicit text editing",()=>{
  const editor=fixture(true);
  for(const command of ["align-left","align-center","align-right","edit-text"])assert.equal(editor.getState().capabilities.commands[command],false);
});

test("selecting Line then choosing Arrow restores visible arrowheads for new creation",()=>{
  const editor=fixture();editor.select({type:"connector",stroke:"#d8eee0",frontEndpointStyle:"none",rearEndpointStyle:"none"});
  assert.equal(editor.getState().style.arrowEnds,"none");
  editor.setTool("shapes","arrow");
  assert.equal(editor.armed.at(-1).name,"walkthru-shape");
  assert.equal(editor.activeStyle.arrowhead,"open");assert.equal(editor.activeStyle.arrowEnds,"end");
});

test("explicit arrow creation preferences survive selecting a headless line",()=>{
  const editor=fixture();editor.setStyle({arrowhead:"solid",arrowEnds:"both"});
  editor.select({type:"connector",frontEndpointStyle:"none",rearEndpointStyle:"none"});
  editor.setTool("shapes","arrow");
  assert.equal(editor.activeStyle.arrowhead,"solid");assert.equal(editor.activeStyle.arrowEnds,"both");
});

test("an empty native text-style result does not reset drawing creation color",()=>{
  const editor=fixture();editor.setTool("draw","pen");editor.setStyle({color:"#3b82f6"});
  assert.equal(editor.getState().style.color,"#3b82f6");assert.equal(editor.activeStyle.color,"#3b82f6");
});

test("Shapes parent retains each selected primitive and edits its native surface properties",()=>{
  for(const [element,child] of [
    [{id:"rectangle",type:"shape",shapeType:"rect",strokeColor:"#d8eee0",strokeWidth:2,fillColor:"#506c5a"},"rectangle"],
    [{id:"ellipse",type:"shape",shapeType:"ellipse",strokeColor:"#d8eee0",strokeWidth:2},"ellipse"],
    [{id:"line",type:"connector",stroke:"#d8eee0",frontEndpointStyle:"none",rearEndpointStyle:"none"},"line"],
    [{id:"arrow",type:"connector",stroke:"#d8eee0",frontEndpointStyle:"none",rearEndpointStyle:"arrow"},"arrow"],
  ]) {
    const editor=fixture();element.isLocked=()=>false;editor.select(element);editor.setTool("shapes");
    assert.equal(editor.getState().subTool,child);assert.deepEqual(editor.selectedElements,[element]);
    assert.equal(editor.armed.length,0);assert.equal(editor.created.length,0);
    editor.setStyle({color:"#3b82f6",width:5});
    assert.equal(editor.updated.length,1);assert.equal(editor.updated[0].id,element.id);
    assert.equal(editor.updated[0].patch.strokeWidth,5);
    assert.equal(editor.updated[0].patch[element.type === "shape" ? "strokeColor" : "stroke"],"rgba(59,130,246,1)");
    assert.equal(editor.armed.length,0);assert.deepEqual(editor.selectedElements,[element]);
  }
});

test("Draw parent retains Pen/Highlighter selection and changes the existing native ink",()=>{
  for(const [type,child] of [["brush","pen"],["highlighter","highlighter"]]) {
    const editor=fixture(),element={id:type,type,color:"#d8eee0",lineWidth:16,isLocked:()=>false};
    editor.select(element);editor.setTool("draw");
    assert.equal(editor.getState().subTool,child);assert.equal(editor.armed.length,0);
    editor.setStyle({color:"#3b82f6",width:7});
    assert.deepEqual(editor.updated,[{id:type,patch:{color:"rgba(59,130,246,1)",lineWidth:7}}]);
    assert.deepEqual(editor.selectedElements,[element]);assert.equal(editor.created.length,0);
  }
});

test("explicit primitive children arm creation and clear the previous native selection",()=>{
  for(const [parent,child,native] of [["shapes","rectangle","walkthru-shape"],["shapes","ellipse","walkthru-shape"],["shapes","line","walkthru-shape"],["draw","pen","brush"],["draw","highlighter","highlighter"]]) {
    const editor=fixture();editor.select({id:"existing",type:parent === "draw" ? "brush" : "shape",shapeType:"rect",isLocked:()=>false});
    editor.setTool(parent);assert.equal(editor.armed.length,0);
    editor.setTool(parent,child);assert.equal(editor.armed.at(-1).name,native);
    assert.deepEqual(editor.selectedElements,[]);assert.equal(editor.created.length,0);
  }
});

test("readonly sessions cannot open primitive formatting parents or change selected ink",()=>{
  const editor=fixture(true),element={id:"ink",type:"brush",color:"#d8eee0",isLocked:()=>false};
  editor.select(element);editor.setTool("draw");editor.setStyle({color:"#3b82f6"});
  assert.equal(editor.getState().tool,"select");assert.equal(editor.updated.length,0);assert.equal(editor.armed.length,0);
  assert.deepEqual(editor.selectedElements,[element]);
});

test("opened parent reflects a subsequently selected compatible native object",()=>{
  const editor=fixture();editor.select({type:"shape",shapeType:"rect"});editor.setTool("shapes");
  assert.equal(editor.getState().subTool,"rectangle");
  editor.select({type:"connector",frontEndpointStyle:"none",rearEndpointStyle:"arrow"});
  assert.equal(editor.getState().subTool,"arrow");
  editor.select({type:"brush",color:"#d8eee0"});
  assert.equal(editor.getState().subTool,null);
  assert.equal(editor.armed.length,0);
});

test("clicking the same armed creation child returns to idle without creating content",()=>{
  for(const [parent,child] of [["shapes","rectangle"],["shapes","ellipse"],["shapes","line"],["shapes","arrow"],["draw","pen"],["draw","highlighter"],["draw","eraser"],["text","text-box"],["table","inline"]]) {
    const editor=fixture();editor.setTool(parent,child);assert.notEqual(editor.armed.at(-1).name,"default");
    editor.setTool(parent,child);assert.equal(editor.armed.at(-1).name,"default");
    assert.equal(editor.getState().tool,"select");assert.equal(editor.getState().subTool,null);
    assert.equal(editor.created.length,0);assert.equal(editor.updated.length,0);
  }
});

test("a matching selected-object setting does not count as an armed creation tool",()=>{
  const editor=fixture();editor.select({id:"existing",type:"shape",shapeType:"rect",isLocked:()=>false});editor.setTool("shapes");
  assert.equal(editor.getState().subTool,"rectangle");editor.setTool("shapes","rectangle");
  assert.equal(editor.armed.at(-1).name,"walkthru-shape");assert.equal(editor.getState().tool,"shapes");assert.equal(editor.created.length,0);
});

test("reclicking an armed Shapes or Draw parent disarms creation while an object-context parent stays open",()=>{
  for(const [parent,child] of [["shapes","rectangle"],["draw","pen"]]) {
    const editor=fixture();editor.setTool(parent,child);editor.setTool(parent);
    assert.equal(editor.armed.at(-1).name,"default");assert.equal(editor.getState().tool,"select");assert.equal(editor.getState().subTool,null);
    assert.equal(editor.created.length,0);assert.equal(editor.updated.length,0);
  }
  const editor=fixture();editor.select({id:"existing",type:"shape",shapeType:"ellipse"});editor.setTool("shapes");editor.setTool("shapes");
  assert.equal(editor.getState().tool,"shapes");assert.equal(editor.getState().subTool,"ellipse");assert.equal(editor.armed.length,0);assert.equal(editor.selectedElements.length,1);
});

test("logical Pan keeps the native default tool for object selection and movement",()=>{
  const editor=fixture();editor.setTool("pan");assert.equal(editor.getState().tool,"pan");assert.equal(editor.armed.at(-1).name,"default");
  assert.equal(editor.created.length,0);assert.equal(editor.updated.length,0);
});
