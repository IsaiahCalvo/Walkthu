import type { BlockStdScope } from "@blocksuite/std";

/** Refresh an owned DOM range before native keymaps or toolbar commands use it. */
export function refreshNotesTextSelection(std:BlockStdScope,host:HTMLElement) {
  if(std.store.readonly || std.selection.value.some(selection=>selection.type === "block"))return false;
  const native=host.ownerDocument.getSelection();
  if(!native?.rangeCount || !native.anchorNode || !native.focusNode)return false;
  const range=native.getRangeAt(0);
  if(!host.contains(range.startContainer) || !host.contains(range.endContainer))return false;
  const start=std.range.getClosestBlock(range.startContainer),end=std.range.getClosestBlock(range.endContainer);
  if(!start || !end || ![start,end].every(block=>["affine:paragraph","affine:list"].includes(block.model.flavour)))return false;
  const reversed=native.anchorNode === native.focusNode
    ? native.anchorOffset>native.focusOffset
    : !!(native.anchorNode.compareDocumentPosition(native.focusNode)&Node.DOCUMENT_POSITION_PRECEDING);
  if(!std.range.rangeToTextSelection(range,reversed))return false;
  // The native range manager keeps from/to endpoints and direction, so its
  // normal selected-model command still controls multi-block ordering.
  std.range.syncRangeToTextSelection(range,reversed);
  return true;
}
