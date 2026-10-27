import { BlockStdScope, StdIdentifier, TextSelection, type BlockComponent } from "@blocksuite/std";
import { GfxController, InteractivityIdentifier, SurfaceMiddlewareBuilder, type SurfaceMiddleware, type GfxPrimitiveElementModel } from "@blocksuite/std/gfx";
import { Text, type BlockModel, type Store } from "@blocksuite/store";
import { DefaultTool } from "@blocksuite/affine/blocks/surface";
import { FrameOverlay } from "@blocksuite/affine/blocks/frame";
import { TableDataManager, TableSelection } from "@blocksuite/affine/blocks/table";
import { addParagraphCommand } from "@blocksuite/affine/blocks/paragraph";
import { splitListCommand } from "@blocksuite/affine/blocks/list";
import { TableBlockModel, NoteBlockModel, ParagraphBlockModel, ListBlockModel, ColorScheme, ConnectorMode, NoteDisplayMode, PointStyle, ShapeType, StrokeStyle, resolveColor } from "@blocksuite/affine/model";
import { BrushTool, HighlighterTool } from "@blocksuite/affine/gfx/brush";
import { asyncGetRichText, focusTextModel, getRichTextByModel, RichText } from "@blocksuite/affine/rich-text";
import { getSelectedModelsCommand, getTextSelectionCommand, getBlockSelectionsCommand } from "@blocksuite/affine/shared/commands";
import { toggleTextStyleCommand, getTextStyle, isFormatSupported, formatTextCommand, formatBlockCommand, formatNativeCommand } from "@blocksuite/affine/inlines/preset";
import { DocModeExtension, DocModeService, EditPropsStore, ThemeExtensionIdentifier, FeatureFlagService } from "@blocksuite/affine/shared/services";
import { baseTheme, darkTheme, themeToVar } from "@toeverything/theme";
import { effect, signal, untracked } from "@preact/signals-core";
import { parseNotesDocument, serializeNotesDocument, notesBlockSnapshotSummary } from "@walkthrough/shared";
import * as Y from "yjs";
import type { Subscription } from "rxjs";
import type { NotesCapabilities, NotesCommand, NotesCommandArgs, NotesEngineFactory, NotesEngineOptions, NotesEngineSession, NotesEngineState, NotesMode, NotesSelectionKind, NotesStyle, NotesSubTool, NotesTool } from "./types";
import { NotesWorkspace, type NotesDoc } from "./workspace";
import { storeExtensions, viewExtensions, notesInlineManagerExtension } from "./extensions";
import { canImportLegacy, importLegacy, UnsupportedLegacyError } from "./legacy";
import { NotesEraserTool, finishNotesErasing } from "./eraser";
import { notesInkPreviewRendererExtension } from "./ink-preview-renderer";
import { validateNativeDocument } from "./validate";
import { tableTabTarget } from "./table-navigation";
import { guardReadonlyInput, guardNotesMediaKeyboard, isNotesMediaKeyboard } from "./readonly-input";
import { installPointerCancelCompatibility } from "./pointer-cancel";
import { installNotesTouchNavigation } from "./touch-navigation";
import { NotesPlacementTool } from "./placement-tool";
import { notesFlowWidth, notesInitialViewport, notesPlacementBounds, notesViewport, rememberNotesViewport, clampNotesViewport, notesHomeViewport, notesFitWidthViewport } from "./canvas-session";
import { NotesCanvasViewportExtension, NotesCanvasMovementExtension, initializeNotesCanvasOrigin, notesViewportOrigin, installNotesCreationBoundary, persistNotesCanvasOrigin } from "./quadrant-boundary";
import { clampNotesSurfaceProps } from "./quadrant-geometry";
import { installChecklistAccessibility } from "./checklist-accessibility";
import { refreshNotesTextSelection } from "./text-selection";
import { installPointerCoordinateNormalization } from "./pointer-coordinates";
import { disableNotesConnectionControls } from "./selection-controls";
import { revealNotesPrimaryText } from "./primary-focus";
import { createNotesStatePublisher } from "./state-publisher";
import { installNotesLifecycleFlush } from "./lifecycle-flush";
import { installNotesParagraphAlignment, notesAlignment, notesModelAlignment } from "./paragraph-alignment";
import { captureNotesEditSelection, remapNotesEditSelection, restoreNotesEditSelection, notesSelectionOwner, revealNotesEditingCaret, installNotesCaretVisibility, type NotesEditSelection } from "./edit-selection";
import { notesTableRangeExtension } from "./table-range-guard";
import { notesTextConversionTarget } from "./text-conversion";
import { installNotesIdleNavigation, cancelNotesIdleNavigation } from "./idle-navigation";
import { installNotesConnectorControls, installNotesConnectorCancellation, cancelNotesConnectorControls } from "./curve-controls";
import { NotesShapeCreationTool, cancelNotesShapeCreation } from "./shape-creation";
import { NotesCalloutCreationTool, cancelNotesCalloutCreation } from "./callout-creation";
import { installNotesCalloutControls, cancelNotesCalloutControls } from "./callout-controls";
import { notesCalloutRendererExtension } from "./callout-renderer";
import { notesCalloutFor, notesSelectedCallout, refreshNotesCallout, deleteNotesCallout, installNotesCalloutIndex } from "./callout-model";
import { insertNotesMedia, isNotesMediaReference } from "./media";
import "./style.css";

export type * from "./types";
export { canImportLegacy, UnsupportedLegacyError } from "./legacy";

const DEFAULT_STYLE: NotesStyle = { color: "#d8eee0", width: 2, opacity: 1, fillColor: "#506c5a", fillOpacity: .35, lineStyle: "solid", arrowhead: "open", arrowEnds: "end", eraserMode: "partial", eraserSize: 24, bold: false, italic: false, underline: false, strike: false, alignment: "left" };
const CAPABILITIES: NotesCapabilities = {
  tools: { select:true, pan:true, text:true, table:true, shapes:true, draw:true, inline:true, "text-box":true, callout:true, body:true, title:true, lists:true, bullet:true, number:true, check:true, rectangle:true, ellipse:true, line:true, arrow:true, polygon:false, polyline:false, pen:true, highlighter:true, eraser:true },
  commands: { "insert-body":true, "insert-title":true, "insert-inline":true, "insert-text-box":true, "insert-callout":true, "edit-text":true, "list-bullet":true, "list-number":true, "list-check":true, bold:true, italic:true, underline:true, strike:true, "align-left":true, "align-center":true, "align-right":true, "table-insert":true, "table-row-above":true, "table-row-below":true, "table-column-left":true, "table-column-right":true, "table-delete-row":true, "table-delete-column":true, "table-delete":true, "table-column-width":true, "table-merge":false, "table-split":false, "delete-selection":true },
  styles: { color:true, width:true, opacity:true, fillColor:true, fillOpacity:true, lineStyle:true, arrowhead:true, arrowEnds:true, eraserMode:true, eraserSize:true, bold:true, italic:true, underline:true, strike:true, alignment:true }, partialErase:true, media:true,
};
type Entry = { workspace: NotesWorkspace; doc: NotesDoc; store: Store; refs: number; expiry?: ReturnType<typeof setTimeout>; legacy?: string; changed: boolean; nativeRevision: number; cachedSnapshot?: string; activeStyle: NotesStyle; activeSubTool: NotesSubTool|null; listeners:Set<() => void>; unlisten:() => void };
function notesNativeInputChanged(input: boolean, changed: boolean, revision: number, inputRevision: number | undefined): boolean {
  return input && changed && inputRevision !== undefined && revision > inputRevision;
}
const registry = new Map<string, Entry>();
function encode(update: Uint8Array) { let raw = ""; for (const byte of update) raw += String.fromCharCode(byte); return btoa(raw); }
function decode(update: string) { const raw = atob(update); return Uint8Array.from(raw, c => c.charCodeAt(0)); }
function validateSnapshot(content: string) {
  const parsed = parseNotesDocument(content);
  if (parsed.kind === "invalid" || parsed.kind === "unsupported") throw new Error("This Notes document is invalid or uses an unsupported version.");
  if (parsed.kind === "legacy" && !canImportLegacy(content)) throw new UnsupportedLegacyError();
  const update = parsed.kind === "canvas" ? decode(parsed.document.update) : undefined;
  if (update) {
    const check = new Y.Doc();
    try {
      Y.applyUpdate(check, update);
      validateNativeDocument(check);
    } finally { check.destroy(); }
  }
  return { parsed, update };
}
function snapshot(entry: Entry) {
  if (entry.cachedSnapshot !== undefined) return entry.cachedSnapshot;
  const normalized=new Y.Doc({gc:false});normalized.getMap("blocks");
  try {
    // Undo/redo can leave live structs split by transient redone pointers. Use
    // the save validator's fresh-document encoding without changing live history
    // or discarding any retained content that validation must still inspect.
    Y.applyUpdate(normalized,Y.encodeStateAsUpdate(entry.doc.spaceDoc));
    entry.cachedSnapshot = serializeNotesDocument({ type:"walkthru-notes", version:1, engine:"blocksuite", engineVersion:"0.22.4", update:encode(Y.encodeStateAsUpdate(normalized)), summary:notesBlockSnapshotSummary(entry.doc.yBlocks.toJSON()), ...(entry.legacy !== undefined ? { legacyContent:entry.legacy } : {}) });
  } finally {normalized.destroy();}
  return entry.cachedSnapshot;
}
function newEntry(id: string, validated: ReturnType<typeof validateSnapshot>, readOnly: boolean, hostWidth: number): Entry {
  const { parsed, update } = validated;
  const workspace = new NotesWorkspace(id, storeExtensions);
  const doc = workspace.createDoc(id); doc.load();
  if (update) Y.applyUpdate(doc.spaceDoc, update);
  // Initialize through the writable native store even for a read-only empty view.
  const editable = doc.getStore(); editable.load();
  if (!editable.root) {
    const root = editable.addBlock("affine:page", { title:new Text() });
    editable.addBlock("affine:surface", {}, root);
    const note = editable.addBlock("affine:note", { xywh:JSON.stringify([32,32,notesFlowWidth(hostWidth),160]), background:"transparent", edgeless:{style:{borderRadius:0,borderSize:0,borderStyle:StrokeStyle.None,shadowType:""}} }, root);
    if (parsed.kind === "legacy") importLegacy(editable,note,parsed.content);
    if (!editable.getBlock(note)?.model.children.length) editable.addBlock("affine:paragraph", { text:new Text() }, note);
  }
  editable.get(FeatureFlagService).setFlag("enable_ai_onboarding",false);
  editable.get(FeatureFlagService).setFlag("enable_ai_chat_block",false);
  editable.get(FeatureFlagService).setFlag("enable_edgeless_text",true);
  editable.resetHistory();
  const store = readOnly ? doc.getStore({ readonly:true }) : editable;
  if (readOnly) store.load();
  const entry: Entry = {workspace,doc,store,refs:0, changed:false, nativeRevision:0, activeStyle:{...DEFAULT_STYLE}, activeSubTool:null, listeners:new Set(), legacy: parsed.kind === "legacy" ? parsed.content : parsed.kind === "canvas" ? parsed.document.legacyContent : undefined, unlisten:()=>{}};
  // External updates and history changes invalidate bytes before any view reads them.
  const updated = () => { entry.cachedSnapshot = undefined; entry.changed = true; entry.nativeRevision++; for (const listener of entry.listeners) listener(); };
  doc.spaceDoc.on("update",updated); entry.unlisten = () => doc.spaceDoc.off("update",updated);
  return entry;
}
function destroyEntry(id: string, entry: Entry) { if (entry.expiry) clearTimeout(entry.expiry); entry.unlisten(); entry.workspace.dispose(); if (registry.get(id) === entry) registry.delete(id); }
function acquire(id: string, validated: ReturnType<typeof validateSnapshot>, readOnly: boolean, hostWidth: number) {
  const key = `${readOnly ? "readonly" : "editable"}:${id}`;
  let entry = registry.get(key);
  if (!entry) {
    if (registry.size >= 16) for (const [key,cached] of registry) if (!cached.refs) { destroyEntry(key,cached); break; }
    if (registry.size >= 16) throw new Error("Too many Notes editors are open.");
    entry = newEntry(id,validated,readOnly,hostWidth); registry.set(key,entry);
  }
  if (entry.expiry) { clearTimeout(entry.expiry); entry.expiry = undefined; }
  entry.refs++; return entry;
}
function release(id: string, entry: Entry) { entry.refs--; if (!entry.refs) entry.expiry = setTimeout(() => destroyEntry(`${entry.store.readonly ? "readonly" : "editable"}:${id}`,entry),30_000); }
function rgba(color: string, opacity: number) {
  const match = /^#([\da-f]{6})$/i.exec(color);
  if (!match) return color;
  const n = parseInt(match[1],16); return `rgba(${n>>16},${n>>8&255},${n&255},${opacity})`;
}
function paint(value: unknown) {
  const resolved = resolveColor(value as Parameters<typeof resolveColor>[0],ColorScheme.Dark);
  const rgbaMatch = /^rgba?\(\s*([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/i.exec(resolved);
  if (rgbaMatch) return {color:`#${rgbaMatch.slice(1,4).map(n => Math.round(Number(n)).toString(16).padStart(2,"0")).join("")}`,opacity:rgbaMatch[4] === undefined ? 1 : Number(rgbaMatch[4])};
  const hex = /^#([\da-f]{6})([\da-f]{2})?$/i.exec(resolved);
  if (hex) return {color:`#${hex[1]}`,opacity:hex[2] ? parseInt(hex[2],16)/255 : 1};
  return {color:DEFAULT_STYLE.color,opacity:1};
}
function surfaceStyle(type: string, style: NotesStyle) {
  const stroke = rgba(style.color,style.opacity), fill = rgba(style.fillColor,style.fillOpacity);
  if (type === "shape") return {strokeColor:stroke,strokeWidth:style.width,strokeStyle:style.lineStyle === "dash" ? StrokeStyle.Dash : StrokeStyle.Solid,fillColor:fill,filled:style.fillOpacity > 0};
  if (type === "connector") {
    const head = style.arrowhead === "solid" ? PointStyle.Triangle : style.arrowhead === "open" ? PointStyle.Arrow : PointStyle.None;
    return {stroke,strokeWidth:style.width,strokeStyle:style.lineStyle === "dash" ? StrokeStyle.Dash : StrokeStyle.Solid,frontEndpointStyle:style.arrowEnds === "both" ? head : PointStyle.None,rearEndpointStyle:style.arrowEnds === "none" ? PointStyle.None : head};
  }
  if (type === "brush" || type === "highlighter") return {color:stroke,lineWidth:style.width};
  if (type === "text") return {color:stroke};
  return {};
}
// Native viewport preferences are session state, never global/localStorage state.
class SessionEditProps extends EditPropsStore {
  override getStorage<K extends Parameters<EditPropsStore["getStorage"]>[0]>(_key: K) { return null; }
  override setStorage(_key: Parameters<EditPropsStore["setStorage"]>[0], _value: Parameters<EditPropsStore["setStorage"]>[1]) {}
}

function installNotesMiddleNavigationGuard(host:HTMLElement,canRun:()=>boolean) {
  const root=host.ownerDocument,page=root.defaultView;
  let middle=false;
  const owned=(event:Event)=>event.composedPath().includes(host);
  const down=(event:PointerEvent)=>{
    middle=canRun() && owned(event) && (event.button === 1 || middle && !!(event.buttons & 4));
    if(middle)event.preventDefault();
  };
  const mouse=(event:MouseEvent)=>{
    if(!canRun() || !owned(event) || event.button !== 1)return;
    middle=true;event.preventDefault();
  };
  const clear=()=>{middle=false;};
  const blur=(event:FocusEvent)=>{if(event.target === page)clear();};
  const paste=(event:Event)=>{
    if(!middle || !canRun())return;
    const scoped=owned(event) || [root,root.body,root.documentElement].includes(event.target as Document|HTMLElement);
    if(scoped) {event.preventDefault();event.stopImmediatePropagation();}
  };
  const beforeInput=(event:InputEvent)=>{if(event.inputType === "insertFromPaste")paste(event);};
  // Linux primary-selection paste can follow middle mouseup/auxclick even when
  // native pointerdown was prevented. Retain the reservation until a deliberate
  // key or pointer action, preserving ordinary keyboard/context-menu paste.
  root.addEventListener("pointerdown",down,true);
  root.addEventListener("mousedown",mouse,true);root.addEventListener("mouseup",mouse,true);root.addEventListener("auxclick",mouse,true);
  root.addEventListener("keydown",clear,true);root.addEventListener("paste",paste,true);root.addEventListener("beforeinput",beforeInput,true);
  page?.addEventListener("blur",blur,true);
  return ()=>{
    root.removeEventListener("pointerdown",down,true);
    root.removeEventListener("mousedown",mouse,true);root.removeEventListener("mouseup",mouse,true);root.removeEventListener("auxclick",mouse,true);
    root.removeEventListener("keydown",clear,true);root.removeEventListener("paste",paste,true);root.removeEventListener("beforeinput",beforeInput,true);
    page?.removeEventListener("blur",blur,true);clear();
  };
}

async function create(options: NotesEngineOptions): Promise<NotesEngineSession> {
  if (!options.id || !options.host) throw new Error("A Notes editor needs a host and a document ID.");
  const validated = validateSnapshot(options.content ?? "");
  let entry = acquire(options.id,validated,!!options.readOnly,options.host.clientWidth);
  entry.workspace.setMediaLoader(options.loadMedia);
  const mode: NotesMode = "canvas";
  let tool: NotesTool = "select", subTool: NotesSubTool|null = null;
  let style = {...DEFAULT_STYLE}, disposed = false, active = true, token = 0, input = false, focusSequence=0, settingTool=false, originArmed=false;
  let calloutAppearance:Pick<NotesStyle,"color"|"width"|"opacity"|"fillColor"|"fillOpacity"|"lineStyle"|"arrowhead"|"arrowEnds">={color:DEFAULT_STYLE.color,width:DEFAULT_STYLE.width,opacity:DEFAULT_STYLE.opacity,fillColor:DEFAULT_STYLE.fillColor,fillOpacity:0,lineStyle:DEFAULT_STYLE.lineStyle,arrowhead:"solid",arrowEnds:"end"};
  let inputRevision: number | undefined;
  const armNativeInput = () => { inputRevision ??= entry.nativeRevision; input = true; };
  let arrowStyle:Pick<NotesStyle,"arrowhead"|"arrowEnds">={arrowhead:DEFAULT_STYLE.arrowhead,arrowEnds:DEFAULT_STYLE.arrowEnds};
  let activePointer: PointerEvent|null = null;
  let pendingFocus:{id:string;viewToken:number;sequence:number;text:Text;offset:number;length?:number;attributes?:Record<string,unknown>;selection?:NotesEditSelection;table?:{row:number;column:number}}|null=null;
  let lastWritingSelection: NotesEditSelection | undefined;
  let std: BlockStdScope, editor: ReturnType<BlockStdScope["render"]>;
  let subscriptions: Subscription[] = [], effects: (()=>void)[] = [], saveTimer: ReturnType<typeof setTimeout>|undefined;
  const viewportId = `${options.readOnly ? "readonly" : "editable"}:${options.id}`;
  const host = options.host; host.classList.add("walkthru-notes-engine"); host.tabIndex = 0;
  host.dataset.theme = "dark";
  for (const [key,value] of Object.entries({...baseTheme,...darkTheme})) host.style.setProperty(themeToVar(key as keyof typeof darkTheme),String(value));
  host.style.setProperty("--affine-editor-side-padding","20px"); host.style.setProperty("--affine-editor-width","100%");
  const getGfx = () => std ? std.get(GfxController) : null;
  const rememberViewport = () => { const gfx=getGfx(); if(gfx && host.clientWidth && host.clientHeight)rememberNotesViewport(viewportId,{zoom:gfx.viewport.zoom,center:[gfx.viewport.centerX,gfx.viewport.centerY]}); };
  const selectedModels = () => {
    const [ok,result]=std.command.exec(getSelectedModelsCommand,{types:["text","block"],mode:"flat"});
    const ids = [...new Set(std.selection.value.filter(s=>!["surface","cursor"].includes(s.type)).flatMap(s=>s.type === "text" ? [(s as import("@blocksuite/std").TextSelection).from.blockId,...((s as import("@blocksuite/std").TextSelection).to ? [(s as import("@blocksuite/std").TextSelection).to!.blockId] : [])] : [s.blockId]))];
    const fallback=ids.map(id => entry.store.getBlock(id)?.model).filter((v):v is BlockModel => !!v);
    return [...new Map([...(ok ? result.selectedModels ?? [] : []),...fallback].map(model=>[model.id,model])).values()];
  };
  const selectionKind = (): NotesSelectionKind => {
    const models = selectedModels();
    if (models.length > 1) return "multiple";
    if (models[0]?.flavour === "affine:table") return "table";
    if (models[0]?.flavour === "affine:list") return "list";
    if (models.length || std.selection.value.some(s=>s.type === "text")) return "text";
    const gfx = getGfx();
    if (notesSelectedCallout(gfx)) return "note";
    const elements = gfx?.selection.selectedElements ?? [];
    if (elements.length > 1) return "multiple";
    if (elements.length) { const item = elements[0]; if ("flavour" in item) return item.flavour === "affine:note" ? "note" : "text"; if (["brush","highlighter"].includes(item.type)) return "ink"; return item.type === "text" ? "text" : "shape"; }
    return "none";
  };
  const selectedPrimitiveTool = (parent:NotesTool): NotesSubTool|null => {
    const elements=getGfx()?.selection.selectedElements ?? [];
    if(elements.length !== 1 || "flavour" in elements[0])return null;
    const element=elements[0] as GfxPrimitiveElementModel & {shapeType?:ShapeType;frontEndpointStyle?:PointStyle;rearEndpointStyle?:PointStyle};
    if(parent === "shapes") {
      if(element.type === "shape")return element.shapeType === ShapeType.Rect ? "rectangle" : element.shapeType === ShapeType.Ellipse ? "ellipse" : null;
      if(element.type === "connector")return (element.frontEndpointStyle ?? PointStyle.None) !== PointStyle.None || (element.rearEndpointStyle ?? PointStyle.None) !== PointStyle.None ? "arrow" : "line";
    }
    if(parent === "draw")return element.type === "brush" ? "pen" : element.type === "highlighter" ? "highlighter" : null;
    return null;
  };
  const selectedTextModels = () => selectedModels().filter(model => ["affine:paragraph", "affine:list"].includes(model.flavour));
  const selectedTextObject = () => {
    const candidates=[...selectedModels()];
    for(const element of getGfx()?.selection.selectedElements ?? [])if("flavour" in element)candidates.push(element);
    const textModel=(model:BlockModel):BlockModel|undefined=>["affine:paragraph","affine:list"].includes(model.flavour) ? model : ["affine:note","affine:edgeless-text"].includes(model.flavour) ? model.children.map(textModel).find(Boolean) : undefined;
    return candidates.map(textModel).find(Boolean);
  };
  const rememberWritingSelection = () => {
    const selection = captureNotesEditSelection(std);
    if (!selection) return;
    const belongsToPrimary = (id: string) => {
      let model = entry.store.getBlock(id)?.model;
      while (model && model.flavour !== "affine:note") model = entry.store.getParent(model) ?? undefined;
      return model instanceof NoteBlockModel && model.props.displayMode !== NoteDisplayMode.EdgelessOnly;
    };
    if (belongsToPrimary(selection.from.blockId) && (!selection.to || belongsToPrimary(selection.to.blockId))) lastWritingSelection = selection;
  };
  const deriveStyle = () => {
    const element = getGfx()?.selection.firstElement;
    if (element && !("flavour" in element)) {
      const fields = element as GfxPrimitiveElementModel & {strokeColor?:unknown;stroke?:unknown;color?:unknown;fillColor?:unknown;strokeWidth?:number;lineWidth?:number;strokeStyle?:string;frontEndpointStyle?:PointStyle;rearEndpointStyle?:PointStyle};
      const stroke = paint(fields.strokeColor ?? fields.stroke ?? fields.color ?? style.color);
      style = {...style,color:stroke.color,opacity:stroke.opacity,width:fields.strokeWidth ?? fields.lineWidth ?? style.width,lineStyle:fields.strokeStyle === "dash" ? "dash" : "solid"};
      if (fields.fillColor !== undefined) { const fill = paint(fields.fillColor); style.fillColor = fill.color; style.fillOpacity = fill.opacity; }
      if (element.type === "connector") {
        const end = fields.rearEndpointStyle;
        style.arrowhead = end === PointStyle.Triangle ? "solid" : end === PointStyle.Arrow ? "open" : "none";
        style.arrowEnds = fields.frontEndpointStyle !== PointStyle.None ? "both" : end === PointStyle.None ? "none" : "end";
        if(style.arrowhead !== "none" && style.arrowEnds !== "none")arrowStyle={arrowhead:style.arrowhead,arrowEnds:style.arrowEnds};
      }
    }
    style.alignment = notesModelAlignment(selectedTextModels()[0]);
    const [ok,result] = std.command.exec(getTextStyle);
    const [canFormat]=isFormatSupported(std.command.chain()).run();
    if (canFormat && ok && result.textStyle) {
      let textStyle=result.textStyle;
      // Native getTextStyle reads stored attributes; a collapsed caret can also
      // carry marks for the next characters, including a newly chosen color.
      const anchor=host.ownerDocument.getSelection()?.anchorNode;
      const rich=(anchor instanceof Element ? anchor : anchor?.parentElement)?.closest("rich-text");
      if(rich instanceof RichText && host.contains(rich) && rich.inlineEditor?.getInlineRange()?.length === 0)textStyle={...textStyle,...rich.inlineEditor.marks};
      for (const key of ["bold","italic","underline","strike"] as const) style[key] = textStyle[key] === true;
      if(!element || "flavour" in element) {
        const color=paint(textStyle.color ?? DEFAULT_STYLE.color);style={...style,color:color.color,opacity:color.opacity};
      }
    }
    const callout=notesSelectedCallout(getGfx());
    if(callout) {
      const stroke=paint(callout.leader.stroke),fill=callout.note.props.background === "transparent" ? {color:style.fillColor,opacity:0} : paint(callout.note.props.background);
      style={...style,color:stroke.color,opacity:stroke.opacity,width:callout.leader.strokeWidth,lineStyle:callout.leader.strokeStyle === StrokeStyle.Dash ? "dash" : "solid",fillColor:fill.color,fillOpacity:fill.opacity,arrowhead:callout.leader.rearEndpointStyle === PointStyle.Triangle ? "solid" : callout.leader.rearEndpointStyle === PointStyle.Arrow ? "open" : "none",arrowEnds:callout.leader.rearEndpointStyle === PointStyle.None ? "none" : "end"};
      calloutAppearance={color:style.color,width:style.width,opacity:style.opacity,fillColor:style.fillColor,fillOpacity:style.fillOpacity,lineStyle:style.lineStyle,arrowhead:style.arrowhead,arrowEnds:style.arrowhead === "none" ? "none" : "end"};
    }
  };
  const textKind = (): NotesEngineState["textKind"] => {
    const model=selectedModels().find(item=>item.flavour === "affine:paragraph" || item.flavour === "affine:list");
    if(model instanceof ListBlockModel)return model.props.type === "bulleted" ? "bullet" : model.props.type === "numbered" ? "number" : "check";
    if(model instanceof ParagraphBlockModel) {
      if(model.props.type.startsWith("h"))return "title";
      let parent=entry.store.getParent(model);
      while(parent && !["affine:note","affine:edgeless-text"].includes(parent.flavour))parent=entry.store.getParent(parent);
      return parent?.flavour === "affine:edgeless-text" ? "inline" : notesSelectedCallout(getGfx()) ? "callout" : parent instanceof NoteBlockModel && parent.props.displayMode === NoteDisplayMode.EdgelessOnly ? "text-box" : "body";
    }
    const element=getGfx()?.selection.firstElement;
    if(notesSelectedCallout(getGfx()))return "callout";
    if(element && "flavour" in element)return element.flavour === "affine:edgeless-text" ? "inline" : element.flavour === "affine:note" ? "text-box" : undefined;
    return undefined;
  };
  const getState = (): NotesEngineState => {
    const capabilities=structuredClone(CAPABILITIES),table=selectedTable(),kind=selectionKind();
    for(const command of ["table-row-above","table-row-below","table-column-left","table-column-right","table-delete-row","table-delete-column","table-delete","table-column-width"] as const)capabilities.commands[command]=!!table;
    capabilities.commands["table-delete-row"]=!!table && table.manager.rows$.value.length>1;
    capabilities.commands["table-delete-column"]=!!table && table.manager.columns$.value.length>1;
    capabilities.commands["delete-selection"]=kind !== "none";
    const [canFormat]=isFormatSupported(std.command.chain()).run();
    for(const command of ["bold","italic","underline","strike"] as const)capabilities.commands[command]=canFormat;
    const canConvert=selectedTextModels().length > 0;
    for(const command of ["align-left","align-center","align-right","insert-body","insert-title"] as const)capabilities.commands[command]=canConvert;
    for(const command of ["list-bullet","list-number","list-check"] as const)capabilities.commands[command]=!table && (canConvert || !canFormat);
    capabilities.commands["edit-text"]=!!selectedTextObject() && !canFormat;
    if(options.readOnly)for(const command of Object.keys(capabilities.commands))capabilities.commands[command as NotesCommand]=false;
    if(options.readOnly)for(const choice of Object.keys(capabilities.tools))capabilities.tools[choice as NotesTool|NotesSubTool]=choice === "select" || choice === "pan";
    const columns=table?.manager.columns$.value,data=table?.selection?.data;
    const columnIndex=data?.type === "area" ? data.columnStartIndex : data?.type === "column" ? columns?.findIndex(column=>column.columnId === data.columnId) ?? 0 : 0;
    const currentSubTool=(tool === "shapes" || tool === "draw") && getGfx()?.tool.currentToolName$.peek() === "default" ? selectedPrimitiveTool(tool) : subTool;
    const contextTool = notesSelectedCallout(getGfx()) ? "text" : kind === "shape" ? "shapes" : kind === "ink" ? "draw" : kind === "table" ? "table" : ["text", "list", "note"].includes(kind) ? "text" : undefined;
    const selectedSubTool = notesSelectedCallout(getGfx()) ? "callout" : kind === "shape" ? selectedPrimitiveTool("shapes") : kind === "ink" ? selectedPrimitiveTool("draw") : undefined;
    return {mode,tool,subTool:currentSubTool,contextTool,selectedSubTool,selectionKind:kind,textKind:textKind(),tableColumnWidth:columns?.[columnIndex]?.width ?? (table ? 180 : undefined),pendingNativeChanges:!options.readOnly && notesNativeInputChanged(input,entry.changed,entry.nativeRevision,inputRevision),canUndo:!options.readOnly && entry.store.canUndo,canRedo:!options.readOnly && entry.store.canRedo,zoom:getGfx()?.viewport.zoom ?? 1,style:{...style},capabilities,readOnly:!!options.readOnly};
  };
  const statePublisher = createNotesStatePublisher({
    request: callback => host.ownerDocument.defaultView!.requestAnimationFrame(callback),
    cancel: frame => host.ownerDocument.defaultView!.cancelAnimationFrame(frame),
    ready: () => {
      if (!active || !host.isConnected) return true;
      const selection = std.selection.find(TextSelection);
      return [selection?.from.blockId, selection?.to?.blockId].every(id => {
        if (!id || !entry.store.getBlock(id)) return true;
        const rich = getRichTextByModel(std, id);
        return !!rich?.inlineEditor && !rich.inlineEditor.rendering;
      });
    },
    read: () => { deriveStyle(); return getState(); },
    publish: next => options.onState?.(next),
  });
  const state = () => { if (!disposed && std) { rememberWritingSelection(); statePublisher.request(); } };
  const flush = () => { if (saveTimer) { clearTimeout(saveTimer); saveTimer = undefined; } if (!disposed && notesNativeInputChanged(input,entry.changed,entry.nativeRevision,inputRevision) && !options.readOnly) { try { options.onChange?.(snapshot(entry)); entry.changed = false;state(); } catch(error) { options.onError?.(error instanceof Error ? error : new Error(String(error))); } } };
  const updated = (nativeUpdate=true) => {
    if(nativeUpdate && originArmed && active && notesNativeInputChanged(input,entry.changed,entry.nativeRevision,inputRevision) && !options.readOnly) {
      originArmed=false;const gfx=getGfx();if(gfx)persistNotesCanvasOrigin(gfx);
    }
    state();if(input && !options.readOnly) {if(saveTimer)clearTimeout(saveTimer);saveTimer=setTimeout(flush,180);}
  };
  entry.listeners.add(updated);
  const cleanupView = () => { rememberViewport(); subscriptions.forEach(s=>s.unsubscribe()); subscriptions=[]; effects.forEach(stop=>stop()); effects=[]; if (editor?.isConnected) editor.remove(); };
  // The native surface model is shared by all views, including its middleware.
  // Route creation styles from the view handling the current input instead of
  // closing over whichever view most recently mounted the surface middleware.
  const activate = () => { entry.activeStyle={...style}; entry.activeSubTool=subTool; };
  const armInput = (event:Event) => {
    if (typeof event.composedPath === "function" && event.composedPath().some(target => typeof Element !== "undefined" && target instanceof Element && target.matches("audio,video"))) return;
    if(!active)return;
    if(event instanceof PointerEvent && event.isPrimary)activePointer=event;
    const gfx=getGfx();
    const geometryKey=event instanceof KeyboardEvent && ["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key) && !!gfx?.selection.selectedElements?.length && !gfx.selection.editing;
    originArmed=!options.readOnly && (event.type === "beforeinput" || event instanceof PointerEvent && gfx?.tool.currentToolName$.peek() !== "pan" || event instanceof KeyboardEvent && !event.altKey && !event.ctrlKey && !event.metaKey && (event.key.length === 1 || ["Enter","Backspace","Delete"].includes(event.key) || geometryKey));
    // Native keyboard dispatch scopes paragraph/list keymaps from its cached
    // selection. A real caret moved by double-click or Control-End can be ahead
    // of the asynchronous range binding when Enter arrives.
    const enter=std && event instanceof KeyboardEvent && event.key === "Enter" && !event.isComposing && refreshNotesTextSelection(std,host);
    pendingFocus=null;armNativeInput(); focusSequence++; activate(); if (notesNativeInputChanged(input,entry.changed,entry.nativeRevision,inputRevision)) updated(false);
    if(enter && !event.shiftKey)followNativeEnter(event);
  };
  // Capture before native rich-text/keymap handlers: readonly Store methods
  // alone cannot prevent direct mutations of a model's native Y.Text.
  const readonlyRoot=host.ownerDocument;
  const mediaKeyboard=(event:Event)=>{
    if(!disposed && event.composedPath().includes(host))guardNotesMediaKeyboard(event);
  };
  for(const name of ["keydown","keyup","keypress"])host.addEventListener(name,mediaKeyboard);
  const disposeLifecycleFlush=installNotesLifecycleFlush(readonlyRoot,flush);
  const disposeMiddleNavigationGuard=installNotesMiddleNavigationGuard(host,()=>active && !disposed);
  const readonlyEvents=["beforeinput","keydown","paste","cut","drop","click","pointerdown","pointerup","pointercancel"];
  const readonlyInput = (event: Event) => {
    if(!options.readOnly)return;
    const target=event.target,selection=readonlyRoot.getSelection();
    const scoped=event.composedPath().includes(host) || [readonlyRoot,readonlyRoot.body,readonlyRoot.documentElement].includes(target as Document|HTMLElement) && (readonlyRoot.activeElement === host || !!selection?.anchorNode && host.contains(selection.anchorNode));
    if(scoped)guardReadonlyInput(event,{canvas:true});
  };
  for(const name of readonlyEvents)readonlyRoot.addEventListener(name,readonlyInput,true);
  const pendingTextInput = (event:KeyboardEvent) => {
    if(isNotesMediaKeyboard(event))return;
    const pending=pendingFocus;
    if(!pending || disposed || !active || options.readOnly || pending.viewToken !== token || pending.sequence !== focusSequence)return;
    if(event.isComposing || event.altKey || event.ctrlKey || event.metaKey)return;
    const focused=readonlyRoot.activeElement;
    if(focused instanceof Element && !host.contains(focused) && focused.closest?.("[data-notes-selection-owner],[data-notes-toolbar],[role='toolbar'],[role='menu']"))return;
    if(focused && !host.contains(focused) && (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement || (focused instanceof HTMLElement && focused.isContentEditable))) {pendingFocus=null;focusSequence++;return;}
    if(event.key === "Tab" && pending.table) {
      navigateTable(pending.id,pending.table.row,pending.table.column,event);
      return;
    }
    if(event.key === "Enter" && pendingEnter(event,pending))return;
    if(event.key.length !== 1 && event.key !== "Backspace")return;
    // A newly created block may not have a DOM view for its first frame. Keep
    // those characters in its native Text immediately, preserving undo/save.
    event.preventDefault();event.stopImmediatePropagation();armNativeInput();originArmed=true;activate();
    if (pending.length) {
      pending.text.delete(pending.offset,pending.length);pending.length=0;
    } else if(event.key === "Backspace") {
      if(pending.offset>0) {
        const last=Array.from(pending.text.toString().slice(0,pending.offset)).at(-1);
        if(last) {pending.text.delete(pending.offset-last.length,last.length);pending.offset-=last.length;}
      }
    }
    if(event.key !== "Backspace") {pending.text.insert(event.key,pending.offset,pending.attributes);pending.offset+=event.key.length;}
    if(pending.selection)pending.selection={from:{blockId:pending.id,index:pending.offset,length:0},to:null};
  };
  readonlyRoot.addEventListener("keydown",pendingTextInput,true);
  const cancelPendingFocus=(event:PointerEvent)=>{if(!disposed && active && !event.composedPath().includes(host)){pendingFocus=null;focusSequence++;}};
  const cancelFormattingRestoration=(event:KeyboardEvent)=>{
    if(!disposed && active && ["Tab","Escape"].includes(event.key) && notesSelectionOwner(readonlyRoot)) {pendingFocus=null;focusSequence++;}
  };
  readonlyRoot.addEventListener("pointerdown",cancelPendingFocus,true);
  readonlyRoot.addEventListener("keydown",cancelFormattingRestoration,true);
  host.addEventListener("beforeinput",armInput,true); host.addEventListener("keydown",armInput,true); host.addEventListener("pointerdown",armInput,true);
  const disposeChecklistAccessibility=installChecklistAccessibility(host,()=>entry.store,()=>active && !disposed && !options.readOnly);
  const disposeConnectorCancellation=installNotesConnectorCancellation(host,()=>getGfx(),(gfx,pointerId)=>{cancelNotesShapeCreation(gfx,pointerId);cancelNotesCalloutCreation(gfx,pointerId);cancelNotesCalloutControls(gfx,pointerId);});
  const disposePointerCancellation=installPointerCancelCompatibility(host,{
    canRun:()=>active && !disposed && (!options.readOnly || ["default","pan"].includes(getGfx()?.tool.currentToolName$.peek() ?? "")),
    getNativeHost:()=>std?.host ?? null,
    hasNativeInteraction:()=>!options.readOnly && getGfx()?.std.get(InteractivityIdentifier).activeInteraction$.peek() != null,
  });
  const endPointer=(event:PointerEvent)=>{if(event.pointerId === activePointer?.pointerId){activePointer=null;queueMicrotask(()=>{originArmed=false;});}};
  const movePointer=(event:PointerEvent)=>{if(event.pointerId === activePointer?.pointerId)activePointer=event;};
  readonlyRoot.addEventListener("pointerup",endPointer,true);readonlyRoot.addEventListener("pointercancel",endPointer,true);
  readonlyRoot.addEventListener("pointermove",movePointer,true);
  const cancelGesture=()=>{
    const gfx=getGfx();if(gfx){finishNotesErasing(gfx);cancelNotesIdleNavigation(gfx);cancelNotesConnectorControls(gfx);cancelNotesShapeCreation(gfx);cancelNotesCalloutControls(gfx);cancelNotesCalloutCreation(gfx);}
    const pointer=activePointer,Pointer=readonlyRoot.defaultView?.PointerEvent;
    if(pointer && Pointer)host.dispatchEvent(new Pointer("pointercancel",{pointerId:pointer.pointerId,pointerType:pointer.pointerType,isPrimary:pointer.isPrimary,clientX:pointer.clientX,clientY:pointer.clientY,button:pointer.button,buttons:0,bubbles:true}));
    activePointer=null;
  };
  const navigateTable = (id:string,row:number,column:number,event:KeyboardEvent,rich?:RichText) => {
    if(disposed || !active || options.readOnly)return;
    const model=entry.store.getBlock(id)?.model;
    if(!(model instanceof TableBlockModel)) {pendingFocus=null;focusSequence++;return;}
    const manager=new TableDataManager(model),rows=manager.rows$.value,columns=manager.columns$.value;
    const destination=tableTabTarget(rows.length,columns.length,row,column,event.shiftKey);
    if(destination.kind==="invalid") {pendingFocus=null;focusSequence++;return;}
    // The native cell handler suppresses every Tab, including its boundary.
    // Let the browser leave the table at a backward/size-limit boundary.
    event.stopImmediatePropagation();
    if(destination.kind==="leave") {pendingFocus=null;focusSequence++;return;}
    event.preventDefault();
    if(destination.kind==="append-row") { mark();manager.addRow(rows.length-1);entry.store.captureSync(); }
    rich?.inlineEditor?.setInlineRange(null);
    std.selection.setGroup("note",[std.selection.create(TableSelection,{blockId:id,data:{type:"area",rowStartIndex:destination.row,rowEndIndex:destination.row,columnStartIndex:destination.column,columnEndIndex:destination.column}})]);
    focusTable(id,destination.row,destination.column);
  };
  const tableTab = (event: KeyboardEvent) => {
    if(disposed || !active || options.readOnly || event.key!=="Tab" || event.isComposing || event.altKey || event.ctrlKey || event.metaKey)return;
    const target=event.target instanceof Element ? event.target : null;
    const rich=target?.closest("rich-text[data-parent-flavour='affine:table']");
    if(!(rich instanceof RichText) || !rich.inlineEditor || rich.readonly)return;
    const view=rich.closest("affine-table") as BlockComponent<TableBlockModel>|null;
    const cell=rich.closest<HTMLTableCellElement>("td[data-row-id][data-column-id]");
    if(!view || !host.contains(view) || !(view.model instanceof TableBlockModel) || !cell)return;
    const manager=new TableDataManager(view.model);
    const row=manager.rows$.value.findIndex(item=>item.rowId===cell.dataset.rowId),column=manager.columns$.value.findIndex(item=>item.columnId===cell.dataset.columnId);
    navigateTable(view.model.id,row,column,event,rich);
  };
  host.addEventListener("keydown",tableTab,true);
  const preventMedia = (event: Event) => { const files = event instanceof ClipboardEvent ? event.clipboardData?.files : event instanceof DragEvent ? event.dataTransfer?.files : undefined; if (files?.length) { event.preventDefault(); event.stopImmediatePropagation(); options.onError?.(new Error("Use Attach to add images, videos or audio to Notes.")); } };
  host.addEventListener("paste",preventMedia,true); host.addEventListener("drop",preventMedia,true);
  const mount = async () => {
    const ownToken = ++token;
    cleanupView();
    host.classList.remove("affine-page-viewport");host.classList.add("affine-edgeless-viewport");
    class NotesStyles extends SurfaceMiddlewareBuilder {
      static override key = "walkthru-notes-style";
      override middleware: SurfaceMiddleware = context => {
        if(context.type !== "beforeAdd")return;
        const {type,props}=context.payload;
        if(entry.activeSubTool !== "eraser") {
          context.payload.props=["walkthru-shape","walkthru-callout"].includes(std.get(GfxController).tool.currentToolName$.peek()) ? {...surfaceStyle(type,entry.activeStyle),...props} : {...props,...surfaceStyle(type,entry.activeStyle)};
          if(type === "connector" && entry.activeSubTool === "line")context.payload.props={...context.payload.props,frontEndpointStyle:PointStyle.None,rearEndpointStyle:PointStyle.None};
        }
        context.payload.props=clampNotesSurfaceProps(type,context.payload.props,notesViewportOrigin(std.get(GfxController).viewport));
      };
    }
    const docMode = new DocModeService(); docMode.getEditorMode = () => "edgeless"; docMode.setEditorMode = () => {};
    const theme = signal(ColorScheme.Dark);
    // Native selected-rect resize cleanup always requests the frame overlay,
    // including for shapes; registering it does not add frame creation tools.
    std = new BlockStdScope({store:entry.store,extensions:[...viewExtensions.get("edgeless"),notesInlineManagerExtension,notesTableRangeExtension,notesCalloutRendererExtension,notesInkPreviewRendererExtension,DocModeExtension(docMode),{setup:di=>{di.addFactory(EditPropsStore,provider=>new SessionEditProps(provider.get(StdIdentifier)),{override:true});di.addImpl(ThemeExtensionIdentifier,()=>({getAppTheme:()=>theme,getEdgelessTheme:()=>theme}));}},FrameOverlay,NotesStyles,NotesEraserTool,NotesPlacementTool,NotesShapeCreationTool,NotesCalloutCreationTool,NotesCanvasViewportExtension,NotesCanvasMovementExtension]});
    effects.push(disableNotesConnectionControls(std));
    effects.push(installNotesParagraphAlignment(std));
    editor = std.render(); host.replaceChildren(editor); await editor.updateComplete;
    if (disposed || token !== ownToken) return;
    subscriptions.push(std.selection.slots.changed.subscribe(state),entry.store.history.onUpdated.subscribe(state));
    const nextGfx = getGfx();
    if (nextGfx) {
      effects.push(installNotesCalloutIndex(nextGfx));
      const origin=initializeNotesCanvasOrigin(nextGfx);
      subscriptions.push(nextGfx.selection.slots.updated.subscribe(state),nextGfx.viewport.viewportUpdated.subscribe(()=>{rememberViewport();state();}));
      const saved=notesViewport(viewportId);
      const primary=entry.store.getModelsByFlavour("affine:note").find((model):model is NoteBlockModel=>model instanceof NoteBlockModel && model.props.displayMode !== NoteDisplayMode.EdgelessOnly);
      const initial=clampNotesViewport(saved ?? notesInitialViewport(primary ? JSON.parse(primary.props.xywh) as [number,number,number,number] : [origin[0]+32,origin[1]+32,notesFlowWidth(host.clientWidth),160],nextGfx.viewport.width,nextGfx.viewport.height,origin),nextGfx.viewport.width,nextGfx.viewport.height,origin);
      nextGfx.viewport.setViewport(initial.zoom,initial.center,false);rememberViewport();
      effects.push(installNotesTouchNavigation(host,nextGfx.viewport,()=>active && !disposed,cancelGesture));
      effects.push(installNotesCreationBoundary(nextGfx,()=>active && !disposed && !options.readOnly,()=>entry.activeStyle.width));
      effects.push(installNotesIdleNavigation(nextGfx,{canNavigate:()=>active && !disposed,canEdit:()=>active && !disposed && !options.readOnly}));
      effects.push(installNotesCalloutControls(nextGfx,host,{canEdit:()=>active && !disposed && !options.readOnly,beforeEdit:()=>mark(),afterEdit:()=>{entry.store.captureSync();state();},deleteSelection:()=>{execute("delete-selection");},hasContentEdit:()=>notesNativeInputChanged(input,entry.changed,entry.nativeRevision,inputRevision)}));
      if(!options.readOnly)effects.push(installNotesConnectorControls(nextGfx,host,()=>active && !disposed && !options.readOnly));
      effects.push(installPointerCoordinateNormalization(std,nextGfx.viewport,()=>active && !disposed));
      effects.push(installNotesCaretVisibility(host,()=>getGfx()?.viewport ?? null,()=>active && !disposed && !options.readOnly));
      let previousName=nextGfx.tool.currentToolName$.peek();
      effects.push(effect(()=>{
        const name=nextGfx.tool.currentToolName$.value,returnedToSelect=name === "default" && previousName !== "default";
        previousName=name;
        // Track only native tool transitions, not reactive state read while
        // notifying the app. An idle/default tool must not close a parent menu.
        untracked(()=>{if(name === "eraser" && !options.readOnly){setTool("draw","eraser");return;}if(returnedToSelect && !settingTool && tool !== "select"){tool="select";subTool=null;state();}});
      }));
    }
    std.event.active=active;state();
  };
  const mark = (contentEdit=true) => { armNativeInput();originArmed=contentEdit;focusSequence++;activate();entry.store.captureSync(); };
  const enterEditing = (id:string) => {
    const gfx=getGfx();if(!gfx || gfx.selection.editing && gfx.selection.has(id))return;
    const dispatcherActive=std.event.active;std.event.active=false;
    try {gfx.selection.set({elements:[id],editing:true});}finally {std.event.active=dispatcherActive;}
  };
  const typingAttributes = () => {
    const [ok,result]=std.command.exec(getTextStyle);
    const anchor=readonlyRoot.getSelection()?.anchorNode;
    const rich=(anchor instanceof Element ? anchor : anchor?.parentElement)?.closest("rich-text");
    const attributes={...(ok ? result.textStyle : {}),...(rich instanceof RichText && host.contains(rich) ? rich.inlineEditor?.marks : {})};
    return Object.keys(attributes).length ? attributes : undefined;
  };
  const followNativeEnter = (event:KeyboardEvent) => {
    const selection=std.selection.find(TextSelection),model=selection && entry.store.getBlock(selection.from.blockId)?.model;
    if(!model || options.readOnly)return;
    const parent=entry.store.getParent(model);
    if(!parent)return;
    const previous=new Set([...parent.children,...model.children].map(child=>child.id));
    const ownToken=token,sequence=focusSequence,attributes=typingAttributes();
    // Run after the release's document-level keymap, before the next key task.
    // Its command creates the model synchronously but DOM range binding awaits
    // rendering, so first characters must already belong to that new block.
    queueMicrotask(()=>{
      if(disposed || !active || options.readOnly || token!==ownToken || focusSequence!==sequence || !event.defaultPrevented)return;
      const created=[...parent.children,...model.children].find(child=>!previous.has(child.id));
      if(created && (created instanceof ParagraphBlockModel || created instanceof ListBlockModel)) {
        if(notesModelAlignment(created) !== notesModelAlignment(model))entry.store.updateBlock(created,{alignment:notesModelAlignment(model)});
        focusBlock(created.id,0,attributes);
      }
    });
  };
  const pendingEnter = (event:KeyboardEvent,pending:NonNullable<typeof pendingFocus>) => {
    const model=entry.store.getBlock(pending.id)?.model;
    if(!pending.table && !(model instanceof ParagraphBlockModel) && !(model instanceof ListBlockModel))return false;
    event.preventDefault();event.stopImmediatePropagation();armNativeInput();originArmed=true;activate();
    if(pending.length) {pending.text.delete(pending.offset,pending.length);pending.length=0;}
    const quote=model instanceof ParagraphBlockModel && model.props.type === "quote";
    if(pending.table || event.shiftKey || quote && !pending.text.toString().endsWith("\n")) {
      pending.text.insert("\n",pending.offset,pending.attributes);pending.offset++;
      return true;
    }
    const parent=entry.store.getParent(model!);
    if(!parent)return true;
    let attributes=pending.attributes,position=0;
    if(attributes === undefined)for(const delta of pending.text.toDelta()) {
      const length=typeof delta.insert === "string" ? delta.insert.length : 1;
      if(pending.offset>position && pending.offset<=position+length) {attributes=delta.attributes;break;}
      position+=length;
    }
    const previous=new Set([...parent.children,...model!.children].map(child=>child.id));
    mark();pendingFocus=null;
    if(quote && pending.offset>0) {pending.text.delete(pending.offset-1,1);pending.offset--;}
    std.selection.setGroup("note",[std.selection.create(TextSelection,{from:{blockId:pending.id,index:pending.offset,length:0},to:null})]);
    // Pending placement always owns an end caret. Reuse native block/list
    // commands while its DOM view is unavailable, including empty-list exit.
    const [ok,result]=model instanceof ListBlockModel
      ? std.command.exec(splitListCommand,{blockId:pending.id,inlineIndex:pending.offset})
      : std.command.exec(addParagraphCommand,{blockId:pending.id});
    if(ok) {
      const created=[...parent.children,...model!.children].find(child=>!previous.has(child.id));
      const id="paragraphConvertedId" in result ? result.paragraphConvertedId : created?.id ?? pending.id;
      if(typeof id === "string" && entry.store.getBlock(id)) {
        entry.store.updateBlock(id,{alignment:notesModelAlignment(model)});
        focusBlock(id,0,attributes);
      }
    }
    entry.store.captureSync();state();return true;
  };
  const focusRendered = (rich:RichText|null,id:string,offset:number,table=false,attributes?:Record<string,unknown>) => {
    const inline=rich?.inlineEditor,root=inline?.rootElement;
    const range=inline?.toDomRange({index:offset,length:0});
    if(!inline || !root?.isConnected || !range)return false;
    if(table && rich) {
      const cell=rich.closest<HTMLTableCellElement>("td"),view=rich.closest("affine-table");
      // Scroll only the table's native horizontal container, not the page.
      let scroller=cell?.parentElement;
      while(scroller && scroller !== view) {
        if(["auto","scroll"].includes(getComputedStyle(scroller).overflowX) && cell) {
          const cellRect=cell.getBoundingClientRect(),scrollRect=scroller.getBoundingClientRect();
          const left=scrollRect.left+scroller.clientLeft,right=left+scroller.clientWidth;
          if(cellRect.left<left)scroller.scrollLeft-=left-cellRect.left;
          else if(cellRect.right>right)scroller.scrollLeft+=cellRect.right-right;
          break;
        }
        scroller=scroller.parentElement;
      }
    }
    // focusEnd alone only updates BlockSuite's selection model. Establish the
    // actual editable DOM target and caret before returning from the click.
    root.focus({preventScroll:true});std.event.active=true;
    if(!table)focusTextModel(std,id,offset);
    std.range.set(range);inline.setInlineRange({index:offset,length:0});
    if(attributes)inline.setMarks(attributes);
    const viewport=getGfx()?.viewport;if(viewport)revealNotesEditingCaret(host,viewport);
    pendingFocus=null;state();return true;
  };
  const tableRichText = (id:string,row:number,column:number) => {
    const model=entry.store.getBlock(id)?.model;
    if(!(model instanceof TableBlockModel))return null;
    const manager=new TableDataManager(model),rowId=manager.rows$.value[row]?.rowId,columnId=manager.columns$.value[column]?.columnId;
    const cell=[...std.view.getBlock(id)?.querySelectorAll<HTMLTableCellElement>("td[data-row-id][data-column-id]") ?? []].find(item=>item.dataset.rowId===rowId && item.dataset.columnId===columnId);
    const rich=cell?.querySelector("rich-text");
    return rich instanceof RichText ? rich : null;
  };
  const renderedRichText = async (id:string,ownToken:number,sequence:number,table?:{row:number;column:number}) => {
    await editor.updateComplete;
    // Edgeless notes are rendered by a virtualized container. A newly placed
    // note may need a frame beyond the root's first update to register its view.
    for(let attempt=0;attempt<3;attempt++) {
      if(disposed || !active || token !== ownToken || sequence !== focusSequence)return null;
      const first=await asyncGetRichText(std,id);
      const rich=table ? tableRichText(id,table.row,table.column) : first;
      if(rich) {
        await rich.updateComplete;
        await rich.inlineEditor?.waitForUpdate?.();
        const offset=pendingFocus?.id === id ? pendingFocus.offset : entry.store.getBlock(id)?.model.text?.length ?? 0;
        if(rich.inlineEditor?.toDomRange({index:offset,length:0}))return rich;
      }
      await new Promise<void>(resolve=>{if(readonlyRoot.defaultView)readonlyRoot.defaultView.requestAnimationFrame(()=>resolve());else resolve();});
    }
    return null;
  };
  const focusBlock = (id: string,position?:number,attributes?:Record<string,unknown>) => {
    const ownToken=token,sequence=++focusSequence;
    if(disposed || !active)return;
    const model=entry.store.getBlock(id)?.model;if(!model?.text)return;
    let parent:BlockModel|null=model;
    while(parent && !["affine:note","affine:edgeless-text"].includes(parent.flavour))parent=entry.store.getParent(parent);
    if(parent)enterEditing(parent.id);
    const offset=position === undefined ? model.text.length : Math.max(0,Math.min(position,model.text.length));
    if(focusRendered(getRichTextByModel(std,id),id,offset,false,attributes))return;
    pendingFocus={id,viewToken:ownToken,sequence,text:model.text,offset,attributes};
    void renderedRichText(id,ownToken,sequence).then(rich=>{
      if(disposed || !active || token !== ownToken || sequence !== focusSequence)return;
      focusRendered(rich,id,pendingFocus?.id === id ? pendingFocus.offset : offset,false,attributes);
    }).catch(error=>options.onError?.(error instanceof Error ? error : new Error(String(error))));
  };
  const restoreEditing = (selection: NotesEditSelection | undefined, replacements: ReadonlyMap<string,string> = new Map(), forceFocus=false) => {
    if(!selection || disposed || !active || options.readOnly)return false;
    const mapped=remapNotesEditSelection(selection,replacements,id=>entry.store.getBlock(id)?.model.text?.length);
    if(!mapped)return false;
    const ownToken=token,sequence=++focusSequence,id=mapped.from.blockId;
    const model=entry.store.getBlock(id)?.model;
    if(!model?.text)return false;
    pendingFocus=null;
    let parent:BlockModel|null=model;
    while(parent && !["affine:note","affine:edgeless-text"].includes(parent.flavour))parent=entry.store.getParent(parent);
    if(parent)enterEditing(parent.id);
    const owner=forceFocus ? undefined : notesSelectionOwner(readonlyRoot);
    const restoreOwner=()=>forceFocus ? undefined : notesSelectionOwner(readonlyRoot) ?? (owner?.isConnected ? owner : undefined);
    const focusAllowed=()=>forceFocus || !restoreOwner();
    const restored=restoreNotesEditSelection(std,mapped,focusAllowed(),restoreOwner());
    const viewport=getGfx()?.viewport;if(restored && viewport)revealNotesEditingCaret(host,viewport);
    if(!restored && !mapped.to)pendingFocus={id,viewToken:ownToken,sequence,text:model.text,offset:mapped.from.index,length:mapped.from.length,attributes:typingAttributes(),selection:mapped};
    // Type changes can replace rendered text even when the old view still
    // exists in this task. Resolve again after both endpoint views finish.
    void Promise.all([renderedRichText(id,ownToken,sequence),mapped.to ? renderedRichText(mapped.to.blockId,ownToken,sequence) : null]).then(()=>{
      if(disposed || !active || token !== ownToken || sequence !== focusSequence)return;
      const current=pendingFocus?.selection ?? mapped;
      if(restoreNotesEditSelection(std,current,focusAllowed(),restoreOwner()))pendingFocus=null;
      const viewport=getGfx()?.viewport;if(viewport)revealNotesEditingCaret(host,viewport);
      state();
    }).catch(error=>options.onError?.(error instanceof Error ? error : new Error(String(error))));
    return true;
  };
  const primaryNote = () => {
    const existing=entry.store.getModelsByFlavour("affine:note").find((model):model is NoteBlockModel=>model instanceof NoteBlockModel && model.props.displayMode !== NoteDisplayMode.EdgelessOnly);
    if(existing)return existing;
    if(options.readOnly || !entry.store.root)return undefined;
    const gfx=getGfx(),origin=gfx ? notesViewportOrigin(gfx.viewport) : [0,0];
    const id=entry.store.addBlock("affine:note",{xywh:JSON.stringify([origin[0]+32,origin[1]+32,notesFlowWidth(host.clientWidth),160]),background:"transparent",edgeless:{style:{borderRadius:0,borderSize:0,borderStyle:StrokeStyle.None,shadowType:""}}},entry.store.root.id);
    return entry.store.getBlock(id)!.model as NoteBlockModel;
  };
  const insertText = (kind: "body"|"title"|"inline"|"text-box"|"bullet"|"number"|"check", value="") => {
    if (options.readOnly || !active) return false;
    if(kind === "text-box") { armPlacement("text-box",{text:value});return true; }
    if(selectedTable())return false;
    const ownedTextRange=refreshNotesTextSelection(std,host);
    const editing=captureNotesEditSelection(std);
    const selected = (getGfx()?.selection.editing || ownedTextRange ? selectedModels() : []).filter(model=>["affine:paragraph","affine:list"].includes(model.flavour));
    const target=notesTextConversionTarget(kind,selected),list=target.list;
    tool="text";subTool=target.subTool;mark();
    const gfx=getGfx();
    if(gfx && gfx.tool.currentToolName$.peek() !== "default") {
      const dispatcherActive=std.event.active;std.event.active=false;settingTool=true;
      try {gfx.tool.setTool(DefaultTool);}finally {settingTool=false;std.event.active=dispatcherActive;}
    }
    if (selected.length) {
      const replacements=new Map<string,string>();
      // Store publishes new models after each native transaction commits. Keep
      // these operations between the existing history capture boundaries so
      // replacements are available to move children and restore the range.
      for (const model of selected) {
        if (target.flavour === model.flavour) entry.store.updateBlock(model,{type:target.type});
        else {
          const parent = entry.store.getParent(model); if (!parent) continue;
          const next = entry.store.addBlock(target.flavour,{text:model.text?.clone() ?? new Text(),alignment:notesModelAlignment(model),type:target.type,...(list ? {checked:false} : {})},parent.id,parent.children.indexOf(model));
          const replacement = entry.store.getBlock(next)!.model;
          if (model.children.length) entry.store.moveBlocks([...model.children],replacement);
          entry.store.deleteBlock(model,{deleteChildren:false});replacements.set(model.id,next);
        }
      }
      if(!restoreEditing(editing,replacements))focusBlock(replacements.get(selected[0].id) ?? selected[0].id);
      entry.store.captureSync(); state(); return true;
    }
    const parent = primaryNote();
    if (!parent) return false;
    const empty=parent.lastChild();
    if(empty instanceof ParagraphBlockModel && empty.props.text.length === 0 && !empty.children.length) {
      if(list) {
        const id=entry.store.addBlock("affine:list",{type:target.type,text:new Text(value),checked:false,alignment:notesModelAlignment(empty)},parent.id,parent.children.indexOf(empty));
        entry.store.deleteBlock(empty);focusBlock(id);
      } else { entry.store.updateBlock(empty,{type:kind === "title" ? "h1" : "text",...(value ? {text:new Text(value)} : {})});focusBlock(empty.id); }
      entry.store.captureSync();state();return true;
    }
    const id=entry.store.addBlock(target.flavour,{type:target.type,text:new Text(value),...(list ? {checked:false} : {})},parent.id);
    enterEditing(parent.id);
    focusBlock(id); entry.store.captureSync(); state(); return true;
  };
  const selectedTable = () => {
    const selection=std.selection.value.find(s=>s.type === "table") as TableSelection|undefined;
    const model=(selection ? entry.store.getBlock(selection.blockId)?.model : selectedModels().find(m=>m.flavour === "affine:table"));
    return model instanceof TableBlockModel ? {model,selection,manager:new TableDataManager(model)} : null;
  };
  const focusTable = (id:string,rowIndex=0,columnIndex=0) => {
    if(disposed || !active || options.readOnly)return;
    const ownToken=token,sequence=++focusSequence;
    const model=entry.store.getBlock(id)?.model;
    if(!(model instanceof TableBlockModel)) {pendingFocus=null;return;}
    const manager=new TableDataManager(model),row=manager.rows$.value[rowIndex],column=manager.columns$.value[columnIndex];
    const text=row && column ? manager.getCell(row.rowId,column.columnId)?.text : undefined;
    if(!text) {pendingFocus=null;return;}
    if(focusRendered(tableRichText(id,rowIndex,columnIndex),id,0,true))return;
    const table={row:rowIndex,column:columnIndex};
    pendingFocus={id,viewToken:ownToken,sequence,text,offset:0,table};
    void renderedRichText(id,ownToken,sequence,table).then(rich=>{
      if(disposed || !active || token !== ownToken || sequence !== focusSequence)return;
      focusRendered(rich,id,pendingFocus?.id === id ? pendingFocus.offset : 0,true);
    }).catch(error=>options.onError?.(error instanceof Error ? error : new Error(String(error))));
  };
  const armPlacement = (kind:"table"|"text-box",args:NotesCommandArgs={}) => {
    const gfx=getGfx();if(!gfx || options.readOnly || !active)return;
    tool=kind === "table" ? "table" : "text";subTool=kind === "table" ? "inline" : "text-box";activate();
    std.selection.clear();
    gfx.tool.setTool(NotesPlacementTool,{place:(x,y)=>{
      if(disposed || options.readOnly || !active)return;
      const bound=notesPlacementBounds(x,y,notesFlowWidth(host.clientWidth),kind === "table" ? 220 : 160,notesViewportOrigin(gfx.viewport));
      if(!bound || !entry.store.root)return;
      mark();
      const note=entry.store.addBlock("affine:note",{xywh:JSON.stringify(bound),displayMode:NoteDisplayMode.EdgelessOnly,background:"transparent",edgeless:{style:{borderRadius:0,borderSize:0,borderStyle:StrokeStyle.None,shadowType:""}}},entry.store.root.id);
      let id:string;
      if(kind === "table") {
        id=entry.store.addBlock("affine:table",{},note);
        const manager=new TableDataManager(entry.store.getBlock(id)!.model as TableBlockModel);
        entry.store.transact(()=>{manager.addNColumn(args.columns ?? 3);manager.addNRow(args.rows ?? 3);});
      } else id=entry.store.addBlock("affine:paragraph",{text:new Text(args.text ?? ""),type:"text"},note);
      // Native tool changes clear surface selections, so enter editing afterward.
      const dispatcherActive=std.event.active;std.event.active=false;
      settingTool=true;try { gfx.tool.setTool(DefaultTool); } finally {settingTool=false;}
      tool="select";subTool=null;activate();
      enterEditing(note);
      if(kind === "table") {
        std.selection.setGroup("note",[std.selection.create(TableSelection,{blockId:id,data:{type:"area",rowStartIndex:0,rowEndIndex:0,columnStartIndex:0,columnEndIndex:0}})]);
        std.event.active=dispatcherActive;
        focusTable(id);
      } else {std.event.active=dispatcherActive;focusBlock(id);}
      entry.store.captureSync();state();
    }});
    state();
  };
  const armCallout = () => {
    const gfx=getGfx();if(!gfx || options.readOnly || !active)return;
    tool="text";subTool="callout";style={...style,...calloutAppearance};activate();std.selection.clear();
    gfx.tool.setTool(NotesCalloutCreationTool,{getProps:()=>({...surfaceStyle("connector",{...entry.activeStyle,arrowEnds:entry.activeStyle.arrowhead === "none" ? "none" : "end"}),frontEndpointStyle:PointStyle.None,fillColor:rgba(entry.activeStyle.fillColor,entry.activeStyle.fillOpacity)}),commit:(geometry,props)=>{
      if(disposed || options.readOnly || !active || !entry.store.root)return;
      mark();
      const note=entry.store.addBlock("affine:note",{xywh:JSON.stringify(geometry.box),index:gfx.layer.generateIndex(),displayMode:NoteDisplayMode.EdgelessOnly,background:props.fillColor,edgeless:{collapse:true,scale:1,style:{borderRadius:0,borderSize:Math.max(1,Number(props.strokeWidth)*.7),borderStyle:props.strokeStyle,shadowType:""}}},entry.store.root.id);
      const id=entry.store.addBlock("affine:paragraph",{text:new Text(),type:"text"},note);
      const {fillColor:_previewFill,...leaderProps}=props;
      const leader=gfx.surface?.addElement({...leaderProps,type:"connector",mode:ConnectorMode.Straight,source:{id:note},target:{position:[...geometry.tip]},walkthruCalloutKnee:[...geometry.knee],rough:false});
      if(!leader)return;
      const callout=notesCalloutFor(gfx,note);if(callout)refreshNotesCallout(callout.leader,callout.note);
      const dispatcherActive=std.event.active;std.event.active=false;settingTool=true;
      try {gfx.tool.setTool(DefaultTool);}finally {settingTool=false;}
      tool="select";subTool=null;activate();enterEditing(note);std.event.active=dispatcherActive;focusBlock(id);entry.store.captureSync();state();
    }});state();
  };
  const execute = (command: NotesCommand,args: NotesCommandArgs={}):boolean => {
    if (disposed || !active || options.readOnly || CAPABILITIES.commands[command] !== true) return false;
    if(command === "edit-text") {
      const model=selectedTextObject(),gfx=getGfx();if(!model)return false;
      cancelGesture();tool="text";subTool="body";activate();
      if(gfx && gfx.tool.currentToolName$.peek() !== "default") {settingTool=true;try {gfx.tool.setTool(DefaultTool);}finally {settingTool=false;}}
      focusBlock(model.id);state();return true;
    }
    if (["bold","italic","underline","strike"].includes(command)) {
      refreshNotesTextSelection(std,host);
      const editing=captureNotesEditSelection(std),[supported]=isFormatSupported(std.command.chain()).run();
      if(!supported)return false;
      mark();const [ok]=std.command.exec(toggleTextStyleCommand,{key:command as "bold"|"italic"|"underline"|"strike"});
      if(ok)restoreEditing(editing);
      entry.store.captureSync();state();return ok;
    }
    if(command.startsWith("align-")) {
      refreshNotesTextSelection(std,host);
      const selected=selectedTextModels(),editing=captureNotesEditSelection(std);
      if(!selected.length)return false;
      const alignment=notesAlignment(command.slice(6));
      mark();entry.store.transact(()=>{for(const model of selected)entry.store.updateBlock(model,{alignment});});
      restoreEditing(editing);entry.store.captureSync();state();return true;
    }
    if(command === "insert-callout") {cancelGesture();armCallout();return true;}
    if (command.startsWith("insert-")) return insertText(command.slice(7) as "body"|"title"|"inline"|"text-box",args.text);
    if (command.startsWith("list-")) return insertText(command.slice(5) as "bullet"|"number"|"check",args.text);
    if (command === "table-insert") {
      const rows=args.rows ?? 3,columns=args.columns ?? 3;
      if (!Number.isInteger(rows)||!Number.isInteger(columns)||rows<1||rows>30||columns<1||columns>20) return false;
      armPlacement("table",{rows,columns});return true;
    }
    if (command.startsWith("table-")) {
      const table=selectedTable();if(!table)return false;
      const {model,manager,selection}=table, data=selection?.data;
      const rows=manager.rows$.value,cols=manager.columns$.value;
      const row=args.index ?? (data?.type === "area" ? data.rowStartIndex : data?.type === "row" ? rows.findIndex(r=>r.rowId===data.rowId) : 0);
      const col=args.index ?? (data?.type === "area" ? data.columnStartIndex : data?.type === "column" ? cols.findIndex(c=>c.columnId===data.columnId) : 0);
      const rowCommand=command.startsWith("table-row-") || command === "table-delete-row";
      const columnCommand=command.startsWith("table-column-") || command === "table-delete-column";
      if(rowCommand && (!Number.isInteger(row)||row<0||row>=rows.length))return false;
      if(columnCommand && (!Number.isInteger(col)||col<0||col>=cols.length))return false;
      if(command === "table-column-width" && (!Number.isFinite(args.width)||args.width!<24||args.width!>10_000))return false;
      mark();
      if(command === "table-row-above")manager.addRow(row-1);
      else if(command === "table-row-below")manager.addRow(row);
      else if(command === "table-column-left")manager.addColumn(col-1);
      else if(command === "table-column-right")manager.addColumn(col);
      else if(command === "table-delete-row" && rows.length>1)manager.deleteRow(rows[row].rowId);
      else if(command === "table-delete-column" && cols.length>1)manager.deleteColumn(cols[col].columnId);
      else if(command === "table-column-width")manager.setColumnWidth(cols[col].columnId,args.width!);
      else if(command === "table-delete") { entry.store.deleteBlock(model);std.selection.clear(); }
      else return false;
      entry.store.captureSync();state();return true;
    }
    if(command === "delete-selection") {
      const gfx=getGfx(), elements=gfx?.selection.selectedElements ?? [],models=selectedModels().filter(m=>m.flavour !== "affine:page" && m.flavour !== "affine:surface");
      if(!elements.length&&!models.length)return false;mark();
      const calloutIds=new Set<string>();
      if(gfx) {
        const callouts=new Map<string,NonNullable<ReturnType<typeof notesCalloutFor>>>();
        for(const model of [...elements,...models]) {
          const callout=notesCalloutFor(gfx,model);if(!callout)continue;
          callouts.set(callout.note.id,callout);calloutIds.add(model.id);calloutIds.add(callout.note.id);calloutIds.add(callout.leader.id);
        }
        for(const callout of callouts.values())deleteNotesCallout(gfx,callout);
      }
      for(const element of elements)if(!calloutIds.has(element.id)&&!element.isLocked())gfx?.deleteElement(element.id);
      for(const model of models)if(!calloutIds.has(model.id)&&entry.store.getBlock(model.id))entry.store.deleteBlock(model);
      gfx?.selection.clear();std.selection.clear();entry.store.captureSync();state();return true;
    }
    return false;
  };
  const leaveTextEditing = () => {
    refreshNotesTextSelection(std,host);rememberWritingSelection();
    cancelGesture();pendingFocus=null;focusSequence++;
    const dispatcherActive=std.event.active;std.event.active=false;
    try {
      std.selection.clear();
      const selection=readonlyRoot.getSelection();
      if(selection?.anchorNode && host.contains(selection.anchorNode))selection.removeAllRanges();
      const focused=readonlyRoot.activeElement;
      if(focused instanceof HTMLElement && host.contains(focused))focused.blur();
    } finally {std.event.active=dispatcherActive;}
  };
  const setTool = (next:NotesTool,child?:NotesSubTool) => {
    if(disposed || !active || options.readOnly && next !== "select" && next !== "pan" || CAPABILITIES.tools[next] !== true || child && CAPABILITIES.tools[child] !== true)return;
    const gfx=getGfx();
    const creationTools:Partial<Record<NotesSubTool,string>>={rectangle:"walkthru-shape",ellipse:"walkthru-shape",arrow:"walkthru-shape",line:"walkthru-shape",pen:"brush",highlighter:"highlighter",eraser:"walkthru-eraser","text-box":"walkthru-place",callout:"walkthru-callout",inline:"walkthru-place"};
    const creation=child && (next === "shapes" || next === "draw" || next === "table" || next === "text" && (child === "text-box" || child === "callout")) ? creationTools[child] : undefined;
    const nativeTool=gfx?.tool.currentToolName$.peek();
    const armedParent=!child && (next === "shapes" || next === "draw") && subTool && creationTools[subTool] === nativeTool;
    // Selected-object settings can resemble a child without arming creation.
    // Only the same live native creation tool is a second-click deselection.
    if(tool === next && (armedParent || creation && subTool === child && nativeTool === creation)) {next="select";child=undefined;}
    if(next === "select" || next === "pan" || creation && child)leaveTextEditing();
    tool=next;subTool=child ?? null;
    if(next === "shapes" && child === "arrow")style={...style,...arrowStyle};
    activate();
    if(!gfx){state();return;}
    if(next === "text" && !child) {focusPrimary();return;}
    if(next === "table" && child) { armPlacement("table");return; }
    if(next === "text" && child === "text-box") { armPlacement("text-box");return; }
    if(next === "text" && child === "callout") { armCallout();return; }
    if(next === "text" && child && child !== "lists") {
      if(gfx.tool.currentToolName$.peek() !== "default") { settingTool=true;try {gfx.tool.setTool(DefaultTool);}finally {settingTool=false;} }
      insertText(child as "body"|"title"|"inline"|"bullet"|"number"|"check");state();return;
    }
    // Parent formatting menus retain DefaultTool selection. An explicit shape
    // or drawing child below still switches to its native creation tool.
    if(!child && (next === "shapes" || next === "draw") && gfx.tool.currentToolName$.peek() === "default") {subTool=selectedPrimitiveTool(next);activate();state();return;}
    if((next === "text" || next === "table") && gfx.tool.currentToolName$.peek() === "default") {state();return;}
    settingTool=true;
    try {
    if(next === "pan")gfx.tool.setTool(DefaultTool);
    else if(next === "select")gfx.tool.setTool(DefaultTool);
    else if(next === "shapes" && (child === "rectangle"||child === "ellipse"||child === "arrow"||child === "line"))gfx.tool.setTool(NotesShapeCreationTool,{kind:child,getProps:()=>({...surfaceStyle(child === "rectangle" || child === "ellipse" ? "shape" : "connector",entry.activeStyle),...(child === "line" ? {frontEndpointStyle:PointStyle.None,rearEndpointStyle:PointStyle.None} : {})})});
    else if(next === "draw" && child === "pen")gfx.tool.setTool(BrushTool);
    else if(next === "draw" && child === "highlighter") { if(style.width<8)style={...style,width:16,opacity:.4};activate();gfx.tool.setTool(HighlighterTool); }
    else if(next === "draw" && child === "eraser")gfx.tool.setTool(NotesEraserTool,{mode:style.eraserMode,size:style.eraserSize});
    else gfx.tool.setTool(DefaultTool);
    } finally { settingTool=false; }
    state();
  };
  const eraserShortcut = (event: KeyboardEvent) => {
    const target=event.target instanceof Element ? event.target : null;
    if(disposed || !active || options.readOnly || event.defaultPrevented || event.isComposing || event.key.toLowerCase()!=="e" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || target?.closest("input,textarea,select,[contenteditable=true],[role=menu],[role=dialog],[role=listbox]"))return;
    event.preventDefault();event.stopImmediatePropagation();
    if(tool!=="draw" || subTool!=="eraser" || getGfx()?.tool.currentToolName$.peek()!=="walkthru-eraser")setTool("draw","eraser");
  };
  const shortcutRoot=host.closest("[data-notes-document]") ?? host;
  shortcutRoot.addEventListener("keydown",eraserShortcut as EventListener,true);
  const setStyle = (patch:Partial<NotesStyle>) => {
    if(disposed || !active || options.readOnly)return;
    const next={...style,...patch};
    if(!/^#[\da-f]{6}$/i.test(next.color)||!/^#[\da-f]{6}$/i.test(next.fillColor)||!Number.isFinite(next.width)||next.width<.5||next.width>64||!Number.isFinite(next.opacity)||next.opacity<0||next.opacity>1||!Number.isFinite(next.fillOpacity)||next.fillOpacity<0||next.fillOpacity>1||!Number.isFinite(next.eraserSize)||next.eraserSize<1||next.eraserSize>128||next.lineStyle === "dot" || next.alignment !== undefined && !["left","center","right"].includes(next.alignment))return;
    style=next;
    if(patch.arrowhead !== undefined || patch.arrowEnds !== undefined)arrowStyle={arrowhead:style.arrowhead,arrowEnds:style.arrowEnds};
    activate();const gfx=getGfx(),elements=gfx?.selection.selectedElements ?? [],callout=notesSelectedCallout(gfx);
    if(callout || tool === "text" && subTool === "callout")calloutAppearance={color:style.color,width:style.width,opacity:style.opacity,fillColor:style.fillColor,fillOpacity:style.fillOpacity,lineStyle:style.lineStyle,arrowhead:style.arrowhead,arrowEnds:style.arrowhead === "none" ? "none" : "end"};
    if(callout && gfx && !callout.note.isLocked() && !callout.leader.isLocked() && ["color","opacity","width","fillColor","fillOpacity","lineStyle","arrowhead","arrowEnds"].some(key=>Object.hasOwn(patch,key))) {
      mark();gfx.updateElement(callout.leader,{...surfaceStyle("connector",{...style,arrowEnds:style.arrowhead === "none" ? "none" : "end"}),frontEndpointStyle:PointStyle.None});
      entry.store.updateBlock(callout.note,{background:rgba(style.fillColor,style.fillOpacity),edgeless:{...callout.note.props.edgeless,style:{...callout.note.props.edgeless.style,borderSize:Math.max(1,style.width*.7),borderStyle:style.lineStyle === "dash" ? StrokeStyle.Dash : StrokeStyle.Solid}}});entry.store.captureSync();
    } else if(elements.length){mark();for(const element of elements)if(!("flavour" in element)&&!element.isLocked())gfx?.updateElement(element,surfaceStyle(element.type,style));entry.store.captureSync();}
    if(patch.color !== undefined || patch.opacity !== undefined) {
      refreshNotesTextSelection(std,host);
      const editing=captureNotesEditSelection(std);
      const [supported]=isFormatSupported(std.command.chain()).run();
      if(supported) {
        mark();
        const payload={styles:{color:rgba(style.color,style.opacity)}};
        std.command.chain().try(chain=>[
          chain.pipe(getTextSelectionCommand).pipe(formatTextCommand,payload),
          chain.pipe(getBlockSelectionsCommand).pipe(formatBlockCommand,payload),
          chain.pipe(formatNativeCommand,payload),
        ]).run();
        restoreEditing(editing);
        entry.store.captureSync();
      }
    }
    if(tool === "draw" && subTool === "eraser")gfx?.tool.setTool(NotesEraserTool,{mode:style.eraserMode,size:style.eraserSize});
    for(const key of ["bold","italic","underline","strike"] as const)if(patch[key] !== undefined){const [active,result]=std.command.exec(getTextStyle);if(active && Boolean(result.textStyle?.[key]) !== patch[key])execute(key);}
    if(patch.alignment !== undefined)execute(`align-${patch.alignment}`);
    state();
  };
  const focusPrimary = () => {
    if(disposed || !active)return;
    if(options.readOnly) {host.focus();return;}
    cancelGesture();
    refreshNotesTextSelection(std,host);rememberWritingSelection();
    const gfx=getGfx();
    tool="text";subTool="body";activate();
    if(gfx && gfx.tool.currentToolName$.peek() !== "default") {
      settingTool=true;try {gfx.tool.setTool(DefaultTool);}finally {settingTool=false;}
    }
    std.event.active=true;
    const primary=primaryNote();
    const flowingModels:BlockModel[]=[];
    const collect=(model:BlockModel)=>{if(["affine:paragraph","affine:list"].includes(model.flavour))flowingModels.push(model);model.children.forEach(collect);};
    primary?.children.forEach(collect);
    const model=flowingModels.at(-1);
    if(primary && gfx)revealNotesPrimaryText(gfx.viewport,JSON.parse(primary.props.xywh) as [number,number,number,number]);
    const resumed=lastWritingSelection && restoreEditing(lastWritingSelection,new Map(),true);
    if(!resumed) {
      if(model)focusBlock(model.id);
      else if(primary) {mark();const id=entry.store.addBlock("affine:paragraph",{text:new Text()},primary.id);focusBlock(id);entry.store.captureSync();}
      else host.focus();
    }
    state();
  };
  const session: NotesEngineSession={
    insertMedia:(reference,blob)=>{
      const gfx=getGfx();
      if(disposed || !active || options.readOnly || !options.loadMedia || !gfx || !isNotesMediaReference(reference))return false;
      mark();
      if(!insertNotesMedia(gfx,reference,blob))return false;
      setTool("select");flush();state();return true;
    },
    setMode:async()=>{},
    setActive:next=>{
      if(disposed || next === active)return;
      if(!next) {
        host.querySelectorAll<HTMLMediaElement>("audio,video").forEach(player=>player.pause());
        refreshNotesTextSelection(std,host);rememberWritingSelection();
        cancelGesture();active=false;originArmed=false;std.event.active=false;focusSequence++;pendingFocus=null;rememberViewport();flush();
        settingTool=true;try {getGfx()?.tool.setTool(DefaultTool);}finally {settingTool=false;}
        tool="select";subTool=null;std.selection.clear();
        const selection=readonlyRoot.getSelection();if(selection?.anchorNode && host.contains(selection.anchorNode))selection.removeAllRanges();
        const focused=readonlyRoot.activeElement;if(focused instanceof HTMLElement && host.contains(focused))focused.blur();
      }
      active=next;std.event.active=next;
      if(next) {const gfx=getGfx(),saved=notesViewport(viewportId);gfx?.viewport.onResize();if(gfx && saved)gfx.viewport.setViewport(saved.zoom,saved.center,false);}
      state();
    },flush,setTool,execute,setStyle,
    zoomTo:zoom=>{if(Number.isFinite(zoom)){getGfx()?.viewport.setZoom(Math.max(.1,Math.min(4,zoom)),undefined,false);state();}},
    fit:()=>{
      const gfx=getGfx();if(disposed || !active || !gfx)return;
      const origin=notesViewportOrigin(gfx.viewport),primary=entry.store.getModelsByFlavour("affine:note").find((model):model is NoteBlockModel=>model instanceof NoteBlockModel && model.props.displayMode !== NoteDisplayMode.EdgelessOnly);
      const viewport=notesFitWidthViewport(primary ? JSON.parse(primary.props.xywh) as [number,number,number,number] : [origin[0]+32,origin[1]+32,notesFlowWidth(host.clientWidth),160],gfx.viewport.width,gfx.viewport.height,origin);
      gfx.viewport.setViewport(viewport.zoom,viewport.center,false);state();
    },
    home:()=>{
      const gfx=getGfx();if(disposed || !active || !gfx)return;
      const viewport=notesHomeViewport(gfx.viewport.width,gfx.viewport.height,gfx.viewport.zoom,notesViewportOrigin(gfx.viewport));
      gfx.viewport.setViewport(viewport.zoom,viewport.center,false);state();
    },
    undo:()=>{if(!disposed&&active&&!options.readOnly){finishNotesErasing(getGfx()!);mark(false);entry.store.undo();state();}},redo:()=>{if(!disposed&&active&&!options.readOnly){finishNotesErasing(getGfx()!);mark(false);entry.store.redo();state();}},
    focus:focusPrimary,
    getContent:()=>snapshot(entry),getState,
    applyContent:async content=>{
      if(disposed)return;const validated=validateSnapshot(content);if(content===snapshot(entry))return;
      if(entry.refs>1)throw new Error("Close other views before replacing the Notes document.");
      flush();cleanupView();entry.listeners.delete(updated);destroyEntry(`${entry.store.readonly ? "readonly" : "editable"}:${options.id}`,entry);
      entry=acquire(options.id,validated,!!options.readOnly,host.clientWidth);entry.workspace.setMediaLoader(options.loadMedia);entry.listeners.add(updated);input=false;inputRevision=undefined;originArmed=false;lastWritingSelection=undefined;await mount();
    },
    dispose:()=>{if(disposed)return;cancelGesture();flush();disposed=true;statePublisher.dispose();shortcutRoot.removeEventListener("keydown",eraserShortcut as EventListener,true);for(const name of ["keydown","keyup","keypress"])host.removeEventListener(name,mediaKeyboard);token++;pendingFocus=null;disposeLifecycleFlush();disposeMiddleNavigationGuard();disposePointerCancellation();disposeConnectorCancellation();disposeChecklistAccessibility();cleanupView();entry.listeners.delete(updated);release(options.id,entry);for(const name of readonlyEvents)readonlyRoot.removeEventListener(name,readonlyInput,true);readonlyRoot.removeEventListener("keydown",pendingTextInput,true);readonlyRoot.removeEventListener("keydown",cancelFormattingRestoration,true);readonlyRoot.removeEventListener("pointerdown",cancelPendingFocus,true);readonlyRoot.removeEventListener("pointerup",endPointer,true);readonlyRoot.removeEventListener("pointercancel",endPointer,true);readonlyRoot.removeEventListener("pointermove",movePointer,true);host.removeEventListener("beforeinput",armInput,true);host.removeEventListener("keydown",tableTab,true);host.removeEventListener("pointerdown",armInput,true);host.removeEventListener("paste",preventMedia,true);host.removeEventListener("drop",preventMedia,true);host.replaceChildren();host.classList.remove("walkthru-notes-engine","affine-page-viewport","affine-edgeless-viewport");},
  };
  try { await mount(); return session; } catch(error) { session.dispose(); throw error; }
}
const factory: NotesEngineFactory={create,canImportLegacy};
if(typeof window !== "undefined")window.WalkthruNotesEngine=factory;
export default factory;
