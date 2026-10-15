import { StdIdentifier, type BlockStdScope } from "@blocksuite/std";
import { RangeManager } from "@blocksuite/std/inline";
import { GfxController } from "@blocksuite/std/gfx";
import type { ExtensionType } from "@blocksuite/store";
import { notesSelectionOwner } from "./edit-selection";

/** Table cells own an independent native range, excluded from block selection. */
export function ownsNotesTableRange(std: BlockStdScope): boolean {
  if(!std.event.active || std.store.readonly)return false;
  const host=std.host,root=host.ownerDocument,focused=root.activeElement;
  if(!(focused instanceof HTMLElement) || !focused.isContentEditable || !host.contains(focused))return false;
  const table=focused.closest("affine-table[data-range-sync-exclude='true']");
  if(!table)return false;
  const id=table.getAttribute("data-block-id");
  if(!id || !std.selection.value.some(selection=>selection.type === "table" && selection.blockId === id))return false;
  const gfx=std.get(GfxController);
  if(!gfx.selection.editing || gfx.tool.currentToolName$.peek() !== "default")return false;
  const selection=root.getSelection();
  return !!selection?.rangeCount && !!selection.anchorNode && !!selection.focusNode && focused.contains(selection.anchorNode) && focused.contains(selection.focusNode);
}

class NotesTableRangeManager extends RangeManager {
  private disposed=false;
  override clear() {
    // A delayed cursor/surface selection notification can ask the block range
    // binding to clear after a cell has focused. Preserve the excluded cell's
    // own range; ordinary block/tool changes still use the native clear path.
    if(!this.disposed && ownsNotesTableRange(this.std))return;
    super.clear();
  }
  override set(range: Range) {
    const owner=!this.disposed && this.std.event.active && !this.std.store.readonly
      && this.std.host.contains(range.startContainer) && this.std.host.contains(range.endContainer)
      ? notesSelectionOwner(this.std.host.ownerDocument) : undefined;
    super.set(range);
    // Native block-range callbacks can run after the command's own restoration.
    if(owner?.isConnected)owner.focus({preventScroll:true});
  }
  override unmounted() {this.disposed=true;super.unmounted();}
}

export const notesTableRangeExtension: ExtensionType = {
  // std.range resolves the class provider; its existing lifecycle identifier
  // delegates to that same provider, so both paths share the guarded instance.
  setup: di => di.addFactory(RangeManager, provider => new NotesTableRangeManager(provider.get(StdIdentifier)), {override:true}),
};
