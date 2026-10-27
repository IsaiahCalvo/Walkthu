import { StoreExtensionManager, ViewExtensionManager } from "@blocksuite/affine/ext-loader";
import { FoundationStoreExtension } from "@blocksuite/affine/foundation/store";
import { FoundationViewExtension } from "@blocksuite/affine/foundation/view";
import { RootStoreExtension } from "@blocksuite/affine/blocks/root/store";
import { RootViewExtension } from "@blocksuite/affine/blocks/root/view";
import { SurfaceStoreExtension } from "@blocksuite/affine/blocks/surface/store";
import { SurfaceViewExtension } from "@blocksuite/affine/blocks/surface/view";
import { NoteStoreExtension } from "@blocksuite/affine/blocks/note/store";
import { NoteViewExtension } from "@blocksuite/affine/blocks/note/view";
import { ParagraphStoreExtension } from "@blocksuite/affine/blocks/paragraph/store";
import { ParagraphViewExtension } from "@blocksuite/affine/blocks/paragraph/view";
import { ListStoreExtension } from "@blocksuite/affine/blocks/list/store";
import { ListViewExtension } from "@blocksuite/affine/blocks/list/view";
import { TableStoreExtension } from "@blocksuite/affine/blocks/table/store";
import { TableViewExtension } from "@blocksuite/affine/blocks/table/view";
import { EdgelessTextStoreExtension } from "@blocksuite/affine/blocks/edgeless-text/store";
import { EdgelessTextViewExtension } from "@blocksuite/affine/blocks/edgeless-text/view";
import { BrushStoreExtension } from "@blocksuite/affine/gfx/brush/store";
import { BrushViewExtension } from "@blocksuite/affine/gfx/brush/view";
import { ShapeStoreExtension } from "@blocksuite/affine/gfx/shape/store";
import { ShapeViewExtension } from "@blocksuite/affine/gfx/shape/view";
import { ConnectorStoreExtension } from "@blocksuite/affine/gfx/connector/store";
import { ConnectorViewExtension } from "@blocksuite/affine/gfx/connector/view";
import { TextStoreExtension } from "@blocksuite/affine/gfx/text/store";
import { TextViewExtension } from "@blocksuite/affine/gfx/text/view";
import { PointerViewExtension } from "@blocksuite/affine/gfx/pointer/view";
import { NoteViewExtension as NoteToolViewExtension } from "@blocksuite/affine/gfx/note/view";
import { InlinePresetStoreExtension } from "@blocksuite/affine/inlines/preset/store";
import { InlinePresetViewExtension } from "@blocksuite/affine/inlines/preset/view";
import { DefaultInlineManagerExtension, BoldInlineSpecExtension, ItalicInlineSpecExtension, UnderlineInlineSpecExtension, StrikeInlineSpecExtension, CodeInlineSpecExtension, BackgroundInlineSpecExtension, ColorInlineSpecExtension } from "@blocksuite/affine/inlines/preset";
import { LinkStoreExtension } from "@blocksuite/affine/inlines/link/store";
import { LinkViewExtension } from "@blocksuite/affine/inlines/link/view";
import { LinkInlineSpecExtension } from "@blocksuite/affine/inlines/link";
import type { AffineTextAttributes } from "@blocksuite/affine/shared/types";
import { StdIdentifier } from "@blocksuite/std";
import { InlineManager } from "@blocksuite/std/inline";
import { BlockSchemaIdentifier, type ExtensionType } from "@blocksuite/store";
import { ParagraphBlockSchema, ListBlockSchema, RootBlockSchema } from "@blocksuite/affine/model";
import { withNotesAlignment } from "./paragraph-alignment";
import { withNotesCanvasOrigin } from "./canvas-session";
import { DragHandleViewExtension } from "@blocksuite/affine/widgets/drag-handle/view";
import { PageDraggingAreaViewExtension } from "@blocksuite/affine/widgets/page-dragging-area/view";
import { EdgelessDraggingAreaViewExtension } from "@blocksuite/affine/widgets/edgeless-dragging-area/view";
import { ViewportOverlayViewExtension } from "@blocksuite/affine/widgets/viewport-overlay/view";
import { EdgelessSelectedRectViewExtension } from "@blocksuite/affine-widget-edgeless-selected-rect/view";
import { notesConnectorCurveExtension, notesConnectorModelExtension } from "./connector-curve";
import { notesMediaStoreProviders, notesMediaViewProviders } from "./media";

// The published preset manager also requires several embedded-object specs.
// Notes has a deliberately smaller schema; provide its native text manager
// through the public DI identifier without registering unsupported embeds.
const safeMarkdown = new Set(["bolditalic","bold","italic","strikethrough","underthrough","code","link","heading","list"]);
class NotesInlineManager extends InlineManager<AffineTextAttributes> {
  override get markdownMatches() { return super.markdownMatches.filter(match=>safeMarkdown.has(match.name)); }
}
export const notesInlineManagerExtension: ExtensionType = {
  setup: di => di.override(DefaultInlineManagerExtension.identifier,provider=>new NotesInlineManager(
    provider.get(StdIdentifier),true,
    ...[BoldInlineSpecExtension,ItalicInlineSpecExtension,UnderlineInlineSpecExtension,StrikeInlineSpecExtension,CodeInlineSpecExtension,BackgroundInlineSpecExtension,ColorInlineSpecExtension,LinkInlineSpecExtension].map(spec=>provider.get(spec.identifier))
  )),
};

const notesAlignmentSchemaExtension: ExtensionType = {
  setup: di => {
    for (const schema of [ParagraphBlockSchema, ListBlockSchema]) {
      di.override(BlockSchemaIdentifier(schema.model.flavour), () => withNotesAlignment(schema));
    }
    di.override(BlockSchemaIdentifier(RootBlockSchema.model.flavour), () => withNotesCanvasOrigin(RootBlockSchema));
  },
};

// Explicit published providers: no test workspace or internal all-features helpers.
export const storeExtensions = new StoreExtensionManager([
  FoundationStoreExtension, RootStoreExtension, SurfaceStoreExtension, NoteStoreExtension,
  ParagraphStoreExtension, ListStoreExtension, TableStoreExtension, EdgelessTextStoreExtension,
  BrushStoreExtension, ShapeStoreExtension, ConnectorStoreExtension, TextStoreExtension,
  InlinePresetStoreExtension, LinkStoreExtension, ...notesMediaStoreProviders,
]).get("store").concat(notesAlignmentSchemaExtension, notesConnectorModelExtension, notesConnectorCurveExtension);

export const viewExtensions = new ViewExtensionManager([
  FoundationViewExtension, RootViewExtension, SurfaceViewExtension, NoteViewExtension,
  ParagraphViewExtension, ListViewExtension, TableViewExtension, EdgelessTextViewExtension,
  BrushViewExtension, ShapeViewExtension, ConnectorViewExtension, TextViewExtension,
  PointerViewExtension, NoteToolViewExtension, InlinePresetViewExtension, LinkViewExtension,
  DragHandleViewExtension, PageDraggingAreaViewExtension,
  EdgelessDraggingAreaViewExtension, EdgelessSelectedRectViewExtension, ViewportOverlayViewExtension, ...notesMediaViewProviders,
]);

viewExtensions.configure(ParagraphViewExtension, {
  getPlaceholder: model => model.props.type === "text" ? "Start typing…"
    : model.props.type === "quote" ? "" : `Heading ${model.props.type.slice(1)}`,
});
