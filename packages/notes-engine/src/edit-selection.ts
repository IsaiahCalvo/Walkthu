import { TextSelection, type BlockStdScope, type TextSelectionProps } from "@blocksuite/std";
import { getRichTextByModel } from "@blocksuite/affine/rich-text";
import type { Viewport } from "@blocksuite/std/gfx";

export type NotesEditSelection = TextSelectionProps;

export function copyNotesEditSelection(selection: NotesEditSelection): NotesEditSelection {
  return { from: { ...selection.from }, to: selection.to ? { ...selection.to } : null, reverse: !!selection.reverse };
}

/** Resolve durable model endpoints after a paragraph/list model replacement. */
export function remapNotesEditSelection(
  selection: NotesEditSelection,
  replacements: ReadonlyMap<string, string>,
  textLength: (id: string) => number | undefined,
): NotesEditSelection | undefined {
  const point = (value: NotesEditSelection["from"]) => {
    const blockId = replacements.get(value.blockId) ?? value.blockId, length = textLength(blockId);
    if (length === undefined || !Number.isFinite(length) || length < 0) return undefined;
    const index = Math.max(0, Math.min(value.index, length));
    return { blockId, index, length: Math.max(0, Math.min(value.length, length - index)) };
  };
  const from = point(selection.from), to = selection.to ? point(selection.to) : null;
  if (!from || selection.to && !to) return undefined;
  return { from, to: to ?? null, reverse: !!selection.reverse };
}

export function captureNotesEditSelection(std: BlockStdScope): NotesEditSelection | undefined {
  const selection = std.selection.find(TextSelection);
  return selection ? copyNotesEditSelection(selection) : undefined;
}

export function notesSelectionOwner(root: Document): HTMLElement | undefined {
  const focused=root.activeElement as HTMLElement|null;
  return focused?.closest?.("[data-notes-selection-owner]") && typeof focused.focus === "function" ? focused : undefined;
}

function editingHost(root: HTMLElement, host: HTMLElement): HTMLElement {
  let target=root;
  for(let parent=root.parentElement;parent && host.contains(parent);parent=parent.parentElement) {
    const editable=parent.getAttribute("contenteditable");
    if(editable === "false")break;
    if(editable === "true")target=parent;
  }
  return target;
}

/** Focus the real editable target and restore offsets, range and direction. */
export function restoreNotesEditSelection(std: BlockStdScope, value: NotesEditSelection, focus = true, owner?: HTMLElement): boolean {
  const heldOwner=!focus ? owner ?? (std.host?.ownerDocument ? notesSelectionOwner(std.host.ownerDocument) : undefined) : undefined;
  const selection = std.selection.create(TextSelection, value);
  std.selection.setGroup("note", [selection]);
  const range = std.range.textSelectionToRange(selection);
  const focusId = value.reverse ? value.from.blockId : (value.to?.blockId ?? value.from.blockId);
  const rich = getRichTextByModel(std, focusId), root = rich?.inlineEditor?.rootElement;
  if (!range || !root?.isConnected) return false;
  if(focus)(std.host ? editingHost(root,std.host) : root).focus({ preventScroll: true });
  std.event.active = true;
  std.range.set(range);
  const native = root.ownerDocument.getSelection();
  if (value.reverse && native?.setBaseAndExtent) native.setBaseAndExtent(range.endContainer, range.endOffset, range.startContainer, range.startOffset);
  if (!value.to) rich?.inlineEditor?.setInlineRange({ index: value.from.index, length: value.from.length });
  // Chromium selection APIs may focus the editable host even without focus().
  // Preserve the actual control owning keyboard formatting through all writes.
  const preserved=heldOwner ?? (!focus ? notesSelectionOwner(root.ownerDocument) : undefined);
  if(preserved?.isConnected)preserved.focus({preventScroll:true});
  return true;
}

type Rect = Pick<DOMRect, "left" | "top" | "right" | "bottom">;

export function notesCaretShift(caret: Rect, visible: Rect, scale: number): [number, number] {
  if (![caret.left,caret.top,caret.right,caret.bottom,visible.left,visible.top,visible.right,visible.bottom,scale].every(Number.isFinite) || scale <= 0 || visible.right <= visible.left || visible.bottom <= visible.top) return [0,0];
  return [
    (caret.left < visible.left ? caret.left-visible.left : caret.right > visible.right ? caret.right-visible.right : 0) / scale,
    (caret.top < visible.top ? caret.top-visible.top : caret.bottom > visible.bottom ? caret.bottom-visible.bottom : 0) / scale,
  ];
}

/** Keep the active insertion point above the touch accessory and keyboard. */
export function revealNotesEditingCaret(host: HTMLElement, viewport: Viewport) {
  const root=host.ownerDocument,selection=root.getSelection();
  if(!selection?.focusNode || !host.contains(selection.focusNode) || !selection.rangeCount)return;
  const range=root.createRange();
  range.setStart(selection.focusNode,selection.focusOffset);range.collapse(true);
  const caret=range.getBoundingClientRect(),bounds=host.getBoundingClientRect(),window=root.defaultView;
  if(caret.height <= 0 || bounds.width <= 0 || bounds.height <= 0)return;
  const visual=window?.visualViewport,coarse=window?.matchMedia?.("(pointer: coarse)").matches;
  // Safari can report its keyboard pan as both scrollY and offsetTop. DOM
  // rectangles already include that scroll; pageTop gives the shared origin.
  const visibleLeft=visual && Number.isFinite(visual.pageLeft) ? visual.pageLeft-(window?.scrollX ?? 0) : visual?.offsetLeft ?? 0;
  const visibleTop=visual && Number.isFinite(visual.pageTop) ? visual.pageTop-(window?.scrollY ?? 0) : visual?.offsetTop ?? 0;
  const left=Math.max(bounds.left,visibleLeft)+12,top=Math.max(bounds.top,visibleTop)+12;
  const right=Math.min(bounds.right,visual ? visibleLeft+visual.width : window?.innerWidth ?? bounds.right)-12;
  const reserve=coarse ? Math.min(108,Math.max(12,bounds.height-caret.height-24)) : 16;
  const bottom=Math.min(bounds.bottom,visual ? visibleTop+visual.height : window?.innerHeight ?? bounds.bottom)-reserve;
  const [dx,dy]=notesCaretShift(caret,{left,top,right,bottom},viewport.zoom*viewport.viewScale);
  if(dx || dy)viewport.setViewport(viewport.zoom,[viewport.centerX+dx,viewport.centerY+dy],false);
}

export function installNotesCaretVisibility(host: HTMLElement, getViewport: () => Viewport | null, canRun: () => boolean) {
  const root=host.ownerDocument,window=root.defaultView,visual=window?.visualViewport;
  let frame: number | undefined,disposed=false;
  let lastNode: Node | null = null,lastOffset=-1;
  const request=()=>{
    if(disposed || frame !== undefined || !window || !canRun())return;
    frame=window.requestAnimationFrame(()=>{frame=undefined;const viewport=getViewport();if(!disposed && canRun() && viewport)revealNotesEditingCaret(host,viewport);});
  };
  const selectionChanged=()=>{
    const selection=root.getSelection(),node=selection?.focusNode ?? null,offset=selection?.focusOffset ?? -1;
    if(node === lastNode && offset === lastOffset)return;
    lastNode=node;lastOffset=offset;request();
  };
  root.addEventListener("selectionchange",selectionChanged);
  // Dialog expansion and rail layout finish after Safari's viewport resize.
  const resize=window?.ResizeObserver ? new window.ResizeObserver(request) : null;
  resize?.observe(host);
  visual?.addEventListener("resize",request);visual?.addEventListener("scroll",request);
  return ()=>{
    disposed=true;if(frame !== undefined)window?.cancelAnimationFrame(frame);
    root.removeEventListener("selectionchange",selectionChanged);
    resize?.disconnect();
    visual?.removeEventListener("resize",request);visual?.removeEventListener("scroll",request);
  };
}
