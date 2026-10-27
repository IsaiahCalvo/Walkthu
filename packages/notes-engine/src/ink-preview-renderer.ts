import { ElementRendererIdentifier, type ElementRenderer } from "@blocksuite/affine-block-surface";
import { DefaultTheme } from "@blocksuite/affine-model";
import type { ExtensionType } from "@blocksuite/store";
import type { NotesInkElementModel } from "./ink-model";
import { inkErasePreview } from "./ink-preview";

const renderInk: ElementRenderer<NotesInkElementModel> = (model, ctx, matrix, renderer) => {
  const { w, h, rotate } = model;
  ctx.save();
  ctx.setTransform(matrix.translateSelf(w / 2, h / 2).rotateSelf(rotate).translateSelf(-w / 2, -h / 2));
  ctx.fillStyle = renderer.getColorValue(model.color, model.type === "highlighter" ? DefaultTheme.hightlighterColor : DefaultTheme.black, true);
  const retained = new Path2D(model.commands), original = inkErasePreview(model);
  if (original !== undefined) {
    // Clip the faded original to the erased area; retained ink keeps its opacity.
    ctx.save();
    const erased = new Path2D(model.commands);
    erased.rect(-1, -1, w + 2, h + 2);
    ctx.clip(erased, "evenodd"); ctx.globalAlpha *= .3;
    ctx.fill(new Path2D(original)); ctx.restore();
  }
  ctx.fill(retained); ctx.restore();
};

export const notesInkPreviewRendererExtension: ExtensionType = {
  setup: di => {
    di.override(ElementRendererIdentifier("brush"), () => renderInk);
    di.override(ElementRendererIdentifier("highlighter"), () => renderInk);
  },
};
