"use client";

// StrokeLayer mounts portal-style into each [data-page-key] wrapper, mirroring
// the PinLayer pattern (apps/web/src/components/viewer/pin-layer/pin-layer.tsx
// `PortalToPageWrapper`). Each page gets its own SVG that fills 100% × 100%.
//
// Pointer-events:
//   - active tool === "pen" | "highlighter": SVG layer captures pointerdown /
//     pointermove / pointerup → builds a stroke and persists on pointerup.
//   - active tool === "eraser": partial drags preview cookie-cut geometry;
//     entire mode deletes the chosen saved stroke.
//   - select: narrow HTML hit regions stay interactive; the SVG passes through.
//   - other tools: pointer-events:none so PinLayer / smart-delete still work.
//
import { getPagePins } from "../comments/page-pins-store";
import { usePageGridStep } from "../page-grid";
import { CloseIcon } from "@/components/ui/action-icons";
import { watchPageWrappers } from "../pin-layer/page-wrapper-targets";
import {
  LONG_PRESS_MOVE_CANCEL_PX,
  isBrowserFingerPress,
  longPressMayArm,
  useTouchLongPress,
  type LongPress,
} from "../touch-long-press";
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type FocusEvent as ReactFocusEvent,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { ptToPagePx } from "../markup-units";
import { registerPageMarkHits } from "../blank-page-double-tap";
import { usePageOrderDisplay } from "../page-order-display";
import { useCanvasPageActions } from "../canvas-page-actions";
import { CanvasContextMenu, type CanvasMenuAction, type CanvasMenuItem } from "../canvas-context-menu";
import { BlankPageDialog } from "../blank-page-dialog";
import { TemplatePageDialog, addTemplatePage } from "../template-page-dialog";
import type { SheetPageActions } from "../floor-rail-sheets-panel";
import { useImportedPaste } from "./use-imported-paste";
import { TOAST, TOAST_ACTION, TOAST_ERROR } from "@/components/toast-look";
import { StackedToast } from "@/components/toast-stack";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import { applyToPagesToast } from "@/vendor/survey-viewer/src/utils/applyToPages.js";
import { hasPassedShapeDragThreshold } from "@/vendor/survey-viewer/src/utils/dragThreshold.js";
import { groupResizeMinimumScale } from "@/vendor/survey-viewer/src/utils/groupResize.js";
import { MIN_RESIZE_PAGE_UNITS } from "@/vendor/survey-viewer/src/utils/resizeMinimum.js";
import { isSelectionBarDocked, setSelectionBarDocked } from "@/vendor/survey-viewer/src/utils/selectionBarDock.js";
import { focusPanelBox } from "../properties-panel/focus-panel-box";
import { canFlipMark, flipMarks } from "../selection/flip-marks";
import { ApplyToPagesDialog } from "./apply-to-pages-dialog";
import { shouldIgnoreViewerHotkeyTarget } from "../viewer-hotkeys";
import { hasBlockingEscapeOverlay } from "../use-viewer-tool-state";
import { isCoarse } from "../selection/use-live-text-pick";
import { usePickPresence } from "../selection/pick-presence";
import { replaceMarkSelection } from "../selection/replace-mark-selection";
import { quickEditActions } from "../quick-edit-actions";
import { pageMenuRows, selectPageText } from "./page-menu-rows";
import {
  copyMarks,
  markBounds,
  markCanCopy,
  isPasteInPlaceKey,
  markClipboardCommand,
  marksForPage,
  marksPastedInPlace,
  marksBounds,
  movingBounds,
  pastedMarks,
  readCopiedMarks,
  IMPORTED_PASTE_HINT,
  shiftMark,
  duplicatedMarks,
  duplicateStep,
  subscribeCopiedMarks,
  type CopiedMark,
  type MarkClipboardCommand,
} from "./mark-clipboard";
import {
  ALIGN_MENU,
  DISTRIBUTE_MENU,
  isNoopPlan,
  planAlign,
  planDistribute,
  type AlignMode,
  type DistributeMode,
} from "./align-marks";
import { isWebFeatureOn } from "@/lib/release-channel";
import { PropertiesPanel } from "../properties-panel/properties-panel";
import {
  PROPERTIES_APPLY_EVENT,
  setPropertiesPanelOpen,
  type PropertiesApplyDetail,
} from "../properties-panel/properties-panel-store";
import { createPortal, flushSync } from "react-dom";
import { useViewportActivePageKey } from "./use-viewport-active-page-key";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  restackSelection,
  restackedOrder,
  sortByStackOrder,
  type AnnotationMutationRow,
} from "@/lib/annotation-mutation";
import type {
  AnnotationRecord as ServerAnnotationRecord,
  FloorRecord,
} from "@/lib/walkthroughs";
import {
  WALKTHROUGH_VIEWER_INTERACTION_EVENT,
  addWalkthroughEventListener,
  addWalkthroughSignalListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";
import { useIsReadonly, useViewerMode } from "../viewer-mode";
import { FINISH_DRAFTS_EVENT } from "@/lib/finish-typing";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { useViewerActiveState } from "../viewer-active-state";
import type { ToolId } from "../viewer-toolbar";
import {
  selectionBBox,
  transformStroke,
  type SelectionBBox,
  type StrokeTransform,
} from "../selection/stroke-selection-model";
import { DimensionHandles } from "../selection/dimension-handles";
import { CounterPin } from "../counter/counter-pin";
import { CounterTurnHandle, useCounterPlacement } from "../counter/counter-placement";
import { COUNTER_MIN_SIZE_PT, counterBoxStroke, counterFromBox } from "@/lib/counter-marks";
import { useCounterEdits, useNumberedCounters } from "../counter/use-counter-edits";
import { deviceCanHover } from "@/vendor/survey-viewer/src/utils/panTextSelect.js";
import { liveDragPaint, useTextHighlightMode } from "@/vendor/survey-viewer/src/hooks/useTextHighlightMode.js";
import { AREA_REDACT_MIN_PX, AreaRedactBox } from "../insert-tools/area-redact-box";
import { linkRequests, redactionRequests } from "../insert-tools/insert-requests";
import { useRedactionAsks } from "../insert-tools/use-redaction-asks";
import { MarkLinks } from "../insert-tools/mark-links";
import { isTextLink } from "@/lib/link-marks";
import { LinkBox, linkPreviewLook } from "../insert-tools/link-box";
import { useMarkRequests } from "../insert-tools/use-mark-requests";
import { StrokeResizeHandles, StrokePointHandles } from "../selection/stroke-resize-handles";
import { EraserHalos } from "./eraser-halos";
import { fullEraserSweep } from "./full-eraser";
import { strokeHitPaths, strokeHitSlop } from "../selection/stroke-hit-paths";
import { getAdaptiveSelectionHandleSpec } from "../selection/selection-handle-visibility";
import { pressOnLayer, startsNextLine } from "../selection/next-line-press";
import { POLY_SIDE_REACH_PX, PolyVertexHandles } from "../selection/poly-vertex-handles";
import { useVertexPick, type PolySideSpot } from "../selection/use-vertex-pick";
import { VertexMenu } from "../selection/vertex-menu";
import { useSelectionMode } from "../selection/selection-mode";
import { marksHidden, subscribeMarksHidden } from "../marks-hidden";
import {
  clientPointInSvg,
  findHitAnnotationIdAtPoint,
  screenToLocalScale,
  cornerKeepsProportions,
  transformForSession,
  type ResizeHandle,
  type TransformSession,
} from "../selection/stroke-transform-interaction";
import { SelectionQuickBar, type QuickBarStylePatch } from "../selection/selection-quick-bar";
import { useMarkAuthors } from "../selection/mark-authors";
import type { ColourChangeMeta } from "../markup-style-controls";
import { groupPaintChange, takesStyle } from "../selection/group-style";
import { hasRoomUpDown, quickBarMark, quickBarPick, restyledByBar, restyledMark } from "../selection/quick-bar-pick";
import {
  clampHandleScale,
  HANDLE_RING,
  PICK_FRAME_FILL,
  rotateHandleStyle,
  RotateGlyph,
  SelectionLockBadge,
  suiteHandleScale,
  type HandleLook,
} from "../selection/selection-handle-look";
import {
  cloudSelectionFrame,
  GROUP_FRAME_OPACITY,
  suiteSelectionFrame,
  unionSelectionBox,
} from "../selection/suite-selection-frame";
import { isCopyDragEvent, useMoveModifierHeld } from "../selection/move-modifier";
import type { GripPress } from "../selection/handle-pair";
import { MoveGrip } from "../selection/move-grip";
import { usePdfPickGrip } from "../selection/pdf-pick-grip";
import {
  holdPick,
  holdPickOnEveryPage,
  nodesPicked,
  registerPickMover,
  duplicatePickedPdfMarks,
  pdfMarksPicked,
  pickedOn,
  removePickedPdfMarks,
  restylePickedPdfMarks,
  unionPickBox,
  usePickedOn,
  usePublishCount,
  type PickBox,
  type PickMover,
} from "../selection/pick-move";
import { beginAreaSelectFromMark, cancelAreaSelect } from "../selection/area-select-press";
import {
  canGrabPick,
  canPickMark,
  doubleClickEditsText,
  picksOwnGroup,
  picksWhenDrawn,
  toolAfterPlacing,
  toolPress,
  toolSwitchDropsPick,
} from "../selection/tool-press-rules";
import { boxDragMoveKind } from "@/vendor/survey-viewer/src/utils/boxDragMove.js";
import { useInputKind } from "@/lib/input-kind";
import { dashCap, isClosedShape } from "@/lib/line-dash";
import { changedStylePatch } from "./changed-style-patch";
import {
  groupHandlesAllowed,
  groupNeedsUniformScale,
  groupResizeTransform,
  groupRotateTransform,
  isPointInBoxes,
  markTurnedBox,
  modifierMoveZone,
  transformGroup,
  transformGroupMember,
} from "../selection/group-transform";
import { variableWidthPreviewD, type PenType } from "@/lib/markup-geometry/pen-types";
import { roundPenFactors, variablePenInk, type LivePenSample } from "@/lib/markup-geometry/pen-width";
import { type CanonicalAnnotationStroke, type StrokeGeometry } from "./geometry-eraser";
import {
  calloutBoxRing,
  calloutKnee,
  calloutKneeAfter,
  draggedCalloutOrigin,
  calloutTip,
  withCalloutLeader,
  withNewCalloutLeader,
} from "./callout-leader";
import {
  pointsToSvgPath,
  ellipseSvgPath,
  rectSvgPath,
  segmentsToSvgPath,
  type StrokePoint,
} from "./stroke-path";
import {
  HIGHLIGHTER_DEFAULT,
  PEN_DEFAULT,
  POINT_LOG_EVERY_N,
  annotationHydrationSummary,
  annotationPageKey,
  enumerateStrokeLayerPages,
  isDrawingTool,
  isStrokeLayerTool,
  isSameMark,
  savedMarkId,
  type LiveStroke,
  type UndoneMarks,
} from "./stroke-layer-model";
import { useLiveStrokeState } from "./use-live-stroke-state";
import { useAnnotationHistoryActions, useShowHistoryStep, type OfflineReplay } from "./use-annotation-history-actions";
import {
  historyCommandForCreate,
  joinCreateCommands,
  historyCommandForSavedMutation,
  marksBeforeStep,
  syncHistoryCommandRevisions,
  withoutMarks,
  type AnnotationHistoryMutationCommand,
} from "./annotation-history-mutation";
import { useViewerHistory } from "../viewer-history";
import { erasedChanges } from "./erase-session";
import { whenNear } from "./far-page";
import { tellPageNear } from "../page-near";
import { advancePartialErase, type PartialErase } from "./partial-erase";
import { useAnnotationMutationGate } from "./use-annotation-mutation-gate";
import {
  cryptoRandomUuid,
  newMarkSaveBatch,
  useStrokeAnnotationActions,
  type StrokeStepMeta,
  type SavedStrokeMutation,
} from "./use-stroke-annotation-actions";
import { isPendingMarkId } from "./stroke-outbox";
import { useLiveMarks } from "./use-live-marks";
import { useStrokeAnnotationState } from "./use-stroke-annotation-state";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { hiddenLayerIds, isOnHiddenLayer, resolveLayerId, setLayerVisible } from "@/lib/annotation-layers";
import { changeLayers, useLayers } from "../layers/layers-store";
import { requestOpenComments } from "../comments/comments-store";
import { styleForTool, textLineKind, useStrokeStyles, type StrokeToolStyle } from "./stroke-style-store";
import { turnPoint } from "../selection/rotation";
import { RotationHandle, type HandleFrame } from "../selection/rotation-handle";
import {
  SNAP_DISTANCE_PX,
  isSnappableStroke,
  moveGuides,
  readMarkSnapping,
  snapMove,
  snapResize,
  strokeSnapBox,
  unionSnapBox,
  withSquareGuide,
  type SnapBox,
  type SnapGuides,
} from "../selection/mark-snapping";
import { settleSquareResize, settlesSquare } from "../selection/square-resize";
import { snapDrawToSquare, type SquareGate } from "@/vendor/survey-viewer/src/utils/squareSnap.js";
import { SnapGuidesLayer } from "../selection/snap-guides-layer";
import { isSnapToggleKey, writeMarkSnapping } from "../selection/mark-snapping";
import {
  NUDGE_HELD_GRACE_MS,
  NUDGE_IDLE_COMMIT_MS,
  isArrowKey,
  marksBox,
  marksByPage,
  nudgeDeltaForKey,
  nudgeShift,
  nudgedStrokes,
  ownsArrowKeys,
  arrangeStackItems,
  marksOverlap,
  restackKeyMove,
  turnScaleKeyStep,
} from "./mark-keys";
import {
  MarkHoverGlow,
} from "../selection/mark-hover-glow";
import { dragLineHandle, editableLine } from "./line-edit";
import { ArrowheadMarks, cloudSvgPath, shaftSvgPath, shapeFill } from "./shape-decor";
import {
  DEFAULT_FILL_OPACITY,
  isShapeTool,
  restyledStroke,
  shapeDraftStroke,
  type ShapeToolId,
} from "./shape-geometry";
import {
  addPathClick,
  closesRing,
  isClickPathTool,
  minPathCorners,
  pathDraftStroke,
  pathPreviewPoints,
  type PathDraft,
} from "./path-tool";
import { PathDraftCorners } from "./path-draft-corners";
import {
  editablePoly,
  insertPolyPoint,
  movePolyPoint,
  nearestPolySide,
  strokeWithPoly,
  type EditablePoly,
} from "./poly-edit";
import { SPLINE_STEP, sampleSplinePercent } from "./poly-spline";
import { groupChanges, groupMates, groupMenuPlan, isOneGroup, regroupedCopies } from "./mark-groups";
import {
  markFontVars,
  textBoxFrame,
  textLineHeight,
  type TextBoxFrame,
  textFormatStyle,
  type TextFormat,
} from "@/lib/text-format";
import { readTextboxAutoFit } from "@/vendor/survey-viewer/src/utils/annotationPreferences.js";
import {
  TEXT_BOX_MAX_HEIGHT_PCT,
  measureTextBoxHeightPx,
  NEW_CALLOUT_HEIGHT_PX,
  NEW_CALLOUT_WIDTH_PX,
  boxRing,
  huggedTextBoxSizePx,
  newTextBoxSizePx,
  typedTextPadding,
  withHuggedTextBox,
  boxHasRoomUpDown,
  textBoxRingFrame,
  withFittedTextBoxHeight,
} from "./text-box-layout";
import { textareaCaretAt } from "./textarea-caret";
import { TextEditActions } from "./text-edit-actions";
import { DEFAULT_CLOUD_INTENSITY } from "@/lib/markup-geometry/cloud";
import { releaseKeyboardRoom, revealAboveKeyboard } from "@/lib/keyboard-reveal";
import { PHONE_KEYBOARD_INSET_EVENT } from "@/lib/phone-foot-inset";
import {
  MEASURE_SET_SCALE_EVENT,
  isMeasureTool,
  toPtPoints,
  measureKindForTool,
  openToolRow,
  measureOnLandingScale,
  measuredValuePt,
  measurementStroke,
  pageMeasureScale,
  pageScaleStroke,
  sameMeasureScale,
  readPageSizePt,
  restampMeasurements,
  type PageSizePt,
} from "./measure-tool";
import { MeasureScaleDialog, type ApplyScaleOptions } from "./measure-scale-dialog";
import {
  getMarkupPageSize,
  publishMarkups,
  registerMarkupsLoader,
  setMarkupPageSize,
} from "../markups/markups-store";
import {
  isDepthMeasureKind,
  isValidMeasureScale,
  type DepthMeasureKind,
  type MeasureScale,
} from "@/lib/measure/measure-scale";
import {
  readDefaultMeasureScale,
  saveDefaultMeasureScale,
} from "@/vendor/survey-viewer/src/utils/measure/measureFormat";
import { ANNOTATION_MUTATION_LIMITS } from "@/lib/annotation-mutation";
import { withStampFormat } from "@/lib/stamp-layout";
import { endUnlessPinch } from "@/lib/end-unless-pinch";
import { stampBoxPx } from "./text-box-layout";
import { PLACE_STAMP_EVENT, stampStroke, type PlaceStampRequest } from "./stamp-tool";
import { holdImage, libraryMark, type HeldMark, type LibraryItem, type SavedItem } from "./held-mark";
import { placeSavedItem, savedItemSize, savedMarks } from "../library/library-on-page";
import MarkLibrarySaveDialog from "@/vendor/survey-viewer/src/markLibrary/MarkLibrarySaveDialog.jsx";
import type { LibraryPayload } from "../library/marks-to-library";
import { HeldMarkLayer, type HeldMarkSize } from "./held-mark-layer";
import { registerLibraryPlacer } from "@/vendor/survey-viewer/src/markLibrary/markLibraryPlacement.js";
import { getPlayingAudioNote, subscribePlayingAudioNote } from "@/vendor/survey-viewer/src/utils/audioNote.js";
import { pickedAudio, pickedLink } from "../insert-tools/picked-insert";
import { svgScreenTransform } from "../svg-screen-transform";
import { mergeMarkPaint } from "./mark-paint";
import { ADD_MARK_EVENT, type AddMarkRequest } from "./add-mark-request";
import {
  INSERT_IMAGE_EVENT,
  imageFileToStrokeImage,
  imageStroke,
  requestInsertImage,
  takePagePictures,
  type InsertImageRequest,
} from "@/lib/inserted-image";
import { pictureProblem } from "@/lib/plan-file-words";
import type { PageTextData } from "../floor-rail-pdf";
import {
  DimensionMark,
  DrawReadoutPill,
  MeasureReadings,
  MeasureScaleBar,
  dimensionDrawing,
} from "./measure-marks";
import { MeasuredReadings, savedMeasureMark } from "./measured-mark";
import { applyMeasureEdit } from "@/vendor/survey-viewer/src/utils/measure/measureScale";
import type { MeasureChanges, PickedMeasure } from "../selection/measurement-card";
import { MeasureDepthDialog } from "./measure-depth-dialog";
import { planSnapIndex } from "@/lib/plan-snap";
import type { DrawSnapTarget } from "@/vendor/survey-viewer/src/utils/drawSnap.js";
import { markSnapPoints, snapDrawnPoint, snapsWhileDrawing } from "./draw-snap";
import { InPageTint, liesOnCover, pageTintIds, usePageTint } from "./page-tint";
import { CalloutLeader, DrawnMark, SolidHighlights, TextMarkupShape, svgStrokeDasharray } from "./drawn-mark";
import { DrawSnapMark } from "./draw-snap-mark";
import { surveyMeasureMark } from "@/lib/measure/survey-measure";
import { loadTextForPage } from "../text-highlight/page-text-registry";
import { getRulerPlace, projectOntoEdge, rulerEdgeNear, type RulerEdge } from "../ruler";
import {
  TEXT_HIGHLIGHT_OPACITY,
  pickTextBetween,
  type TextHighlightPick,
} from "../text-highlight/text-highlight-tool";
import {
  REDACTION_OUTLINE,
  SAVED_TEXT_MARKUP_KINDS,
  TEXT_MARKUP_KINDS,
  boxTurnOf,
  quadFromRect,
  rectFromQuad,
  textHighlightStroke,
  textMarkupBoxes,
  type SavedTextMarkupKind,
  type TextDragKind,
  type TextMarkupKind,
} from "@/lib/text-markup";
import {
  boxesPickedLine,
  markCoversPick,
  markTouchesPick,
  markWithoutPick,
  pickedTextByPage,
  type PageTextPick,
} from "../selection/text-selection-marks";
import { TextRangeHandles } from "../selection/text-range-handles";
import { TextWordTools } from "../selection/text-action-row";
import {
  advancePartialEraserDrag,
  beginPartialEraserDrag,
  type PartialEraserDrag,
} from "./use-eraser-drag";
import {
  ERASER_LOOK_CURSOR,
  ERASER_TRAIL_EDGE,
  ERASER_TRAIL_OPACITY,
  smoothTrailPath,
  trailWidths,
} from "./eraser-look";
import { fitHeldStroke, heldShapePreview, keepHeldShapeOnPage, watchForHold, type HeldShape } from "./hold-to-shape";
import { adjustHeldShape } from "@/vendor/survey-viewer/src/utils/heldShapeAdjust.js";
import { useDrawInputSettings } from "./draw-input-settings";
import { isPalmContact } from "./stylus-palm-rejection";
import { drawReadout } from "@/vendor/survey-viewer/src/utils/measure/drawReadout";
import {
  carryMeasureDepth,
  loadMeasureDepth,
  rememberMeasureDepth,
} from "@/vendor/survey-viewer/src/utils/measure/measureScale";
import { compactLiveStroke, livePenSample, pointerSamples, sampleStrokePoints } from "./stroke-sampling";
import { smoothInkPoints, smoothLiveStroke } from "./ink-smoothing";
import { DRAWN_OPACITY_TOOLS, withDrawnOpacity } from "../suite-opacity";
import { createEraserNodeTap, isEraserTap, nodeUnderPoint } from "./eraser-node-tap";
import { registerBarePageProbe } from "@/lib/dismiss-rules";
import { usePhoneLayout } from "@/lib/phone-layout";

/** Two sentences to read: longer than one line of news. */
const KEPT_NEWS_MS = 6_000;
const TOUCH_TAP_MAX_DURATION_MS = 350;
const TOUCH_DOUBLE_TAP_MS = 400;
const TOUCH_DOUBLE_TAP_DISTANCE_PX = 36;
/** The phone's sheet of the same controls (phone-tool-sheet.tsx). */
const TEXT_STYLE_SHEET = '[data-testid="tool-settings-sheet"]';
/** Font, size, colour and format: using them keeps an open text box open. */
const TEXT_STYLE_CONTROLS =
  `[data-text-edit-actions], [data-tool-dock-popover], [data-annotation-color-trigger], [data-testid="viewer-tool-subrow"], ${TEXT_STYLE_SHEET}, [data-testid="tool-settings-sheet-backdrop"]`;
/** A path tool's press that moves this far draws by dragging, not by clicks. */
const PATH_DRAG_PX = 10;

function isEditableTextAnnotation(annotation: AnnotationRecord): boolean {
  const text = annotation.stroke.text;
  return Boolean(
    text &&
      !annotation.stroke.locked,
  );
}

/** A text box's default size on the page, as fractions, for this many lines. */
/** A press that moves this far draws a text box's width, as Survey's. */
function textBoxDragged(press: { clientX: number; clientY: number }, at: { clientX: number; clientY: number }) {
  return Math.abs(at.clientX - press.clientX) > 10 || Math.abs(at.clientY - press.clientY) > 10;
}

/** A press that moves this far draws a callout; a plain click makes none, as in Survey. */
function calloutDragged(tip: StrokePoint, end: StrokePoint, page: { w: number; h: number }) {
  return Math.hypot((end.xPct - tip.xPct) * page.w, (end.yPct - tip.yPct) * page.h) > 10;
}

/** The box and leader of a callout dragged from `tip` to `end`, in page px. */
function newCalloutPlace(tip: StrokePoint, end: StrokePoint, page: { w: number; h: number }) {
  const size = { w: NEW_CALLOUT_WIDTH_PX, h: NEW_CALLOUT_HEIGHT_PX };
  const tipPx = { x: tip.xPct * page.w, y: tip.yPct * page.h };
  const endPx = { x: end.xPct * page.w, y: end.yPct * page.h };
  const box = { ...draggedCalloutOrigin(tipPx, endPx, size, page), ...size };
  return { box, points: newCalloutLeaderPx(tip, box, page) };
}

function newCalloutLeaderPx(
  tip: StrokePoint,
  box: { x: number; y: number; w: number; h: number },
  page: { w: number; h: number },
) {
  const ring = boxRing(box.x, box.y, box.w, box.h, page.w, page.h);
  const stroke = withNewCalloutLeader(
    { points: ring, geometry: { type: "centerline", segments: [ring] }, color: "", opacity: 1, widthPx: 1 } as CanonicalAnnotationStroke,
    tip, page.w, page.h,
  );
  return savedCalloutLeaderPx(stroke, page);
}

function savedCalloutLeaderPx(stroke: Pick<CanonicalAnnotationStroke, "geometry">, page: { w: number; h: number }) {
  const leader = stroke.geometry?.type === "centerline" ? stroke.geometry.segments[1] ?? [] : [];
  return leader.map((point) => ({ x: point.xPct * page.w, y: point.yPct * page.h }));
}

function typedBoxInk(frame: TextBoxFrame) {
  // Dark pages: black words typed on the page, and a black edge, show in soft
  // white, as the mark will (dark-pages.css).
  return {
    "data-words-on-paper": frame.fill ? undefined : "",
    "data-edge-ink": frame.border?.color,
  };
}

/** An open text box looks like the mark it will be: its own border and fill. */
function typedBoxLook(frame: TextBoxFrame) {
  const { border, fill } = frame;
  const mix = (color: string, opacity: number) =>
    opacity < 1 ? `color-mix(in srgb, ${color} ${Math.round(opacity * 100)}%, transparent)` : color;
  return {
    border: "none",
    borderRadius: 0,
    // A line on the edge, as the drawn box's; it takes no room from the words.
    outline: border ? `${border.widthPx}px solid ${mix(border.color, border.opacity)}` : "1px dashed rgba(0, 122, 255, 0.6)",
    outlineOffset: border ? -border.widthPx / 2 : 0,
    background: fill ? mix(fill.color, fill.opacity) : "transparent",
    caretColor: "#007aff",
  };
}

// Re-export the server-side row shape so consumers don't have to know two types.
export type AnnotationRecord = ServerAnnotationRecord;

export type StrokeLayerProps = {
  viewportRef?: RefObject<HTMLElement | null>;
  walkthroughId: string;
  floors: FloorRecord[];
  pageCount: Record<string, number>;
  activeTool: ToolId;
  /** Server-rendered annotations grouped by `${floorId}:${pageIndex}`. */
  annotationsByPage: Record<string, AnnotationRecord[]>;
};

/** A page's size in points; Letter's width for one not measured yet. */
function pageSizeAt(spot: { page: { pageKey: string }; width: number; height: number }) {
  return getMarkupPageSize(spot.page.pageKey) ?? { width: 612, height: (612 * spot.height) / spot.width };
}

export function StrokeLayer({
  viewportRef,
  walkthroughId,
  floors,
  pageCount,
  activeTool,
  annotationsByPage,
}: StrokeLayerProps) {
  const isReadonly = useIsReadonly();
  // A locked document, or one a Viewer invite shared, takes no edits, but its
  // saved marks and layers still load. A public link brings its marks along.
  const { locked, invite } = useViewerMode();
  const loadsSavedMarks = !isReadonly || locked === true || invite === true;
  const activeViewer = useViewerActiveState();
  const ownsActiveViewer =
    !isReadonly &&
    activeViewer.isActive &&
    activeViewer.walkthroughId === walkthroughId;
  const strokeStyles = useStrokeStyles();
  const highlighterStyle = useMemo(
    () => styleForTool(strokeStyles, activeTool === "text-highlight" ? "text-highlight" : "highlighter"),
    [strokeStyles, activeTool],
  );

  // [draw:canvas:hydrate] — log once on first render with the total stroke
  // count so the Ctrl+Shift+L dump shows what came from the server.
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    const summary = annotationHydrationSummary(annotationsByPage);
    console.log("[draw:canvas:hydrate]", {
      walkthroughId,
      totalStrokes: summary.totalStrokes,
      pages: summary.pages,
    });
  }, [annotationsByPage, walkthroughId]);

  // [draw:canvas:tool-active] — fires only when the user switches INTO a
  // drawing tool (pen / highlighter / eraser).
  useEffect(() => {
    if (isStrokeLayerTool(activeTool)) {
      console.log("[draw:canvas:tool-active]", { tool: activeTool });
    }
  }, [activeTool]);

  const {
    effectiveByPage: loadedByPage,
    scaleRecords,
    selectedAnnotationIds,
    previewStrokes,
    savedAnnotation,
    addOptimisticAnnotation,
    replaceOptimisticAnnotation,
    removeOptimisticAnnotation,
    markAnnotationDeleted,
    restoreAnnotationDeleted,
    showUndoneWhileSaving,
    setAnnotationPatch,
    selectAnnotation,
    changeSelection,
    clearSelection,
    loadPageAnnotations,
    loadAllAnnotations,
    takeLiveMarks,
    shownRevision,
  } = useStrokeAnnotationState(annotationsByPage, {
    walkthroughId,
    // A no-account file opens with every mark it has; there is no server copy.
    lazyLoad: loadsSavedMarks && !isDeviceWalkthrough(walkthroughId),
  });
  const effectiveByPage = useNumberedCounters({
    walkthroughId,
    marks: loadedByPage,
    armed: activeTool === "counter",
    loadAll: loadAllAnnotations,
  });

  // suite-match: hiding every mark drops the pick, so nothing you cannot
  // see stays picked (Survey: PDFViewer's marks-hidden subscription).
  useEffect(
    () =>
      subscribeMarksHidden(() => {
        if (marksHidden()) clearSelection();
      }),
    [clearSelection],
  );

  // The rail's Markups list reads the live marks of the viewer in front.
  const isFrontViewer =
    activeViewer.isActive && activeViewer.walkthroughId === walkthroughId;

  // Escape drops the pick, Nodes with it, as in Survey (and as a tap round
  // the pages does). An open menu, box or draft takes its own Escape first,
  // and a drag in progress is left alone. Under a Shapes or Text tool it drops
  // the pick and leaves the tool on: a second Escape puts the tool away.
  usePickPresence(selectedAnnotationIds, isFrontViewer);
  const pickedCount = selectedAnnotationIds.size;
  const pickedIdsRef = useRef(selectedAnnotationIds);
  useEffect(() => {
    pickedIdsRef.current = selectedAnnotationIds;
  }, [selectedAnnotationIds]);
  useEffect(() => {
    if (!isFrontViewer || !walkthroughId || pickedCount === 0) return;
    // The viewer's own Escape would switch such a tool to Select, so be first.
    const first = picksOwnGroup(activeTool);
    if (activeTool !== "select" && !first) return;
    let pressed = false;
    const onPress = () => {
      pressed = true;
    };
    const onLift = () => {
      pressed = false;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || pressed) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (shouldIgnoreViewerHotkeyTarget(event.target) || hasBlockingEscapeOverlay()) return;
      event.preventDefault();
      replaceMarkSelection(walkthroughId, { nativeIds: [] });
    };
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("pointerup", onLift, true);
    window.addEventListener("pointercancel", onLift, true);
    window.addEventListener("keydown", onKeyDown, first);
    return () => {
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("pointerup", onLift, true);
      window.removeEventListener("pointercancel", onLift, true);
      window.removeEventListener("keydown", onKeyDown, first);
    };
  }, [activeTool, isFrontViewer, pickedCount, walkthroughId]);

  // Survey: a new tool starts with nothing picked, so its first press is its
  // own. Pan and Select keep the pick.
  const pickToolRef = useRef(activeTool);
  useEffect(() => {
    const from = pickToolRef.current;
    pickToolRef.current = activeTool;
    if (from === activeTool || !isFrontViewer || !walkthroughId) return;
    if (toolSwitchDropsPick(from, activeTool)) replaceMarkSelection(walkthroughId, { nativeIds: [] });
  }, [activeTool, isFrontViewer, walkthroughId]);

  // Layers (Nightly): marks on hidden layers are not drawn and can't be
  // picked; new marks go on the active layer; the page picture fades.
  const layersOn = useWebFeatureOn("layers") && loadsSavedMarks;
  const layerSnapshot = useLayers(walkthroughId, layersOn);
  const hiddenLayers = useMemo(
    () => (layersOn ? hiddenLayerIds(layerSnapshot.layers) : null),
    [layersOn, layerSnapshot.layers],
  );
  const shownByPage = useMemo(() => {
    if (!hiddenLayers) return effectiveByPage;
    const shown: typeof effectiveByPage = {};
    for (const [pageKey, list] of Object.entries(effectiveByPage)) {
      shown[pageKey] = list.filter(
        (annotation) => !isOnHiddenLayer(annotation.stroke, layerSnapshot.layers, hiddenLayers),
      );
    }
    return shown;
  }, [effectiveByPage, hiddenLayers, layerSnapshot.layers]);
  const newMarkLayerIdRef = useRef<string | null>(null);
  useEffect(() => {
    newMarkLayerIdRef.current = layersOn ? layerSnapshot.activeLayerId : null;
  }, [layersOn, layerSnapshot.activeLayerId]);
  const pdfOpacity = layersOn ? layerSnapshot.layers.pdfOpacity : 1;
  useEffect(() => {
    if (!isFrontViewer || pdfOpacity === 1) return;
    const root = document.documentElement;
    root.style.setProperty("--walkthru-pdf-content-opacity", String(pdfOpacity));
    return () => {
      root.style.removeProperty("--walkthru-pdf-content-opacity");
    };
  }, [isFrontViewer, pdfOpacity]);
  // Commit the rail selection with the visible strokes. A rejected save
  // can remove a temporary line between a paint and a passive effect.
  useLayoutEffect(() => {
    if (!isFrontViewer) return;
    publishMarkups(walkthroughId, effectiveByPage, selectedAnnotationIds);
  }, [effectiveByPage, isFrontViewer, selectedAnnotationIds, walkthroughId]);
  useEffect(() => {
    if (!isFrontViewer) return;
    return registerMarkupsLoader(walkthroughId, loadAllAnnotations);
  }, [isFrontViewer, loadAllAnnotations, walkthroughId]);

  const viewerHistory = useViewerHistory();
  const localMutationGate = useAnnotationMutationGate();
  const mutationGate = viewerHistory.mutationGate ?? localMutationGate;
  const discardMutationRetryRef = useRef<() => void>(() => {});
  const discardMutationRetryBeforeReplay = useCallback(
    () => discardMutationRetryRef.current(),
    [],
  );
  const [historyError, setHistoryError] = useState<{
    message: string;
    retryable: boolean;
  } | null>(null);
  const reportHistoryFailure = useCallback((reason: string) => {
    const stale = /changed|refresh/i.test(reason);
    const timedOut = /timed out/i.test(reason);
    setHistoryError({
      message: stale
        ? "Someone else changed that annotation, so undo and redo leave it alone."
        : timedOut
          ? "Undo or redo timed out. The previous state was restored; try again."
          : "Couldn’t apply undo or redo. The confirmed state was restored; try again.",
      retryable: false,
    });
  }, []);
  const clearHistoryError = useCallback(() => setHistoryError(null), []);
  const {
    beginStep: beginHistoryStep,
    commit: commitViewerHistory,
    reconcile: reconcileViewerHistory,
    register: registerViewerHistory,
  } = viewerHistory;
  const noteOwnRevisionsRef = useRef<(rows: readonly AnnotationMutationRow[]) => void>(() => {});
  const readMarksAgainRef = useRef<(ids: readonly string[]) => void>(() => {});
  const reconcileAnnotationHistoryRows = useCallback(
    (rows: readonly AnnotationMutationRow[]) => {
      if (rows.length === 0) return;
      noteOwnRevisionsRef.current(rows);
      reconcileViewerHistory("annotation", (command) =>
        syncHistoryCommandRevisions(
          command as AnnotationHistoryMutationCommand,
          rows,
        ),
      );
    },
    [reconcileViewerHistory],
  );
  // Someone else changed these marks first, so this screen's change to them
  // was refused. Undo and Redo leave alone what an offline change left here:
  // its revision numbers may be the other person's now.
  const showMarksAsSaved = useCallback(
    (ids: string[], meta?: { offline?: boolean }) => {
      if (meta?.offline) {
        const refused = new Set(ids);
        reconcileViewerHistory("annotation", (command) =>
          withoutMarks(command as AnnotationHistoryMutationCommand, refused),
        );
      }
      readMarksAgainRef.current(ids);
    },
    [reconcileViewerHistory],
  );
  const offlineReplayRef = useRef<OfflineReplay | null>(null);
  const applyHistory = useAnnotationHistoryActions({
    walkthroughId,
    setAnnotationPatch,
    markAnnotationDeleted,
    restoreAnnotationDeleted,
    onFailure: reportHistoryFailure,
    onSuccess: clearHistoryError,
    onReconcileRows: reconcileAnnotationHistoryRows,
    onChangedElsewhere: showMarksAsSaved,
    offline: offlineReplayRef,
  });
  const showHistoryStep = useShowHistoryStep({
    setAnnotationPatch,
    markAnnotationDeleted,
    restoreAnnotationDeleted,
  });
  const lineUpHeldEditsRef = useRef(() => {});
  useEffect(() => {
    if (!ownsActiveViewer) return;
    return registerViewerHistory(
      "annotation",
      (direction, command) => {
        const step = command as AnnotationHistoryMutationCommand;
        // A mark this step takes away leaves the pick, so it comes back
        // unpicked, as in Survey.
        const gone = new Set(
          step[direction].changes.flatMap(({ operation }) =>
            operation.type === "delete" ? [operation.annotationId] : []),
        );
        const picked = [...pickedIdsRef.current];
        const kept = picked.filter((id) => !gone.has(id.replace(/^optimistic-/, "")));
        if (kept.length < picked.length) replaceMarkSelection(walkthroughId, { nativeIds: kept });
        return applyHistory(direction, step);
      },
      discardMutationRetryBeforeReplay,
      (direction, command, back) =>
        showHistoryStep(direction, command as AnnotationHistoryMutationCommand, back),
      () => lineUpHeldEditsRef.current(),
      (command) => {
        const marks = marksBeforeStep(command as AnnotationHistoryMutationCommand);
        return (undone) => showUndoneWhileSaving(marks, undone);
      },
    );
  }, [
    applyHistory,
    discardMutationRetryBeforeReplay,
    ownsActiveViewer,
    registerViewerHistory,
    showHistoryStep,
    showUndoneWhileSaving,
    walkthroughId,
  ]);
  const recordCreateHistory = useCallback(
    (annotation: AnnotationRecord, meta?: StrokeStepMeta) => {
      const command = historyCommandForCreate(annotation);
      if (command) {
        commitViewerHistory("annotation", command, {
          groupId: meta?.historyGroupId ?? null,
          join: (before) => joinCreateCommands(before as AnnotationHistoryMutationCommand, command),
          offline: meta?.offline,
        });
      }
    },
    [commitViewerHistory],
  );
  // A mark drawn on a hidden layer would vanish as it lands: show the layer.
  const recordCreateConfirmed = useCallback(
    (annotation: AnnotationRecord, meta?: StrokeStepMeta) => {
      clearHistoryError();
      recordCreateHistory(annotation, meta);
      if (!layersOn) return;
      const layerId = resolveLayerId(annotation.stroke, layerSnapshot.layers);
      if (hiddenLayers?.has(layerId)) {
        changeLayers(walkthroughId, (current) => setLayerVisible(current, layerId, true));
      }
    },
    [clearHistoryError, hiddenLayers, layerSnapshot.layers, layersOn, recordCreateHistory, walkthroughId],
  );
  const recordSavedMutationHistory = useCallback(
    (
      changes: SavedStrokeMutation[],
      rows: AnnotationMutationRow[],
      meta?: StrokeStepMeta,
    ) => {
      clearHistoryError();
      reconcileAnnotationHistoryRows(rows);
      const command = historyCommandForSavedMutation({
        walkthroughId,
        changes,
        rows,
      });
      if (command) {
        commitViewerHistory("annotation", command, {
          groupId: meta?.historyGroupId ?? null,
          offline: meta?.offline,
          apart: meta?.apart,
        });
      }
    },
    [clearHistoryError, commitViewerHistory, reconcileAnnotationHistoryRows, walkthroughId],
  );

  const beginSavingStep = useCallback(
    (marks: UndoneMarks, historyGroupId: string | null) =>
      beginHistoryStep({ groupId: historyGroupId, showUndone: (undone) => showUndoneWhileSaving(marks, undone) }),
    [beginHistoryStep, showUndoneWhileSaving],
  );

  const {
    handleStrokeFinalized,
    handleEraseAnnotation,
    handleDeleteAnnotations,
    handleStrokeUpdated,
    handlePartialErase,
    lineUpHeldEdits,
    mutationError,
    retryMutation,
    reportPartialEraseRejected,
    dismissMutationError,
    discardMutationRetry,
    mutationBusy,
    noteOwnRevisions,
    isOwnRevision,
    replayUnsentMark,
    sendKeptChanges,
  } = useStrokeAnnotationActions({
    walkthroughId,
    addOptimisticAnnotation,
    replaceOptimisticAnnotation,
    removeOptimisticAnnotation,
    markAnnotationDeleted,
    restoreAnnotationDeleted,
    setAnnotationPatch,
    strokeStyles,
    mutationGate,
    onSaveBegun: beginSavingStep,
    onCreateConfirmed: recordCreateConfirmed,
    onSavedMutationConfirmed: recordSavedMutationHistory,
    onOfflineRowsSaved: reconcileAnnotationHistoryRows,
    onChangedElsewhere: showMarksAsSaved,
    newMarkLayerIdRef,
  });
  useLayoutEffect(() => {
    lineUpHeldEditsRef.current = lineUpHeldEdits;
  }, [lineUpHeldEdits]);

  const readMarksAgain = useLiveMarks({
    walkthroughId,
    gate: mutationGate,
    isShown: useCallback(
      (id, revision) => isOwnRevision(id, revision) || (shownRevision(id) ?? 0) >= revision,
      [isOwnRevision, shownRevision],
    ),
    onRead: takeLiveMarks,
    // Signed-in people only: a public link has no account to ask as.
    enabled: loadsSavedMarks && !isDeviceWalkthrough(walkthroughId),
  });

  useEffect(() => {
    discardMutationRetryRef.current = discardMutationRetry;
    noteOwnRevisionsRef.current = noteOwnRevisions;
    readMarksAgainRef.current = readMarksAgain;
    offlineReplayRef.current = { onUnsentMark: replayUnsentMark, sendKept: sendKeptChanges };
    return () => {
      offlineReplayRef.current = null;
      discardMutationRetryRef.current = () => {};
      noteOwnRevisionsRef.current = () => {};
    };
  }, [discardMutationRetry, noteOwnRevisions, readMarksAgain, replayUnsentMark, sendKeptChanges]);

  const { reportBusy: reportHistoryBusy } = viewerHistory;
  useEffect(() => {
    if (!ownsActiveViewer) return;
    reportHistoryBusy("annotation", mutationBusy);
    return () => reportHistoryBusy("annotation", false);
  }, [mutationBusy, ownsActiveViewer, reportHistoryBusy]);

  // Brought back from the History panel. Saved already: show it, and let one
  // Undo take it off again.
  useEffect(() => {
    if (!ownsActiveViewer) return;
    return addWalkthroughEventListener("walkthrough.annotations.restored", ({ detail }) => {
      if (detail.walkthroughId !== walkthroughId) return;
      for (const annotation of detail.annotations) {
        addOptimisticAnnotation(annotation);
        restoreAnnotationDeleted(annotation.id);
        setAnnotationPatch(annotation.id, {
          stroke: annotation.stroke,
          revision: annotation.revision,
          updated_at: annotation.updated_at,
        });
        recordCreateHistory(annotation);
      }
    });
  }, [
    addOptimisticAnnotation,
    ownsActiveViewer,
    recordCreateHistory,
    restoreAnnotationDeleted,
    setAnnotationPatch,
    walkthroughId,
  ]);

  const { patchCount, nextCounterPin } = useCounterEdits({
    walkthroughId,
    active: ownsActiveViewer,
    marks: effectiveByPage,
    savedAnnotation,
    previewStrokes,
    updateOne: handleStrokeUpdated,
    updateMany: handlePartialErase,
    deleteMarks: (marks) => {
      clearSelection();
      void handleDeleteAnnotations(marks, crypto.randomUUID());
    },
  });

  // Delete from the node layer's selection (marquee + Delete). Routed through
  // the saved-mutation path so it lands on the shared undo timeline.
  useEffect(() => {
    if (!ownsActiveViewer) return;
    return addWalkthroughEventListener(
      "walkthrough.annotations.delete.requested",
      ({ detail }) => {
        if (!detail || detail.walkthroughId !== walkthroughId) return;
        // Asked for by the name it had when it was picked: its first save may
        // have been answered since.
        const wanted = new Set((detail.annotationIds ?? []).map(savedMarkId));
        if (wanted.size === 0) return;
        const records = Object.values(effectiveByPage)
          .flat()
          .filter((annotation) => wanted.has(savedMarkId(annotation.id)));
        if (records.length === 0) return;
        // A pick of locked marks stays picked; the message says why.
        if (records.some((annotation) => !annotation.stroke.locked)) clearSelection();
        void handleDeleteAnnotations(records, detail.historyGroupId ?? null);
      },
    );
  }, [
    clearSelection,
    effectiveByPage,
    handleDeleteAnnotations,
    ownsActiveViewer,
    walkthroughId,
  ]);

  useEffect(() => {
    if (!ownsActiveViewer) return;
    return addWalkthroughEventListener(
      "walkthrough.stroke.style.requested",
      ({ detail }) => {
        const { walkthroughId: eventWalkthroughId, patch, phase, several } = detail;
        if (eventWalkthroughId !== walkthroughId) return;
        // The PDF's own marks in the pick take the change too, in one Undo step.
        const withPdf = pdfMarksPicked(walkthroughId) > 0;
        const stepId = withPdf && phase !== "preview" && phase !== "cancel" ? crypto.randomUUID() : null;
        if (withPdf) restylePickedPdfMarks(walkthroughId, phase === "cancel" ? null : patch, stepId ?? undefined);
        if (phase === "cancel") {
          previewStrokes(null);
          return;
        }
        if (several && (selectedAnnotationIds.size > 1 || withPdf)) {
          const changes = Object.entries(effectiveByPage).flatMap(([pageKey, list]) =>
            list
              .filter(({ id, stroke }) =>
                selectedAnnotationIds.has(id) && takesStyle(stroke) && (several === "box" || Boolean(stroke.text)))
              .flatMap((candidate) => {
                const annotation = savedAnnotation(candidate);
                const restyle = several === "box" ? restyledByBar : restyledMark;
                const stroke = restyle(annotation.stroke, patch, getMarkupPageSize(pageKey));
                // A mark the change does nothing to is not saved again.
                return JSON.stringify(stroke) === JSON.stringify(annotation.stroke) ? [] : [{ annotation, stroke }];
              }));
          if (phase === "preview") {
            previewStrokes(new Map(changes.map(({ annotation, stroke }) => [annotation.id, stroke])));
            return;
          }
          if (changes.length === 1 && !stepId) {
            for (const { annotation, stroke } of changes) void handleStrokeUpdated(annotation, stroke);
          } else if (changes.length > 0) {
            void handlePartialErase(changes, stepId);
          }
          previewStrokes(null);
          return;
        }
        if (selectedAnnotationIds.size !== 1) return;
        const annotationId = selectedAnnotationIds.values().next().value as
          string | undefined;
        if (!annotationId) return;
        const found = Object.entries(effectiveByPage)
          .flatMap(([pageKey, list]) => list.map((candidate) => ({ pageKey, candidate })))
          .find(({ candidate }) => candidate.id === annotationId);
        if (!found) return;
        const pin = found.candidate.stroke.counter;
        if (pin) {
          // A count has one look: a pin's colours are all its pins' colours.
          patchCount(pin.seriesId, { pinColor: patch.fillColor, pinOpacity: patch.fillOpacity, numberColor: patch.color }, phase);
          return;
        }
        const annotation = savedAnnotation(found.candidate);
        // The Properties panel sends one mark the same changes as several.
        const restyle = several === "box" ? restyledByBar : restyledMark;
        const restyled = restyle(annotation.stroke, patch, getMarkupPageSize(found.pageKey));
        if (phase === "preview") {
          previewStrokes(new Map([[annotation.id, restyled]]));
          return;
        }
        if (stepId) void handlePartialErase([{ annotation, stroke: restyled }], stepId);
        else void handleStrokeUpdated(annotation, restyled);
        previewStrokes(null);
      },
    );
  }, [
    effectiveByPage,
    handlePartialErase,
    handleStrokeUpdated,
    ownsActiveViewer,
    patchCount,
    previewStrokes,
    savedAnnotation,
    selectedAnnotationIds,
    walkthroughId,
  ]);

  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  useEffect(() => {
    if (!ownsActiveViewer) return;
    const annotationId =
      selectedAnnotationIds.size === 1
        ? (selectedAnnotationIds.values().next().value as string | undefined)
        : undefined;
    const annotation = annotationId
      ? Object.values(effectiveByPage)
          .flat()
          .find((candidate) => candidate.id === annotationId)
      : undefined;
    const words = annotation && withStampFormat(annotation.stroke).text;
    dispatchWalkthroughEvent("walkthrough.stroke.selectionStyle.changed", {
      walkthroughId,
      selection:
        annotation &&
        !annotation.stroke.locked &&
        // A picture has no colour, line or fill to set (Survey's NO_PAINT_KINDS).
        !annotation.stroke.image &&
        // A Counter pin has a row of its own (counter-settings.tsx).
        !annotation.stroke.counter &&
        (annotation.kind === "pen" || annotation.kind === "highlighter")
          ? {
              kind: annotation.kind,
              color: annotation.stroke.color,
              widthPx: annotation.stroke.widthPx,
              opacity: annotation.stroke.opacity,
              ...(annotation.stroke.textMarkup
                ? {
                    textMark: {
                      kind: annotation.stroke.textMarkup.kind,
                      overlapMode: annotation.stroke.textMarkup.overlapMode,
                    },
                  }
                : {}),
              ...(!annotation.stroke.shape &&
              !annotation.stroke.text &&
              !annotation.stroke.textMarkup &&
              !annotation.stroke.image &&
              annotation.stroke.geometry?.type !== "outline"
                ? { penType: annotation.stroke.penType ?? "basic" }
                : {}),
              ...(annotation.stroke.shape
                ? {
                    shapeKind: annotation.stroke.shape.kind,
                    lineStyle: annotation.stroke.lineStyle ?? "solid",
                    startArrowhead: annotation.stroke.shape.startArrowheadStyle ?? "none",
                    endArrowhead: annotation.stroke.shape.arrowheadStyle ?? "none",
                    fillColor: annotation.stroke.shape.fillColor ?? "none",
                    fillOpacity: annotation.stroke.shape.fillOpacity,
                    cloudIntensity: annotation.stroke.shape.cloudIntensity ?? DEFAULT_CLOUD_INTENSITY,
                    hatch: annotation.stroke.shape.hatch ?? "none",
                    curved: Boolean(annotation.stroke.shape.spline),
                    measure: Boolean(annotation.stroke.measure),
                    measureKind: annotation.stroke.measure?.kind,
                    link: Boolean(annotation.stroke.link),
                  }
                : {}),
              ...(words
                ? {
                    // A stamp takes a text box's settings, as in Survey.
                    textKind: words.kind === "callout" ? "callout" : "text",
                    fontSizePx: words.fontSizePx,
                    textFormat: words.format ?? {},
                    canMoveUpDown: hasRoomUpDown(annotation),
                    ...(annotation.id === editingTextId ? { editing: true } : {}),
                  }
                : {}),
            }
          : null,
    });
  }, [editingTextId, effectiveByPage, ownsActiveViewer, selectedAnnotationIds, walkthroughId]);

  // Survey: a shape comes up picked the moment it is drawn, grabbers and all,
  // with its tool still on for the next one. Ink and text do not.
  const pickNewMarksRef = useRef<typeof pickNewMarks | null>(null);
  const justDrawnRef = useRef<{ tool: string; id: string } | null>(null);
  const finishDrawnMark = useCallback(
    (stroke: LiveStroke) => {
      const shown: string[] = [];
      const box = stroke.shapeStroke?.textMarkup;
      if (box?.kind === "redact" && walkthroughId) {
        const save = handleStrokeFinalized(stroke, { onShown: (id) => shown.push(id) });
        const id = shown[0] && savedMarkId(shown[0]);
        if (id) redactionRequests.send({ walkthroughId, newBoxId: id, marks: [{ id, pageKey: stroke.pageKey, rects: box.quads.map(rectFromQuad) }] });
        return save;
      }
      if (!picksWhenDrawn(activeTool)) return handleStrokeFinalized(stroke);
      const save = handleStrokeFinalized(stroke, { onShown: (id) => shown.push(id) });
      if (shown[0]) justDrawnRef.current = { tool: activeTool, id: shown[0].replace(/^optimistic-/, "") };
      void pickNewMarksRef.current?.(shown, [save]);
      return save;
    },
    [activeTool, handleStrokeFinalized, walkthroughId],
  );
  const removeBox = useCallback(
    (annotation: AnnotationRecord) => void handlePartialErase([{ annotation, stroke: null }]),
    [handlePartialErase],
  );
  useRedactionAsks({ walkthroughId, isActive: isFrontViewer, shownByPage, loadAll: loadAllAnnotations, remove: removeBox });
  // While that shape is still the pick, a change to its tool's colour, width
  // and the rest is a change to the shape too.
  const toolStyle = styleForTool(strokeStyles, activeTool);
  const toolStyleRef = useRef({ tool: activeTool, style: toolStyle });
  useEffect(() => {
    const before = toolStyleRef.current;
    toolStyleRef.current = { tool: activeTool, style: toolStyle };
    const drawn = justDrawnRef.current;
    if (!drawn || drawn.tool !== activeTool || before.tool !== activeTool || before.style === toolStyle) return;
    const picked = pickedIdsRef.current;
    if (picked.size !== 1 || !(picked.has(drawn.id) || picked.has(`optimistic-${drawn.id}`))) return;
    const patch = changedStylePatch(before.style, toolStyle);
    if (patch) dispatchWalkthroughEvent("walkthrough.stroke.style.requested", { walkthroughId, patch });
  }, [activeTool, toolStyle, walkthroughId]);

  const {
    liveStroke,
    liveStrokeRef,
    handleStrokeStart,
    handleStrokePoint,
    handleStrokePoints,
    handleStrokeEnd,
    handleStrokeCancel,
  } = useLiveStrokeState(finishDrawnMark);

  const { addedPages, positions: pagePositions } = usePageOrderDisplay();
  const pages = useMemo(
    () => enumerateStrokeLayerPages(floors, pageCount, addedPages),
    [addedPages, floors, pageCount],
  );
  const pageNumberOf = useCallback(
    // A deleted page is still in the file, so it has a key but no number.
    (pageKey: string) =>
      (pagePositions ? pagePositions.get(pageKey) ?? -1 : pages.findIndex((page) => page.pageKey === pageKey)) + 1,
    [pagePositions, pages],
  );
  // One "No scale set" chip on screen, for the current page (#678).
  const activePageKey = useViewportActivePageKey(viewportRef);

  // Survey's mark commands, from the right-click menu and ⌘/Ctrl keys.
  const canvasPageActions = useCanvasPageActions(walkthroughId);
  const importedPaste = useImportedPaste(walkthroughId, ownsActiveViewer, activeTool === "select", viewportRef);
  const hasCopiedMark = useSyncExternalStore(
    subscribeCopiedMarks,
    () => readCopiedMarks() !== null,
    () => false,
  );
  // New marks become the pick, first by the temporary ids they show under.
  const pickNewMarks = useCallback(
    async (shown: readonly string[], saves: ReadonlyArray<Promise<boolean>>) => {
      if (shown.length === 0 || !walkthroughId) return;
      replaceMarkSelection(walkthroughId, { nativeIds: [...shown] });
      const saved = await Promise.all(saves);
      // Saved, each has its real id. Name those to the rest of the viewer,
      // unless something else was picked meanwhile. One kept on this device
      // to send later stays picked under the id it shows under. A refused one
      // is gone from the page, so it leaves the pick too.
      const real = shown.map((id) => id.replace(/^optimistic-/, ""));
      const kept = saved.length === real.length
        ? real.flatMap((id, index) =>
            saved[index] ? [id] : isPendingMarkId(walkthroughId, shown[index]!) ? [shown[index]!] : [])
        : real;
      const picked = pickedIdsRef.current;
      if (picked.size === real.length && real.every((id) => picked.has(id) || picked.has(`optimistic-${id}`))) {
        // The PDF's own marks copied with them stay picked.
        dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
          walkthroughId, annotationIds: kept, directPick: true,
        });
      }
    },
    [walkthroughId],
  );
  useLayoutEffect(() => {
    pickNewMarksRef.current = pickNewMarks;
  }, [pickNewMarks]);
  const { armTool: armViewerTool } = useSelectionMode();
  const settleTool = useCallback(
    (placed: ReadonlyArray<{ stroke: AnnotationStroke }>) => {
      if (toolAfterPlacing(activeTool, placed) !== activeTool) armViewerTool("select");
    },
    [activeTool, armViewerTool],
  );
  // The scale of the page a copy or a library item lands on, read when it lands.
  const landingScaleRef = useRef<(pageKey: string) => MeasureScale | null>(() => null);
  const [pagesCopy, setPagesCopy] = useState<{
    targets: readonly AnnotationRecord[];
    target: { pageKey: string; pageNumbers?: readonly number[] };
  } | null>(null);
  const appliedPagesCopyRef = useRef<typeof pagesCopy>(null);
  const runMarkCommand = useCallback(
    (
      command: MarkCommand,
      targets: readonly AnnotationRecord[],
      target?: { pageKey: string; at?: StrokePoint | null; pageNumbers?: readonly number[]; loaded?: boolean },
      copies?: readonly CopiedMark[],
    ) => {
      const pageOf = (pageKey: string | undefined) =>
        pageKey ? pages.find((page) => page.pageKey === pageKey) ?? null : null;
      // The copies show at once and save in turn (the save gate allows one),
      // sharing a history group so one undo removes the whole paste. They
      // become the pick, as in Survey, so a move or Delete acts on them.
      const createAll = async (copies: Array<CopiedMark & { pageKey: string }>, withStep: string | null = null, pick = true) => {
        const historyGroupId = withStep ?? (copies.length > 1 ? crypto.randomUUID() : null);
        const shown: string[] = [];
        const saves: Array<Promise<boolean>> = [];
        const batch = copies.length > 1 ? newMarkSaveBatch() : undefined;
        // Copies of a group form a new group of their own.
        const made = regroupedCopies(copies, () => crypto.randomUUID());
        for (const mark of made) {
          const page = pageOf(mark.pageKey);
          if (!page) continue;
          saves.push(handleStrokeFinalized(
            {
              pageKey: page.pageKey,
              floorId: page.floorId,
              pageIndex: page.pageIndex,
              kind: mark.kind,
              points: mark.stroke.points,
              pointerId: -1,
              // A copy of a locked mark is free to move.
              shapeStroke: {
                ...measureOnLandingScale(mark.stroke, landingScaleRef.current(page.pageKey)),
                locked: undefined,
              } as AnnotationStroke,
            },
            { historyGroupId, batch, onShown: (id) => shown.push(id) },
          ));
        }
        settleTool(made);
        if (pick) await pickNewMarks(shown, saves);
      };
      if (command === "place-copies") {
        if (target && copies?.length) {
          void createAll(copies.map((mark) => ({ ...mark, pageKey: target.pageKey })));
        }
        return;
      }
      if (command === "paste" || command === "paste-in-place") {
        const clip = readCopiedMarks();
        const pageKey =
          target?.pageKey ??
          (targets[0] ? annotationPageKey(targets[0]) : clip?.pageKey);
        if (!clip || !pageKey || !pageOf(pageKey)) return;
        const marks =
          (command === "paste"
            ? pastedMarks(pageKey, target?.at, getMarkupPageSize(pageKey))
            : marksPastedInPlace()) ?? [];
        void createAll(marks.map((mark) => ({ ...mark, pageKey })));
        return;
      }
      // Nodes in the pick go too, in the same Undo step, as with the Delete key.
      if (
        command === "delete" && walkthroughId && nodesPicked(walkthroughId) > 0 &&
        targets.every((annotation) => pickedIdsRef.current.has(annotation.id))
      ) {
        dispatchWalkthroughEvent("walkthrough.pick.delete.requested", { walkthroughId });
        return;
      }
      // A mark still being saved takes every one of these too: its change waits
      // behind that save in the line (use-stroke-annotation-actions.ts).
      const saved = targets;
      // The PDF's own marks in the pick go along, in the same Undo step.
      const stepId =
        walkthroughId && (command === "delete" || command === "duplicate") && pdfMarksPicked(walkthroughId) > 0 &&
        targets.every((annotation) => pickedIdsRef.current.has(annotation.id))
          ? crypto.randomUUID()
          : null;
      const boxOf = (marks: ReadonlyArray<{ stroke: AnnotationStroke }>) =>
        unionPickBox(marks.map((mark) => markBounds(mark.stroke as CanonicalAnnotationStroke)));
      const pickPdfCopies = stepId && command === "duplicate"
        ? duplicatePickedPdfMarks(
            walkthroughId!,
            (pageKey, box) => duplicateStep(
              unionPickBox([box, boxOf(saved.filter((annotation) =>
                annotationPageKey(annotation) === pageKey && markCanCopy(annotation.stroke)))])!,
              getMarkupPageSize(pageKey),
            ),
            stepId,
          )
        : null;
      if (stepId && command === "delete") removePickedPdfMarks(walkthroughId!, stepId);
      if (saved.length === 0) {
        pickPdfCopies?.();
        return;
      }
      const unlocked = saved.filter((annotation) => !annotation.stroke.locked);
      if (command === "delete") {
        if (unlocked.length === 0) return;
        clearSelection();
        void handleDeleteAnnotations(unlocked, stepId);
        return;
      }
      if (command === "lock" || command === "unlock") {
        const changes = saved.flatMap((annotation) => {
          if (Boolean(annotation.stroke.locked) === (command === "lock")) return [];
          const { locked: _locked, ...rest } = annotation.stroke;
          void _locked;
          const stroke = (command === "lock" ? { ...rest, locked: true } : rest) as AnnotationStroke;
          return [{ annotation, stroke }];
        });
        if (changes.length > 0) void handlePartialErase(changes);
        return;
      }
      if (command === "group" || command === "ungroup") {
        const changes = groupChanges(
          unlocked,
          command,
          annotationPageKey,
          () => crypto.randomUUID(),
        ) as Array<{ annotation: AnnotationRecord; stroke: AnnotationStroke }>;
        if (changes.length > 0) void handlePartialErase(changes);
        return;
      }
      if (command === "flip-horizontal" || command === "flip-vertical") {
        const byPage = new Map<string, AnnotationRecord[]>();
        for (const annotation of saved) {
          const key = annotationPageKey(annotation);
          byPage.set(key, [...(byPage.get(key) ?? []), annotation]);
        }
        const changes = [...byPage].flatMap(([pageKey, group]) => {
          const size = getMarkupPageSize(pageKey) ?? { width: 612, height: 792 };
          return flipMarks(
            group.map((annotation) => ({ annotation, stroke: annotation.stroke as CanonicalAnnotationStroke })),
            command === "flip-horizontal" ? "horizontal" : "vertical",
            ptToPagePx(size.width),
            ptToPagePx(size.height),
          ).map(({ mark, stroke }) => ({ annotation: mark.annotation, stroke: stroke as AnnotationStroke }));
        });
        if (changes.length > 0) void handlePartialErase(changes);
        return;
      }
      if (command === "apply-to-pages") {
        const pageNumbers = new Set(target?.pageNumbers ?? []);
        const source = saved[0] ? annotationPageKey(saved[0]) : null;
        const marks = saved
          .filter((annotation) => annotationPageKey(annotation) === source && markCanCopy(annotation.stroke))
          .map((annotation) => ({ kind: annotation.kind, stroke: annotation.stroke as CanonicalAnnotationStroke }));
        if (!source || !target || marks.length === 0) return;
        // A measurement reads in the scale of the page it lands on, and a page
        // not seen yet has not told its scale.
        if (!target.loaded && marks.some((mark) => mark.stroke.measure && !mark.stroke.measure.ownScale)) {
          void loadAllAnnotations().then(
            () => setPagesCopy({ targets, target }),
            () => setHistoryError({ message: "Couldn’t reach the other pages. Nothing was copied.", retryable: false }),
          );
          return;
        }
        const landing = pages.filter(({ pageKey }) =>
          pageKey !== source && pageNumbers.has(pageNumberOf(pageKey)));
        // The pick stays where it is; one undo takes every copy away.
        void createAll(
          landing.flatMap(({ pageKey }) =>
            marksForPage(marks, getMarkupPageSize(source), getMarkupPageSize(pageKey))
              .map((mark) => ({ ...mark, pageKey }))),
          crypto.randomUUID(),
          false,
        );
        if (landing.length > 0) showToast(applyToPagesToast(landing.length), "info");
        return;
      }
      if (command.startsWith("align-") || command.startsWith("space-")) {
        // Align and space (Nightly, flag "align-marks"): each page's
        // unlocked picked marks move together as one Undo step.
        const byPage = new Map<string, AnnotationRecord[]>();
        for (const annotation of unlocked) {
          const key = annotationPageKey(annotation);
          byPage.set(key, [...(byPage.get(key) ?? []), annotation]);
        }
        const changes: Array<{ annotation: AnnotationRecord; stroke: AnnotationStroke }> = [];
        for (const group of byPage.values()) {
          const boxes = group.map((annotation) => {
            const bounds = markBounds(annotation.stroke as CanonicalAnnotationStroke);
            return bounds
              ? {
                  left: bounds.left,
                  top: bounds.top,
                  width: bounds.right - bounds.left,
                  height: bounds.bottom - bounds.top,
                }
              : null;
          });
          const moves = command.startsWith("align-")
            ? planAlign(boxes, command.slice("align-".length) as AlignMode)
            : planDistribute(boxes, command.slice("space-".length) as DistributeMode);
          if (isNoopPlan(moves)) continue;
          group.forEach((annotation, index) => {
            const move = moves[index]!;
            if (Math.abs(move.dx) < 1e-6 && Math.abs(move.dy) < 1e-6) return;
            const stroke = shiftMark(
              annotation.stroke as CanonicalAnnotationStroke,
              move.dx,
              move.dy,
            );
            if (stroke) changes.push({ annotation, stroke: stroke as AnnotationStroke });
          });
        }
        if (changes.length > 0) void handlePartialErase(changes);
        return;
      }
      if (
        command === "forward" ||
        command === "backward" ||
        ((command === "front" || command === "back") && saved.length > 1)
      ) {
        // Survey: the whole pick moves up or down the page's stack together.
        const picked = new Set(saved.map((annotation) => annotation.id));
        const changes: Array<{ annotation: AnnotationRecord; stroke: AnnotationStroke }> = [];
        for (const pageKey of new Set(saved.map(annotationPageKey))) {
          const pageMarks = effectiveByPage[pageKey] ?? [];
          const byId = new Map(pageMarks.map((annotation) => [annotation.id, annotation]));
          for (const { id, stackOrder } of restackSelection(pageMarks, picked, command, marksOverlap)) {
            const annotation = byId.get(id);
            if (!annotation) continue;
            changes.push({ annotation, stroke: { ...annotation.stroke, stackOrder } as AnnotationStroke });
          }
        }
        if (changes.length > 0) void handlePartialErase(changes);
        return;
      }
      if (command === "front" || command === "back") {
        if (saved.length !== 1) return;
        const annotation = saved[0]!;
        const stackOrder = restackedOrder(
          effectiveByPage[annotationPageKey(annotation)] ?? [],
          annotation.id,
          command,
        );
        if (stackOrder !== null) {
          void handleStrokeUpdated(annotation, { ...annotation.stroke, stackOrder });
        }
        return;
      }
      const copyable = saved.filter((annotation) => markCanCopy(annotation.stroke));
      if (copyable.length === 0) {
        pickPdfCopies?.();
        return;
      }
      const marks = copyable.map((annotation) => ({
        kind: annotation.kind,
        stroke: annotation.stroke as CanonicalAnnotationStroke,
        pageKey: annotationPageKey(annotation),
      }));
      if (command === "duplicate") {
        // Each page's marks step off together and keep their layout.
        const byPage = new Map<string, typeof marks>();
        for (const mark of marks) byPage.set(mark.pageKey, [...(byPage.get(mark.pageKey) ?? []), mark]);
        void createAll(
          [...byPage].flatMap(([pageKey, group]) => duplicatedMarks(
            group,
            getMarkupPageSize(pageKey),
            stepId ? pickedOn(walkthroughId!, "imported", pageKey).box : null,
          )),
          stepId,
        );
        pickPdfCopies?.();
        return;
      }
      copyMarks(
        marks.map(({ kind, stroke }) => ({ kind, stroke })),
        marks[0]!.pageKey,
      );
      if (command === "cut") {
        const removable = copyable.filter((annotation) => !annotation.stroke.locked);
        if (removable.length === 0) return;
        clearSelection();
        void handleDeleteAnnotations(removable, null);
      }
    },
    [
      clearSelection,
      effectiveByPage,
      handleDeleteAnnotations,
      handlePartialErase,
      loadAllAnnotations,
      handleStrokeFinalized,
      handleStrokeUpdated,
      pageNumberOf,
      pages,
      pickNewMarks,
      settleTool,
      walkthroughId,
    ],
  );
  // Where the pointer last was, so a paste lands under it (Survey).
  const lastPointerRef = useRef<{ clientX: number; clientY: number } | null>(null);
  useEffect(() => {
    if (!ownsActiveViewer) return;
    const onMove = (event: PointerEvent) => {
      lastPointerRef.current = { clientX: event.clientX, clientY: event.clientY };
    };
    window.addEventListener("pointermove", onMove, true);
    return () => window.removeEventListener("pointermove", onMove, true);
  }, [ownsActiveViewer]);
  const pagePointUnderPointer = useCallback(() => {
    const pointer = lastPointerRef.current;
    if (!pointer) return null;
    for (const page of pages) {
      const svg = document.querySelector<SVGSVGElement>(
        `svg[data-stroke-layer-page="${CSS.escape(page.pageKey)}"]`,
      );
      if (!svg) continue;
      const local = clientPointInSvg(svg, pointer.clientX, pointer.clientY);
      const box = svg.getBoundingClientRect();
      const width = svg.clientWidth || box.width;
      const height = svg.clientHeight || box.height;
      if (!local || width <= 0 || height <= 0) continue;
      const at = { xPct: local.x / width, yPct: local.y / height };
      if (at.xPct < 0 || at.xPct > 1 || at.yPct < 0 || at.yPct > 1) continue;
      return { pageKey: page.pageKey, at };
    }
    return null;
  }, [pages]);
  useEffect(() => {
    if (!ownsActiveViewer) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const command = markClipboardCommand(event);
      const inPlace = isPasteInPlaceKey(event);
      if ((!command && !inPlace) || event.defaultPrevented) return;
      if (shouldIgnoreViewerHotkeyTarget(event.target)) return;
      if (!command) {
        const under = readCopiedMarks() ? pagePointUnderPointer() : null;
        if (!under) return;
        event.preventDefault();
        runMarkCommand("paste-in-place", [], { pageKey: under.pageKey });
        return;
      }
      // Copying words the user picked stays the browser's job.
      const picked = window.getSelection?.();
      if ((command === "copy" || command === "cut") && picked && !picked.isCollapsed) return;
      const selected = Object.values(effectiveByPage)
        .flat()
        .filter((candidate) => selectedAnnotationIds.has(candidate.id));
      if (command === "paste") {
        if (!readCopiedMarks()) return;
      } else if (
        !selected.some((annotation) => markCanCopy(annotation.stroke)) &&
        !(command === "duplicate" && walkthroughId && pdfMarksPicked(walkthroughId) > 1)
      ) {
        return;
      }
      event.preventDefault();
      // Survey pastes at the pointer when it is over a page.
      const spot = command === "paste" ? pagePointUnderPointer() : null;
      runMarkCommand(command, selected, spot ?? undefined);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [effectiveByPage, ownsActiveViewer, pagePointUnderPointer, runMarkCommand, selectedAnnotationIds, walkthroughId]);

  // Arrow-key nudge (Survey): 1 pt a press, 10 with Shift, clamped to the
  // page. Marks show where they will land at once; a burst saves as one Undo
  // step once the keys have been let go for a moment.
  const [nudge, setNudge] = useState<{ dxPt: number; dyPt: number } | null>(null);
  const nudgeRef = useRef<{ dxPt: number; dyPt: number } | null>(null);
  const nudgeTimerRef = useRef<number | null>(null);
  const nudgeTargets = useMemo(
    () =>
      Object.values(effectiveByPage)
        .flat()
        .filter(
          (annotation) =>
            selectedAnnotationIds.has(annotation.id) &&
            !annotation.stroke.locked &&
            !annotation.stroke.textMarkup,
        ),
    [effectiveByPage, selectedAnnotationIds],
  );
  const nudgeTargetsRef = useRef(nudgeTargets);
  useEffect(() => {
    nudgeTargetsRef.current = nudgeTargets;
  }, [nudgeTargets]);
  // The Nodes and the PDF's own marks picked too, held from the first arrow key.
  const nudgeNodesRef = useRef<ReturnType<typeof holdPickOnEveryPage>>(new Map());
  const [nudgeNodeBoxes, setNudgeNodeBoxes] = useState<ReadonlyMap<string, PickBox> | undefined>();
  const nudgePreview = useMemo(
    () => (nudge ? nudgedStrokes(nudgeTargets, nudge, annotationPageKey, nudgeNodeBoxes) : null),
    [nudge, nudgeNodeBoxes, nudgeTargets],
  );
  const shiftNudgedNodes = useCallback(
    (by: { dxPt: number; dyPt: number }, act: (mover: PickMover, dx: number, dy: number) => void) => {
      const marks = marksByPage(nudgeTargetsRef.current, annotationPageKey);
      for (const [page, { mover, box }] of nudgeNodesRef.current) {
        const shift = nudgeShift(page, unionPickBox([box, marksBox(marks.get(page) ?? [])]), by);
        act(mover, shift?.dx ?? 0, shift?.dy ?? 0);
      }
    },
    [],
  );
  const commitNudge = useCallback(() => {
    if (nudgeTimerRef.current !== null) window.clearTimeout(nudgeTimerRef.current);
    nudgeTimerRef.current = null;
    const pending = nudgeRef.current;
    nudgeRef.current = null;
    if (!pending) return;
    const nodeBoxes = new Map([...nudgeNodesRef.current].map(([page, held]) => [page, held.box]));
    const moved = nudgedStrokes(nudgeTargetsRef.current, pending, annotationPageKey, nodeBoxes);
    const changes = nudgeTargetsRef.current.flatMap((annotation) => {
      const stroke = moved.get(annotation.id);
      return stroke ? [{ annotation, stroke }] : [];
    });
    const stepId = nodeBoxes.size > 0 ? cryptoRandomUuid() : null;
    if (stepId) shiftNudgedNodes(pending, (mover, dx, dy) => mover.drop(dx, dy, stepId));
    nudgeNodesRef.current = new Map();
    if (changes.length > 0) void handlePartialErase(changes, stepId);
    setNudge(null);
  }, [handlePartialErase, shiftNudgedNodes]);
  const commitNudgeRef = useRef(commitNudge);
  useEffect(() => {
    commitNudgeRef.current = commitNudge;
  }, [commitNudge]);
  // A new pick, or leaving the viewer, saves a nudge still waiting.
  useEffect(() => () => commitNudgeRef.current(), [selectedAnnotationIds]);
  useEffect(() => {
    if (!ownsActiveViewer) return;
    // Capture: a nudge still waiting is saved before the Undo, Delete or
    // Copy key's own listener runs.
    const onKeyDownCapture = (event: KeyboardEvent) => {
      if (!nudgeRef.current || isArrowKey(event.key) || MODIFIER_KEYS.has(event.key)) return;
      commitNudgeRef.current();
    };
    // Bubble: a focused menu, list or slider that uses the arrows keeps them.
    const onKeyDown = (event: KeyboardEvent) => {
      const delta = nudgeDeltaForKey(event);
      if (!delta || event.defaultPrevented) return;
      if (shouldIgnoreViewerHotkeyTarget(event.target) || ownsArrowKeys(event.target)) return;
      if (!nudgeRef.current) {
        nudgeNodesRef.current = holdPickOnEveryPage(walkthroughId, ["nodes", "imported"]);
        setNudgeNodeBoxes(new Map([...nudgeNodesRef.current].map(([page, held]) => [page, held.box])));
      }
      if (nudgeTargetsRef.current.length === 0 && nudgeNodesRef.current.size === 0) return;
      event.preventDefault();
      const current = nudgeRef.current ?? { dxPt: 0, dyPt: 0 };
      const next = { dxPt: current.dxPt + delta.dx, dyPt: current.dyPt + delta.dy };
      nudgeRef.current = next;
      setNudge(next);
      shiftNudgedNodes(next, (mover, dx, dy) => mover.preview(dx, dy));
      if (nudgeTimerRef.current !== null) window.clearTimeout(nudgeTimerRef.current);
      // Saved after a key-up; this longer wait covers a key-up never seen.
      nudgeTimerRef.current = window.setTimeout(() => commitNudgeRef.current(), NUDGE_HELD_GRACE_MS);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (!isArrowKey(event.key) || !nudgeRef.current) return;
      if (nudgeTimerRef.current !== null) window.clearTimeout(nudgeTimerRef.current);
      nudgeTimerRef.current = window.setTimeout(() => commitNudgeRef.current(), NUDGE_IDLE_COMMIT_MS);
    };
    // A press starts something new: what the arrows moved is saved first.
    const onPress = () => commitNudgeRef.current();
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("keydown", onKeyDownCapture, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("keydown", onKeyDownCapture, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [ownsActiveViewer, shiftNudgedNodes, walkthroughId]);

  // Survey's draw-order keys, and Shift+S for the snapping switch.
  const [snapNotice, setSnapNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!ownsActiveViewer) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || shouldIgnoreViewerHotkeyTarget(event.target)) return;
      if (isSnapToggleKey(event)) {
        event.preventDefault();
        const on = !readMarkSnapping();
        writeMarkSnapping(on);
        // A toast on the shared clock (toast-stack.tsx), a row of the stack.
        setSnapNotice(on ? "Snapping on" : "Snapping off");
        return;
      }
      const move = restackKeyMove(event);
      if (!move) return;
      const selected = Object.values(effectiveByPage)
        .flat()
        .filter((candidate) => selectedAnnotationIds.has(candidate.id));
      if (selected.length === 0) return;
      event.preventDefault();
      runMarkCommand(move, selected);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [effectiveByPage, ownsActiveViewer, runMarkCommand, selectedAnnotationIds]);

  const handleCopyDrop = useCallback(
    (pageKey: string, marks: Array<{ kind: "pen" | "highlighter"; stroke: AnnotationStroke }>) =>
      runMarkCommand(
        "place-copies",
        [],
        { pageKey },
        marks.map((mark) => ({ kind: mark.kind, stroke: mark.stroke as CanonicalAnnotationStroke })),
      ),
    [runMarkCommand],
  );

  // The page under a point of the screen, and where on it that is.
  const pageSpotAt = useCallback(
    (clientX: number, clientY: number) => {
      for (const page of pages) {
        const svg = document.querySelector<SVGSVGElement>(
          `svg[data-stroke-layer-page="${CSS.escape(page.pageKey)}"]`,
        );
        if (!svg) continue;
        const local = clientPointInSvg(svg, clientX, clientY);
        const box = svg.getBoundingClientRect();
        const width = svg.clientWidth || box.width;
        const height = svg.clientHeight || box.height;
        if (!local || width <= 0 || height <= 0) continue;
        const xPct = local.x / width;
        const yPct = local.y / height;
        if (xPct < 0 || xPct > 1 || yPct < 0 || yPct > 1) continue;
        return { page, svg, center: { xPct, yPct }, width, height };
      }
      return null;
    },
    [pages],
  );

  type PageSpot = NonNullable<ReturnType<typeof pageSpotAt>>;
  const heldStroke = useCallback((held: HeldMark, spot: PageSpot): AnnotationStroke | null => {
    if (held.kind === "library") return null;
    if (held.kind === "stamp") {
      return stampStroke({ text: held.text, center: spot.center, pageWidth: spot.width, pageHeight: spot.height });
    }
    const pageSizePt = pageSizeAt(spot);
    const stroke = imageStroke({ image: held.image, center: spot.center, pageSizePt }) as AnnotationStroke | null;
    return (
      stroke && {
        ...stroke,
        ...(held.audio ? { audio: held.audio } : {}),
        ...(held.subject ? { subject: held.subject } : {}),
      }
    );
  }, []);
  /** Saves a mark that no drag drew; it is the pick, as in Survey. */
  const placeMark = useCallback(
    (page: (typeof pages)[number], stroke: AnnotationStroke) => {
      const shown: string[] = [];
      const save = handleStrokeFinalized(
        {
          pageKey: page.pageKey,
          floorId: page.floorId,
          pageIndex: page.pageIndex,
          kind: "pen",
          points: stroke.points,
          pointerId: -1,
          shapeStroke: stroke,
        },
        { onShown: (id) => shown.push(id) },
      );
      settleTool([{ stroke }]);
      void pickNewMarks(shown, [save]);
    },
    [handleStrokeFinalized, pickNewMarks, settleTool],
  );
  useMarkRequests({
    walkthroughId,
    active: ownsActiveViewer,
    marks: effectiveByPage,
    savedAnnotation,
    place: (pageKey, stroke) => {
      const page = pages.find((candidate) => candidate.pageKey === pageKey);
      if (page) placeMark(page, stroke);
    },
    update: handleStrokeUpdated,
  });
  const placeHeldMark = useCallback(
    (held: HeldMark, spot: PageSpot) => {
      if (held.kind === "library") {
        const { pageKey } = spot.page;
        void placeSavedItem(held.item, {
          center: spot.center,
          page: pageSizeAt(spot),
          scale: landingScaleRef.current(pageKey),
          pageNumber: pages.findIndex((page) => page.pageKey === pageKey) + 1,
          place: (marks) => runMarkCommand("place-copies", [], { pageKey }, marks),
        });
        return;
      }
      const stroke = heldStroke(held, spot);
      if (stroke) placeMark(spot.page, stroke);
    },
    [heldStroke, pages, placeMark, runMarkCommand],
  );
  const placeHeldMarkAt = useCallback(
    (held: HeldMark, clientX: number, clientY: number) => {
      const spot = pageSpotAt(clientX, clientY);
      if (spot) placeHeldMark(held, spot);
    },
    [pageSpotAt, placeHeldMark],
  );
  const dropPick = useCallback(() => {
    if (walkthroughId) replaceMarkSelection(walkthroughId, { nativeIds: [] });
  }, [walkthroughId]);
  const heldMarkSizeAt = useCallback(
    (held: HeldMark, clientX: number, clientY: number): HeldMarkSize | null => {
      const spot = pageSpotAt(clientX, clientY);
      if (spot && held.kind === "library") {
        const matrix = svgScreenTransform(spot.svg) ?? { a: 1, b: 0, c: 0, d: 1 };
        const page = pageSizeAt(spot);
        const size = savedItemSize(held.item);
        return {
          width: (size.width / page.width) * spot.width * Math.hypot(matrix.a, matrix.b),
          height: (size.height / page.height) * spot.height * Math.hypot(matrix.c, matrix.d),
          angle: Math.round((Math.atan2(matrix.b, matrix.a) * 180) / Math.PI),
        };
      }
      const ring = spot && heldStroke(held, spot)?.points;
      const [p0, p1, , p3] = ring || [];
      if (!spot || !p0 || !p1 || !p3) return null;
      const matrix = svgScreenTransform(spot.svg) ?? { a: 1, b: 0, c: 0, d: 1 };
      const side = (end: StrokePoint) => {
        const x = (end.xPct - p0.xPct) * spot.width;
        const y = (end.yPct - p0.yPct) * spot.height;
        return { x: matrix.a * x + matrix.c * y, y: matrix.b * x + matrix.d * y };
      };
      const across = side(p1);
      const down = side(p3);
      return {
        width: Math.hypot(across.x, across.y),
        height: Math.hypot(down.x, down.y),
        angle: Math.round((Math.atan2(across.y, across.x) * 180) / Math.PI),
      };
    },
    [heldStroke, pageSpotAt],
  );

  /** The middle of the page being read: where Survey's library puts a tapped item. */
  const middleOfPageInView = useCallback((): PageSpot | null => {
    const page = pages.find((candidate) => candidate.pageKey === activePageKey) ?? pages[0];
    const svg = page && document.querySelector<SVGSVGElement>(`svg[data-stroke-layer-page="${CSS.escape(page.pageKey)}"]`);
    if (!page || !svg) return null;
    const box = svg.getBoundingClientRect();
    const width = svg.clientWidth || box.width;
    const height = svg.clientHeight || box.height;
    return width > 0 && height > 0 ? { page, svg, center: { xPct: 0.5, yPct: 0.5 }, width, height } : null;
  }, [activePageKey, pages]);

  // A stamp tapped with a finger lands mid-view and is the pick, as in Survey.
  useEffect(() => {
    if (!ownsActiveViewer) return;
    const onPlace = (event: Event) => {
      const detail = (event as CustomEvent<PlaceStampRequest>).detail;
      if (!detail || detail.walkthroughId !== walkthroughId) return;
      const spot = pageSpotAt(window.innerWidth / 2, window.innerHeight / 2);
      if (!spot) {
        setHistoryError({ message: "Scroll a page into view, then pick the stamp again.", retryable: false });
        return;
      }
      placeHeldMark({ kind: "stamp", text: detail.text }, spot);
    };
    window.addEventListener(PLACE_STAMP_EVENT, onPlace);
    return () => window.removeEventListener(PLACE_STAMP_EVENT, onPlace);
  }, [ownsActiveViewer, pageSpotAt, placeHeldMark, setHistoryError, walkthroughId]);

  // An audio note, or a signature tapped with a finger, lands mid-view the same way.
  useEffect(() => {
    if (!ownsActiveViewer) return;
    return registerLibraryPlacer((item: LibraryItem | SavedItem, where: { center?: true; clientX?: number; clientY?: number }) => {
      const held = libraryMark(item);
      const spot = where.center
        ? held?.kind === "library"
          ? middleOfPageInView()
          : pageSpotAt(window.innerWidth / 2, window.innerHeight / 2)
        : pageSpotAt(where.clientX ?? 0, where.clientY ?? 0);
      if (!spot || !held) return false;
      placeHeldMark(held, spot);
      return true;
    });
  }, [middleOfPageInView, ownsActiveViewer, pageSpotAt, placeHeldMark]);

  // Images on a page: the toolbar's picture waits on the pointer when it can
  // aim. A pasted one lands where the pointer is over a page, else mid-view.
  const insertImageOn = useWebFeatureOn("insert-image") && ownsActiveViewer;
  useEffect(() => {
    if (!insertImageOn) return;
    let pointer: { clientX: number; clientY: number } | null = null;
    const onMove = (event: PointerEvent) => {
      pointer = { clientX: event.clientX, clientY: event.clientY };
    };
    const onInsert = (event: Event) => {
      const detail = (event as CustomEvent<InsertImageRequest>).detail;
      if (!detail || detail.walkthroughId !== walkthroughId) return;
      const at = detail.at ?? null;
      const spot =
        (at ? pageSpotAt(at.clientX, at.clientY) : null) ??
        pageSpotAt(window.innerWidth / 2, window.innerHeight / 2);
      if (!spot && !detail.aim) {
        setHistoryError({ message: "Scroll a page into view, then add the image again.", retryable: false });
        return;
      }
      void imageFileToStrokeImage(detail.file)
        .catch((error: unknown) => {
          console.warn("[insert-image] could not read the picture", error);
          return { problem: pictureProblem(error) };
        })
        .then((image) => {
          if (!image) setHistoryError({ message: pictureProblem(null), retryable: false });
          else if ("problem" in image) setHistoryError({ message: image.problem, retryable: false });
          else if (detail.aim) holdImage(image);
          else if (spot) placeHeldMark({ kind: "image", image }, spot);
        });
    };
    const onPaste = (event: ClipboardEvent) => {
      if (event.defaultPrevented || shouldIgnoreViewerHotkeyTarget(event.target)) return;
      if (shouldIgnoreViewerHotkeyTarget(document.activeElement)) return;
      const file = [...(event.clipboardData?.files ?? [])].find((f) => /^image\//i.test(f.type));
      if (!file) return;
      event.preventDefault();
      requestInsertImage({ walkthroughId, file, at: pointer });
    };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener(INSERT_IMAGE_EVENT, onInsert);
    document.addEventListener("paste", onPaste);
    const stopTaking = walkthroughId
      ? takePagePictures({ walkthroughId, pageAt: (x, y) => pageSpotAt(x, y)?.svg ?? null })
      : null;
    return () => {
      stopTaking?.();
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener(INSERT_IMAGE_EVENT, onInsert);
      document.removeEventListener("paste", onPaste);
    };
  }, [insertImageOn, pageSpotAt, placeHeldMark, setHistoryError, walkthroughId]);

  // A finished mark from outside the layer (the phone's Counter): saved as a
  // new mark of the page's own, so Undo here takes it back.
  useEffect(() => {
    if (!ownsActiveViewer) return;
    const onAdd = (event: Event) => {
      const detail = (event as CustomEvent<AddMarkRequest>).detail;
      if (!detail || detail.walkthroughId !== walkthroughId) return;
      const page = pages.find((p) => p.floorId === detail.floorId && p.pageIndex === detail.pageIndex);
      const stroke = detail.stroke;
      if (!page || !stroke || typeof stroke !== "object" || !Array.isArray(stroke.points) || !stroke.points.length) return;
      if (detail.kind !== "pen" && detail.kind !== "highlighter") return;
      void handleStrokeFinalized({
        pageKey: page.pageKey,
        floorId: page.floorId,
        pageIndex: page.pageIndex,
        kind: detail.kind,
        points: stroke.points,
        pointerId: -1,
        shapeStroke: stroke,
      });
    };
    window.addEventListener(ADD_MARK_EVENT, onAdd);
    return () => window.removeEventListener(ADD_MARK_EVENT, onAdd);
  }, [handleStrokeFinalized, ownsActiveViewer, pages, walkthroughId]);

  // Set page scale, on one page or all of them: every measurement there reads
  // in the new scale, a page with none keeps it in its own record, and a
  // calibration line stays as a Length. One Undo takes all of it back.
  const [defaultScale, setDefaultScale] = useState<MeasureScale | null>(null);
  useEffect(() => {
    queueMicrotask(() => {
      const saved = readDefaultMeasureScale();
      if (isValidMeasureScale(saved)) setDefaultScale(saved);
    });
  }, []);
  // Undo of a scale set with "Set as default" puts the old default back too.
  useEffect(() => {
    if (!ownsActiveViewer) return;
    return registerViewerHistory("measureDefault", async (direction, command) => {
      const scale = command[direction] as MeasureScale | null;
      saveDefaultMeasureScale(scale);
      setDefaultScale(scale);
      return { ok: true, command: null };
    });
  }, [ownsActiveViewer, registerViewerHistory]);
  // Wall area and Volume ask their height or depth when picked, and draw with it.
  const [measureDepth, setMeasureDepth] = useState(1);
  useEffect(() => {
    queueMicrotask(() => setMeasureDepth(loadMeasureDepth()));
  }, []);
  const [depthAsk, setDepthAsk] = useState<{ tool: ToolId; kind: DepthMeasureKind | null }>({ tool: activeTool, kind: null });
  if (depthAsk.tool !== activeTool) {
    const kind = isMeasureTool(activeTool) ? measureKindForTool(activeTool) : null;
    setDepthAsk({ tool: activeTool, kind: ownsActiveViewer && isDepthMeasureKind(kind) ? kind : null });
  }
  const scaleOfPage = (pageKey: string | null) =>
    (pageKey ? scaleRecords[pageKey]?.stroke.pageScale ?? pageMeasureScale(effectiveByPage[pageKey] ?? []) : null) ?? defaultScale;
  useEffect(() => {
    landingScaleRef.current = scaleOfPage;
  });
  useEffect(() => {
    // A step of its own, so it reads the scales that just loaded.
    if (!pagesCopy || appliedPagesCopyRef.current === pagesCopy) return;
    appliedPagesCopyRef.current = pagesCopy;
    runMarkCommand("apply-to-pages", pagesCopy.targets, { ...pagesCopy.target, loaded: true });
  }, [pagesCopy, runMarkCommand]);
  const [scaleStep, setScaleStep] = useState<{
    scale: MeasureScale;
    resetOwn: boolean;
    pageKeys: ReadonlySet<string>;
    line: LiveStroke | null;
    groupId: string;
  } | null>(null);
  const appliedScaleStepRef = useRef<typeof scaleStep>(null);
  const scaleOfPageRef = useRef(scaleOfPage);
  useLayoutEffect(() => {
    scaleOfPageRef.current = scaleOfPage;
  });
  const handleApplyScale = useCallback(
    async (pageKey: string, scale: MeasureScale, { allPages, setDefault, resetOwn }: ApplyScaleOptions, line: LiveStroke | null) => {
      const before = scaleOfPageRef.current(pageKey);
      // The depth the tool draws with stays the same real size.
      setMeasureDepth((depth) => carryMeasureDepth(depth, before, scale));
      const groupId = crypto.randomUUID();
      if (setDefault) {
        saveDefaultMeasureScale(scale);
        setDefaultScale(scale);
        commitViewerHistory("measureDefault", { walkthroughId, undo: defaultScale, redo: scale }, { groupId });
      }
      let everyPage = allPages;
      if (allPages) {
        try {
          await loadAllAnnotations();
        } catch {
          everyPage = false;
          setHistoryError({
            message: "Couldn’t reach the other pages. The scale is set on this page only.",
            retryable: false,
          });
        }
      }
      // A step of its own, so it reads the marks that just loaded.
      const shown = pages.map((page) => page.pageKey).filter((key) => pageNumberOf(key) > 0);
      setScaleStep({ scale, resetOwn, pageKeys: new Set(everyPage ? shown : [pageKey]), line, groupId });
    },
    [commitViewerHistory, defaultScale, loadAllAnnotations, pageNumberOf, pages, setHistoryError, walkthroughId],
  );
  useEffect(() => {
    if (!scaleStep || appliedScaleStepRef.current === scaleStep) return;
    appliedScaleStepRef.current = scaleStep;
    const { scale, resetOwn, pageKeys, line, groupId } = scaleStep;
    const changes: SavedStrokeMutation[] = [];
    const bare: typeof pages = [];
    for (const page of pages) {
      if (!pageKeys.has(page.pageKey)) continue;
      const marks = effectiveByPage[page.pageKey] ?? [];
      const record = scaleRecords[page.pageKey];
      changes.push(...restampMeasurements(marks, scale, { resetOwn }));
      if (record && !sameMeasureScale(record.stroke.pageScale, scale)) {
        changes.push({ annotation: record, stroke: { ...record.stroke, pageScale: scale } as AnnotationStroke });
      }
      const measured = line?.pageKey === page.pageKey || marks.some((mark) => mark.stroke.measure && !mark.stroke.locked && (resetOwn || !mark.stroke.measure.ownScale));
      if (!record && !measured) bare.push(page);
    }
    void (async () => {
      if (line) void handleStrokeFinalized(line, { historyGroupId: groupId });
      if (changes.length > 0) await handlePartialErase(changes, groupId);
      const batch = newMarkSaveBatch();
      await Promise.all(
        bare.map(({ pageKey, floorId, pageIndex }) => {
          const stroke = pageScaleStroke(scale);
          return handleStrokeFinalized(
            { pageKey, floorId, pageIndex, kind: "pen", points: stroke.points, pointerId: -1, shapeStroke: stroke },
            { historyGroupId: groupId, batch },
          );
        }),
      );
    })();
  }, [effectiveByPage, handlePartialErase, handleStrokeFinalized, pages, scaleRecords, scaleStep]);

  const visibleMutationError = mutationError ?? historyError;
  const keptNews = Boolean(mutationError?.kept);

  // Properties panel (Nightly): typed X / Y / W / H / Turn come back here and
  // save like a drag, as one Undo step.
  const [propertiesEnabled, setPropertiesEnabled] = useState(false);
  useEffect(() => {
    queueMicrotask(() => setPropertiesEnabled(isWebFeatureOn("properties-panel")));
  }, []);
  useEffect(() => {
    if (!ownsActiveViewer || !propertiesEnabled) return;
    const onApply = (event: Event) => {
      const detail = (event as CustomEvent<PropertiesApplyDetail>).detail;
      if (!detail || detail.walkthroughId !== walkthroughId) return;
      const byId = new Map(
        Object.values(effectiveByPage)
          .flat()
          .map((annotation) => [annotation.id, annotation] as const),
      );
      const changes = detail.changes.flatMap(({ annotationId, stroke, paintOnly }) => {
        const annotation = byId.get(annotationId);
        if (!annotation || annotation.stroke.locked) {
          return [];
        }
        if (!stroke || typeof stroke !== "object") return [];
        const next = paintOnly
          ? mergeMarkPaint(annotation.stroke, stroke as AnnotationStroke)
          : (stroke as AnnotationStroke);
        return [{ annotation, stroke: next }];
      });
      if (changes.length > 0) void handlePartialErase(changes, detail.groupId);
    };
    window.addEventListener(PROPERTIES_APPLY_EVENT, onApply);
    return () => window.removeEventListener(PROPERTIES_APPLY_EVENT, onApply);
  }, [effectiveByPage, handlePartialErase, ownsActiveViewer, propertiesEnabled, walkthroughId]);

  // The menu over words picked with Text Select (Survey's quick menu): a mark
  // goes on every page the words are on, as one step to undo. Pressed again on
  // words that have the mark, it comes off them.
  const { textSelect, textDrag } = useSelectionMode();
  const marksOnPick = useCallback(
    (kind: SavedTextMarkupKind | "link", pick: PageTextPick) =>
      (effectiveByPage[pick.pageKey] ?? []).filter(({ stroke }) => {
        if (stroke.locked) return false;
        if (kind === "link") return Boolean(stroke.link) && boxesPickedLine(stroke.points, pick.rects);
        return stroke.textMarkup?.kind === kind && markCoversPick({ ...stroke, textMarkup: stroke.textMarkup }, pick.rects);
      }),
    [effectiveByPage],
  );
  const textKindsOnPick = useCallback(
    (picks: readonly PageTextPick[]) =>
      TEXT_MARKUP_KINDS.filter((kind) => picks.every((pick) => marksOnPick(kind, pick).length > 0)),
    [marksOnPick],
  );
  /** Saves marks on the words as one step to undo; with `pick` they are the pick. */
  const placeOnWords = useCallback(
    (marks: ReadonlyArray<{ pageKey: string; stroke: AnnotationStroke }>, pick: boolean, stepId?: string) => {
      const historyGroupId = stepId ?? (marks.length > 1 ? crypto.randomUUID() : null);
      const shown: string[] = [];
      const batch = marks.length > 1 ? newMarkSaveBatch() : undefined;
      const saves = marks.flatMap(({ pageKey, stroke }) => {
        const page = pages.find((entry) => entry.pageKey === pageKey);
        if (!page) return [];
        return [
          handleStrokeFinalized(
            { ...page, kind: stroke.textMarkup ? "highlighter" : "pen", points: stroke.points, pointerId: -1, shapeStroke: stroke },
            { historyGroupId, batch, onShown: (id) => shown.push(id) },
          ),
        ];
      });
      if (pick) void pickNewMarks(shown, saves);
    },
    [handleStrokeFinalized, pages, pickNewMarks],
  );
  const addTextMarks = useCallback(
    (kind: TextMarkupKind, picks: readonly PageTextPick[], pick = false, overlapMode = strokeStyles.highlighter.blendMode) => {
      const { color, opacity } = strokeStyles.textMarks[kind];
      placeOnWords(
        picks
          .filter((words) => marksOnPick(kind, words).length === 0)
          .map((words) => ({ pageKey: words.pageKey, stroke: textHighlightStroke(words, color, kind, opacity, overlapMode) })),
        pick,
      );
    },
    [placeOnWords, strokeStyles, marksOnPick],
  );
  // The picked text mark, whose words the row of marks works on.
  const pickedTextMark = useMemo(() => {
    if (!ownsActiveViewer || activeTool !== "select" || selectedAnnotationIds.size !== 1) return null;
    const [id] = selectedAnnotationIds;
    return Object.values(effectiveByPage).flat().find((mark) => mark.id === id && mark.stroke.textMarkup && !mark.stroke.locked) ?? null;
  }, [activeTool, effectiveByPage, ownsActiveViewer, selectedAnnotationIds]);
  /** Takes marks off the page; the pick goes to the oldest mark left on the same words, as in Survey. */
  const removeFromWords = useCallback(
    (changes: Array<{ annotation: AnnotationRecord; stroke: AnnotationStroke | null }>) => {
      if (changes.length === 0) return;
      const gone = new Set(changes.map(({ annotation }) => annotation.id));
      if (pickedTextMark?.stroke.textMarkup && walkthroughId) {
        const pageKey = annotationPageKey(pickedTextMark);
        const { text, quads } = pickedTextMark.stroke.textMarkup;
        const words = { pageKey, text, rects: quads.map(rectFromQuad) };
        const left = new Set(SAVED_TEXT_MARKUP_KINDS.flatMap((kind) => marksOnPick(kind, words)).map(({ id }) => id));
        const next = effectiveByPage[pageKey]?.find(({ id }) => left.has(id) && !gone.has(id));
        replaceMarkSelection(walkthroughId, { nativeIds: next ? [next.id] : [] });
      }
      void handlePartialErase(changes);
    },
    [effectiveByPage, handlePartialErase, marksOnPick, pickedTextMark, walkthroughId],
  );
  const markPickedText = useCallback(
    (kind: TextMarkupKind, picks: readonly PageTextPick[]) => {
      if (!textKindsOnPick(picks).includes(kind)) {
        const source = pickedTextMark?.stroke.textMarkup;
        addTextMarks(kind, picks, Boolean(source), source?.kind === "highlight" ? source.overlapMode : undefined);
        return;
      }
      removeFromWords(
        picks.flatMap((pick) =>
          marksOnPick(kind, pick).map((annotation) => ({
            annotation,
            stroke: markWithoutPick({ ...annotation.stroke, textMarkup: annotation.stroke.textMarkup! }, pick),
          })),
        ),
      );
    },
    [addTextMarks, pickedTextMark, removeFromWords, textKindsOnPick, marksOnPick],
  );
  const linkPages = useMemo(
    () => ({
      numberOf: (floorId: string, pageIndex: number) => pageNumberOf(`${floorId}:${pageIndex}`),
      placeAt: (number: number) => pages.find(({ pageKey }) => pageNumberOf(pageKey) === number) ?? null,
      sizeOf: () => null,
    }),
    [pageNumberOf, pages],
  );

  // A Text tool that rides the words: letting go of the drag does its work.
  const textDragKind: TextDragKind = strokeStyles.highlighter.textMarkupKind ?? "highlight";
  const finishTextDrag = useCallback(
    (picks: readonly PageTextPick[]) => {
      if (picks.length === 0) return;
      if (textDragKind === "redact") {
        if (!walkthroughId) return;
        // Nothing is saved: the card asks first, and the words stay picked.
        redactionRequests.send({
          walkthroughId,
          marks: picks.map(({ pageKey, rects }) => ({ id: crypto.randomUUID(), pageKey, rects })),
        });
        return;
      }
      if (textDragKind === "remove") {
        const changes = picks.flatMap((pick) =>
          (effectiveByPage[pick.pageKey] ?? []).flatMap((annotation) => {
            const { stroke } = annotation;
            const markup = stroke.textMarkup;
            if (!markup || markup.kind === "redact" || stroke.locked) return [];
            const mark = { ...stroke, textMarkup: markup };
            if (!markTouchesPick(mark, pick.rects)) return [];
            return [{ annotation, stroke: markWithoutPick(mark, pick) }];
          }),
        );
        if (changes.length > 0) void handlePartialErase(changes);
      } else {
        addTextMarks(textDragKind, picks);
      }
      window.getSelection()?.removeAllRanges();
    },
    [addTextMarks, effectiveByPage, handlePartialErase, textDragKind, walkthroughId],
  );
  const pickedWords = () => {
    const words = window.getSelection();
    return walkthroughId && words && words.rangeCount > 0 && !words.isCollapsed
      ? pickedTextByPage(words.getRangeAt(0), walkthroughId)
      : [];
  };
  const wordsHost = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    wordsHost.current = document.body;
  }, []);
  const dragPaint = styleForTool(strokeStyles, "text-highlight");
  useTextHighlightMode({
    on: ownsActiveViewer && textDrag,
    wrapperRef: wordsHost,
    kind: textDragKind,
    paint: { color: dragPaint.color, opacity: dragPaint.opacity * 100 },
    getSelection: () => ({ activeMarkupTypes: textKindsOnPick(pickedWords()) }),
    apply: () => finishTextDrag(pickedWords()),
  });

  return (
    <>
      {propertiesEnabled && ownsActiveViewer ? (
        <PropertiesPanel walkthroughId={walkthroughId} />
      ) : null}
      {ownsActiveViewer && walkthroughId && (textSelect || pickedTextMark) ? (
        <TextWordTools
          walkthroughId={walkthroughId}
          words={textSelect}
          dragging={textDrag}
          picked={pickedTextMark}
          paints={strokeStyles.textMarks}
          marksOn={marksOnPick}
          linkPages={linkPages}
          numPages={pages.length}
          onMark={markPickedText}
          onRemove={(marks) =>
            removeFromWords(
              marks.map((annotation) => ({ annotation, stroke: null })),
            )
          }
          onLink={(strokes, replaced) => {
            const stepId = replaced.length > 0 ? crypto.randomUUID() : undefined;
            if (stepId) void handlePartialErase(replaced.map((annotation) => ({ annotation, stroke: null })), stepId);
            placeOnWords(strokes, false, stepId);
          }}
          onPick={({ id }) => replaceMarkSelection(walkthroughId, { nativeIds: [id] })}
        />
      ) : null}
      {ownsActiveViewer ? <HeldMarkLayer sizeAt={heldMarkSizeAt} place={placeHeldMarkAt} onLetGo={dropPick} /> : null}
      <StackedToast show={Boolean(snapNotice) && ownsActiveViewer} kind="info" clockKey={snapNotice} onDone={() => setSnapNotice(null)}>
        <div role="status" data-snap-notice="" className={TOAST}>
          {snapNotice}
        </div>
      </StackedToast>
      {/* A row of the viewer's toast stack (toast-stack.tsx): it fades out
          instead of cutting and never covers another toast. Only the viewer
          on screen shows it; cached viewers stay mounted. */}
      <StackedToast
        show={Boolean(importedPaste.notice)}
        kind="info"
        onDone={importedPaste.dismissNotice}
        clockKey={importedPaste.noticeKey}
      >
        <div role="status" className={TOAST}>{importedPaste.notice}</div>
      </StackedToast>
      {/* Work kept with no connection is news, so it is plain and leaves by
          itself; it covered an open Node's name and buttons on a phone. */}
      <StackedToast
        show={Boolean(visibleMutationError) && activeViewer.isActive}
        kind={keptNews ? "info" : undefined}
        ms={KEPT_NEWS_MS}
        clockKey={visibleMutationError}
        onDone={dismissMutationError}
      >
        <div role="status" className={keptNews ? TOAST : TOAST_ERROR}>
          <span>{visibleMutationError?.message}</span>
          {visibleMutationError?.retryable ? (
            <button
              type="button"
              onClick={() => void retryMutation()}
              className={TOAST_ACTION}
            >
              Try again
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Dismiss stroke message"
            className="shrink-0 cursor-pointer text-[var(--ink-soft)] hover:text-[var(--ink)]"
            onClick={() => {
              dismissMutationError();
              setHistoryError(null);
            }}
          >
            <CloseIcon size={13} />
          </button>
        </div>
      </StackedToast>
      {pages.map(({ floorId, pageIndex, pageKey }, index) => (
        <PortalToPageWrapper
          key={pageKey}
          floorId={floorId}
          pageIndex={pageIndex}
        >
          <PageStrokeOverlayWhenNear
            floorId={floorId}
            pageIndex={pageIndex}
            pageKey={pageKey}
            isActivePage={activePageKey === null || activePageKey === pageKey}
            activeTool={activeTool}
            canSelect={ownsActiveViewer}
            canMutate={ownsActiveViewer}
            eraserMode={strokeStyles.eraser.mode}
            eraserRadiusPt={strokeStyles.eraser.radiusPx}
            penStyle={styleForTool(strokeStyles, activeTool)}
            highlighterStyle={highlighterStyle}
            textStyle={activeTool === "callout" ? strokeStyles.callout : strokeStyles.text}
            annotations={shownByPage[pageKey] ?? NO_MARKS}
            scaleRecord={scaleRecords[pageKey]}
            defaultScale={defaultScale}
            measureDepth={measureDepth}
            askingDepth={depthAsk.kind !== null}
            pageNumber={(pagePositions?.get(pageKey) ?? index) + 1}
            pagesShown={pagePositions?.size ?? pages.length}
            pageNumberOf={pageNumberOf}
            onApplyScale={handleApplyScale}
            selectedAnnotationIds={selectedAnnotationIds}
            liveStroke={
              liveStroke && liveStroke.pageKey === pageKey ? liveStroke : null
            }
            liveStrokeRef={liveStrokeRef}
            onStrokeStart={handleStrokeStart}
            onStrokePoint={handleStrokePoint}
            onStrokePoints={handleStrokePoints}
            onStrokeEnd={handleStrokeEnd}
            onStrokeCancel={handleStrokeCancel}
            onTextCreate={(stroke) => void finishDrawnMark(stroke)}
            onTextDrag={finishTextDrag}
            nextCounterPin={nextCounterPin}
            onEraseAnnotation={handleEraseAnnotation}
            onUpdateAnnotation={handleStrokeUpdated}
            onPreviewStrokes={previewStrokes}
            savedAnnotation={savedAnnotation}
            onPartialErase={handlePartialErase}
            onEditingText={setEditingTextId}
            onPartialEraseRejected={reportPartialEraseRejected}
            onSelectAnnotation={selectAnnotation}
            onChangeSelection={changeSelection}
            onCopyDrop={handleCopyDrop}
            nudgePreview={nudgePreview}
            onClearSelection={clearSelection}
            onPageRendered={loadPageAnnotations}
            hasCopiedMark={hasCopiedMark}
            importedPastePage={importedPaste.source}
            pageActions={canvasPageActions}
            onMarkCommand={runMarkCommand}
            onNotice={setSnapNotice}
            walkthroughId={walkthroughId}
          />
        </PortalToPageWrapper>
      ))}
      {depthAsk.kind && ownsActiveViewer ? (
        <MeasureDepthDialog
          key={depthAsk.kind}
          kind={depthAsk.kind}
          initialDepth={measureDepth}
          scale={scaleOfPage(activePageKey)}
          onApply={(depth) => {
            setMeasureDepth(depth);
            rememberMeasureDepth(depth);
            setDepthAsk({ tool: activeTool, kind: null });
          }}
          // The Measure row stays open with nothing armed, so another can be picked.
          onCancel={() => openToolRow("measure")}
        />
      ) : null}
    </>
  );
}

// Shift held for 10 pt steps must not save the nudge it is part of.
const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta"]);

/** How far off a grabber a right click still means it, in screen px. */
const HANDLE_MENU_REACH_PX = 6;

type ArrangeCommand = `align-${AlignMode}` | `space-${DistributeMode}`;
type MarkCommand =
  | MarkClipboardCommand
  | "paste-in-place"
  | ArrangeCommand
  | "delete"
  | "front"
  | "back"
  | "forward"
  | "backward"
  | "place-copies"
  | "flip-horizontal"
  | "flip-vertical"
  | "apply-to-pages"
  | "lock"
  | "unlock"
  | "group"
  | "ungroup";

const NO_MARKS: AnnotationRecord[] = [];
const PageStrokeOverlayWhenNear = whenNear<PageStrokeOverlayProps>(PageStrokeOverlay);

type PageStrokeOverlayProps = {
  scaleRecord?: AnnotationRecord;
  /** The viewer's current page; only it shows the "No scale set" chip. */
  isActivePage?: boolean;
  walkthroughId: string;
  floorId: string;
  pageIndex: number;
  pageKey: string;
  activeTool: ToolId;
  canSelect: boolean;
  canMutate: boolean;
  eraserMode: "partial" | "entire";
  eraserRadiusPt: number;
  penStyle: Pick<
    StrokeToolStyle,
    | "color"
    | "widthPx"
    | "penType"
    | "lineStyle"
    | "startArrowhead"
    | "endArrowhead"
    | "fillColor"
    | "fillOpacity"
    | "cloudIntensity"
    | "hatch"
    | "curved"
  > & { opacity?: number };
  highlighterStyle: { color: string; widthPx: number; opacity?: number; penType?: PenType; blendMode?: "uniform"; textMarkupKind?: Exclude<TextDragKind, "highlight"> };
  textStyle: { color: string; widthPx: number; opacity: number; textFormat?: TextFormat };
  annotations: AnnotationRecord[];
  selectedAnnotationIds: ReadonlySet<string>;
  liveStroke: LiveStroke | null;
  liveStrokeRef: { readonly current: LiveStroke | null };
  onStrokeStart: (stroke: LiveStroke) => void;
  onStrokePoint: (point: StrokePoint, pointerId: number, sample?: LivePenSample) => void;
  /** Coalesced samples of one pointermove (Nightly suite-match). */
  onStrokePoints?: (
    points: ReadonlyArray<StrokePoint>,
    pointerId: number,
    samples?: ReadonlyArray<LivePenSample>,
  ) => void;
  onStrokeEnd: (
    pointerId: number,
    finalize?: (stroke: LiveStroke) => LiveStroke | null,
  ) => void;
  onStrokeCancel: (pointerId: number) => void;
  onTextCreate: (stroke: LiveStroke) => void;
  /** A finger let go of the sheet's words under a Text tool that marks them. */
  onTextDrag: (picks: readonly PageTextPick[]) => void;
  nextCounterPin: ReturnType<typeof useCounterEdits>["nextCounterPin"];
  onEraseAnnotation: (annotation: ServerAnnotationRecord) => void;
  onUpdateAnnotation: (
    annotation: ServerAnnotationRecord,
    stroke: AnnotationStroke,
  ) => void;
  /** Shows marks restyled without saving them; null puts them back. */
  onPreviewStrokes: (strokes: ReadonlyMap<string, AnnotationStroke> | null) => void;
  /** A mark as saved, whatever a preview shows. */
  savedAnnotation: (annotation: ServerAnnotationRecord) => ServerAnnotationRecord;
  /** Changes saved with the same step id undo together. */
  onPartialErase: (changes: SavedStrokeMutation[], stepId?: string | null) => void | Promise<void>;
  /** The saved text box whose words are open for typing, or null. */
  onEditingText: (annotationId: string | null) => void;
  onPartialEraseRejected: () => void;
  onApplyScale: (pageKey: string, scale: MeasureScale, options: ApplyScaleOptions, line: LiveStroke | null) => void;
  /** "Set as default" from Set page scale: what a page with no scale reads in. */
  defaultScale: MeasureScale | null;
  /** What a Wall area or a Volume is drawn with, and whether it is being asked. */
  measureDepth: number;
  askingDepth: boolean;
  /** The page's place in the drawing, from 1, and how many there are. */
  pageNumber: number;
  /** 0 for a page that is not in the document. */
  pageNumberOf: (pageKey: string) => number;
  pagesShown: number;
  onSelectAnnotation: (annotationId: string) => void;
  /** Shift-click adds a mark to the pick, Alt-click takes it out (Survey). */
  onChangeSelection: (annotationId: string, change: "add" | "remove") => void;
  /** Ctrl/Cmd + drag: copies land where the marks were let go (Survey). */
  onCopyDrop: (pageKey: string, marks: Array<{ kind: "pen" | "highlighter"; stroke: AnnotationStroke }>) => void;
  /** Marks being nudged with the arrow keys, shown where they will land. */
  nudgePreview: ReadonlyMap<string, AnnotationStroke> | null;
  onClearSelection: () => void;
  onPageRendered: (page: {
    floorId: string;
    pageIndex: number;
    pageKey: string;
  }) => void;
  hasCopiedMark: boolean;
  importedPastePage: string | null;
  /** The Sheets panel's page commands, for the page's right-click menu. */
  pageActions?: SheetPageActions;
  /** Shows a short toast. */
  onNotice: (text: string) => void;
  onMarkCommand: (
    command: MarkCommand,
    targets: readonly AnnotationRecord[],
    target?: { pageKey: string; at?: StrokePoint | null; pageNumbers?: readonly number[] },
  ) => void;
};

type CopiedMarkFormat = {
  color: string;
  opacity: number;
  widthPx: number;
  lineStyle?: AnnotationStroke["lineStyle"];
  fillColor?: string;
  fillOpacity?: number;
};

let copiedMarkFormatClipboard: CopiedMarkFormat | null = null;

/** The group's box with the PDF's own picked marks in it, in page px. */
function withPdfPick(box: SelectionBBox | null, picked: PickBox | null, page: { w: number; h: number }): SelectionBBox | null {
  if (!picked) return box;
  const pdf = {
    left: picked.left * page.w,
    top: picked.top * page.h,
    width: (picked.right - picked.left) * page.w,
    height: (picked.bottom - picked.top) * page.h,
  };
  if (!box) return pdf;
  const left = Math.min(box.left, pdf.left);
  const top = Math.min(box.top, pdf.top);
  return {
    left,
    top,
    width: Math.max(box.left + box.width, pdf.left + pdf.width) - left,
    height: Math.max(box.top + box.height, pdf.top + pdf.height) - top,
  };
}

function PageStrokeOverlay({
  isActivePage = true,
  floorId,
  pageIndex,
  pageKey,
  activeTool: chosenTool,
  canSelect,
  canMutate,
  eraserMode,
  eraserRadiusPt,
  penStyle,
  highlighterStyle,
  textStyle,
  annotations: pageAnnotations,
  scaleRecord,
  selectedAnnotationIds,
  liveStroke,
  liveStrokeRef,
  onStrokeStart,
  onStrokePoint,
  onStrokePoints,
  onStrokeEnd,
  onStrokeCancel,
  onTextCreate,
  onTextDrag,
  nextCounterPin,
  onEraseAnnotation,
  onUpdateAnnotation,
  onPreviewStrokes,
  savedAnnotation,
  onPartialErase,
  onEditingText,
  onPartialEraseRejected,
  onApplyScale,
  defaultScale,
  measureDepth,
  askingDepth,
  pageNumber,
  pageNumberOf,
  pagesShown,
  onSelectAnnotation,
  onChangeSelection,
  onCopyDrop,
  nudgePreview,
  onClearSelection,
  onPageRendered,
  hasCopiedMark,
  importedPastePage,
  pageActions,
  onMarkCommand,
  onNotice,
  walkthroughId,
  onInUse,
}: PageStrokeOverlayProps & {
  /** Near, or with something half done on it: it has to follow the tool. */
  onInUse: (inUse: boolean) => void;
}) {
  // Draw order (Bring to front / Send to back): later marks paint and take
  // clicks on top.
  const annotations = useMemo(() => sortByStackOrder(pageAnnotations), [pageAnnotations]);
  // Calibration draws one known length, whichever measure tool asked for it,
  // then asks for its real size. Picking another tool ends it.
  const [calibrating, setCalibrating] = useState(false);
  const [lastTool, setLastTool] = useState(chosenTool);
  if (lastTool !== chosenTool) {
    setLastTool(chosenTool);
    if (chosenTool !== "measure-length") setCalibrating(false);
  }
  const activeTool: ToolId = calibrating ? "measure-length" : chosenTool;
  const svgRef = useRef<SVGSVGElement | null>(null);
  // Counter for rate-limited [draw:canvas:stroke-point] logging.
  const pointCounterRef = useRef(0);
  // Cached page-rect dimensions for the live-stroke path render. We measure
  // on pointerdown and reuse during the move stream so we don't trigger a
  // layout per move event.
  const [pageRect, setPageRect] = useState<{ w: number; h: number }>({
    w: 0,
    h: 0,
  });
  const [isNearViewport, setIsNearViewport] = useState(false);
  const [visualScreenToLocalScale, setVisualScreenToLocalScale] = useState(1);
  const erasePreviewRef = useRef<
    ReadonlyMap<string, StrokeGeometry | "deleted">
  >(new Map());
  const partialEraseRef = useRef<PartialErase>(new Map());
  const partialEraseStuckRef = useRef(false);
  const eraseDragRef = useRef<PartialEraserDrag | null>(null);
  const [transformDragging, setTransformDragging] = useState(false);
  const transformAnnotationRef = useRef<AnnotationRecord | null>(null);
  const [transformSession, setTransformSession] =
    useState<TransformSession | null>(null);
  const [transformPreview, setTransformPreview] = useState<{
    annotationId: string;
    stroke: AnnotationStroke;
  } | null>(null);
  // Dragging one of several picked marks moves them all: the others ride
  // along here, and the group stops whole at the page edge.
  const groupMoveRef = useRef<{
    members: AnnotationRecord[];
    bounds: PickBox;
    /** The Nodes picked with the marks; they come along (Survey). */
    nodes: PickMover | null;
  } | null>(null);
  const [groupPreview, setGroupPreview] = useState<ReadonlyMap<string, AnnotationStroke> | null>(null);
  /** How far the group has moved, in page fractions, for the Nodes in it. */
  const droppedShiftRef = useRef({ dx: 0, dy: 0 });
  // Nightly "suite-match": resizing or turning several picked marks with the
  // group frame's grabbers (Survey's group-resize / group-rotate). The
  // session's annotationId is the lead member; every member is listed here.
  const groupTransformRef = useRef<{
    members: AnnotationRecord[];
    keepProportions: boolean;
    /** Survey's floor: no member gets thinner than 4 page units. */
    smallest: { minScaleX: number; minScaleY: number };
    /** The PDF's own marks in the pick, and the last change they all took. */
    pdfMarks: PickMover | null;
    shown: StrokeTransform | null;
  } | null>(null);
  // The pointer of a move begun on the Cmd / Ctrl move zone: the zone stays
  // mounted (holding the capture) until that pointer is let go, even if the
  // key is released mid-drag to move instead of copy.
  const [zonePointerId, setZonePointerId] = useState<number | null>(null);
  // What a move or resize snaps by: the moving marks' box and the others'.
  const snapRef = useRef<{ box: SnapBox | null; targets: SnapBox[] } | null>(null);
  const previewStroke = useCallback(
    (annotation: AnnotationRecord): AnnotationStroke =>
      transformPreview && isSameMark(transformPreview.annotationId, annotation.id)
        ? transformPreview.stroke
        : groupPreview?.get(annotation.id) ?? groupPreview?.get(`optimistic-${annotation.id}`) ?? nudgePreview?.get(annotation.id) ?? annotation.stroke,
    [groupPreview, nudgePreview, transformPreview],
  );
  // Snapping (Survey): the guides showing what a dragged mark lined up with.
  const [snapGuides, setSnapGuides] = useState<SnapGuides | null>(null);
  /** squareSnap.js's gate for the resize in hand (KAL-1061). */
  const squareGateRef = useRef<SquareGate | null>(null);
  // Ctrl/Cmd held mid-move: the originals stay drawn and copies follow.
  const [copyDrag, setCopyDrag] = useState(false);
  // The mark under the pointer in Select or Pan gets Survey's blue glow.
  const [hoveredMarkId, setHoveredMarkId] = useState<string | null>(null);
  const copyOrigins = useMemo(() => {
    if (!copyDrag || !transformSession) return [];
    const moving = new Set([transformSession.annotationId, ...(groupPreview?.keys() ?? [])].map(savedMarkId));
    return annotations
      .filter((annotation) => moving.has(savedMarkId(annotation.id)))
      .map((annotation) => ({ ...annotation, id: `${annotation.id}:copy-origin` }));
  }, [annotations, copyDrag, groupPreview, transformSession]);
  // See-through highlights are painted where they mix with the page (page-tint.tsx).
  const tintBox = usePageTint(pageKey);
  const tintIds = useMemo(
    () => pageTintIds([...copyOrigins, ...annotations].map((a) => ({ id: a.id, kind: a.kind, stroke: previewStroke(a) }))),
    [annotations, copyOrigins, previewStroke],
  );
  const [shapeConstrain, setShapeConstrain] = useState(false);
  type TextDraft = {
    id: number;
    kind: "text" | "callout";
    xPct: number;
    yPct: number;
    value: string;
    /** The width a text box was dragged to, in page px. */
    widthPx?: number;
    /** Settings > Annotations, "Fit text boxes to their text" is off: the size drawn stays. */
    keepSize?: boolean;
    heightPx?: number;
    /** Where a callout's arrow points. */
    tip?: StrokePoint;
  };
  const [textDraft, setTextDraftState] = useState<TextDraft | null>(null);
  const textDraftRef = useRef<TextDraft | null>(null);
  const textDraftSeqRef = useRef(0);
  const textDraftInputRef = useRef<HTMLTextAreaElement | null>(null);
  const textDraftBoxRef = useRef<HTMLDivElement | null>(null);
  const textEditInputRef = useRef<HTMLTextAreaElement | null>(null);
  const commitTextDraftRef = useRef<() => void>(() => {});
  const setTextDraft = useCallback(
    (
      next:
        | Omit<TextDraft, "id">
        | null
        | ((current: TextDraft | null) => TextDraft | null),
    ) => {
      if (typeof next === "function") {
        setTextDraftState((current) => {
          const updated = next(current);
          textDraftRef.current = updated;
          return updated;
        });
        return;
      }
      const created: TextDraft | null = next
        ? { ...next, id: (textDraftSeqRef.current += 1) }
        : null;
      textDraftRef.current = created;
      setTextDraftState(created);
    },
    [],
  );
  // A callout starts with a press on the spot it points at; the release
  // places its box (a plain click puts the box beside the spot).
  const textPressRef = useRef<{ pointerId: number; at: StrokePoint; clientX: number; clientY: number } | null>(null);
  const [textPreview, setTextPreview] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const calloutPressRef = useRef<{ pointerId: number; tip: StrokePoint } | null>(null);
  const [calloutPreview, setCalloutPreview] = useState<{
    tip: StrokePoint;
    end: StrokePoint;
  } | null>(null);
  // Editing the words of a saved text box or callout (double-click, touch double-tap, or Edit text).
  const [textEdit, setTextEditState] = useState<{
    annotationId: string;
    value: string;
  } | null>(null);
  const textEditRef = useRef<{ annotationId: string; value: string } | null>(null);
  const commitTextEditRef = useRef<() => void>(() => {});
  /** The press that closed an edited box: it does not open a new one as well. */
  const closingTextPressRef = useRef<Event | null>(null);
  const setTextEdit = useCallback(
    (
      next:
        | { annotationId: string; value: string }
        | null
        | ((
            current: { annotationId: string; value: string } | null,
          ) => { annotationId: string; value: string } | null),
    ) => {
      const resolved = typeof next === "function" ? next(textEditRef.current) : next;
      textEditRef.current = resolved;
      setTextEditState(resolved);
    },
    [],
  );
  // The first save's answer gives a mark another id while its words are typed.
  const textEditAnnotationId = textEdit
    ? annotations.find((mark) => isSameMark(mark.id, textEdit.annotationId))?.id ?? textEdit.annotationId
    : null;
  useEffect(() => {
    if (!textEditAnnotationId) return;
    onEditingText(textEditAnnotationId);
    return () => onEditingText(null);
  }, [onEditingText, textEditAnnotationId]);
  useEffect(() => {
    if (!textEditAnnotationId) return;
    const textarea = textEditInputRef.current;
    if (textarea && document.activeElement !== textarea) {
      textarea.focus({ preventScroll: true });
    }
  }, [textEditAnnotationId]);
  // Where the double-click or double-tap that opened the editor landed.
  const textEditCaretRef = useRef<{ x: number; y: number } | null>(null);
  const beginTextEdit = useCallback(
    (annotation: AnnotationRecord, caretAt: { x: number; y: number } | null = null) => {
      const text = annotation.stroke.text;
      if (
        !canMutate ||
        !text ||
        annotation.stroke.locked
      ) {
        return;
      }
      onSelectAnnotation(annotation.id);
      textEditCaretRef.current = caretAt;
      setTextEdit({ annotationId: annotation.id, value: withStampFormat(annotation.stroke).text!.value });
    },
    [canMutate, onSelectAnnotation, setTextEdit],
  );
  // Touch browsers suppress synthetic dblclick when pointerdown prevents default
  // (as beginTransform does to drag a mark), so track clean touch taps here.
  const activeTouchTapRef = useRef<{
    annotationId: string;
    pointerId: number;
    startX: number;
    startY: number;
    downAt: number;
    moved: boolean;
  } | null>(null);
  const lastTouchTapRef = useRef<{
    annotationId: string;
    x: number;
    y: number;
    at: number;
  } | null>(null);
  const clearTouchTextTap = useCallback(() => {
    activeTouchTapRef.current = null;
    lastTouchTapRef.current = null;
  }, []);
  useEffect(() => {
    if (activeTool !== "select") clearTouchTextTap();
  }, [activeTool, clearTouchTextTap]);

  // Right-click (or a still finger) on a mark or an empty spot of the page.
  const [canvasMenu, setCanvasMenu] = useState<{
    x: number;
    y: number;
    touch: boolean;
    /** The mark under the press; null on an empty spot. */
    annotationId: string | null;
    /** Where on the page, for Paste. */
    at: StrokePoint | null;
  } | null>(null);
  const closeCanvasMenu = useCallback(() => setCanvasMenu(null), []);
  const [blankPicker, setBlankPicker] = useState(false);
  const closeBlankPicker = useCallback(() => setBlankPicker(false), []);
  const [templatePicker, setTemplatePicker] = useState(false);
  const closeTemplatePicker = useCallback(() => setTemplatePicker(false), []);
  // The marks waiting in the Apply to pages dialog.
  const [applyMarks, setApplyMarks] = useState<readonly AnnotationRecord[] | null>(null);
  // The marks waiting in Survey's Save to library card.
  const [librarySave, setLibrarySave] = useState<LibraryPayload | null>(null);

  const [pathDraft, setPathDraftState] = useState<PathDraft | null>(null);
  // Mirrors pathDraft for the tool-switch cleanup, which runs after the
  // render that changed tools and so cannot read the state it closed over.
  const pathDraftRef = useRef<PathDraft | null>(null);
  // A finger pressed for a Length's first end: dragging before lifting it
  // measures in one stroke, as Survey's phone does, instead of leaving a
  // one-point draft that the next tool change throws away.
  // The press that made a path's first corner: a Length also draws by
  // dragging from it.
  const pathPressRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  // The path as it was before the press now down, for a press that turns into a pinch.
  const pathBeforePressRef = useRef<{ pointerId: number; before: PathDraft | null } | null>(null);
  const setPathDraft = useCallback((next: PathDraft | null) => {
    pathDraftRef.current = next;
    setPathDraftState(next);
  }, []);
  const [pathHover, setPathHover] = useState<{
    point: StrokePoint;
    constrain: boolean;
  } | null>(null);

  const isDrawingToolActive = isDrawingTool(activeTool);
  const isShapeToolActive = isShapeTool(activeTool) || activeTool === "hyperlink" || activeTool === "area-redact";
  const isPathToolActive = isClickPathTool(activeTool);
  const isCounterToolActive = activeTool === "counter";
  // Nightly tools read the release channel only after hydration.
  const [hatchOn, setHatchOn] = useState(false);
  const [curveOn, setCurveOn] = useState(false);
  useEffect(() => {
    queueMicrotask(() => {
      setHatchOn(isWebFeatureOn("hatch-fill"));
      setCurveOn(isWebFeatureOn("spline-polyline"));
    });
  }, []);
  const [pageSizePt, setPageSizePt] = useState<PageSizePt | null>(null);
  const [scalePrompt, setScalePrompt] = useState<{
    draft: PathDraft | null;
    armLength?: () => void;
  } | null>(null);
  const pageScale = useMemo(
    () => scaleRecord?.stroke.pageScale ?? pageMeasureScale(annotations) ?? defaultScale,
    [annotations, defaultScale, scaleRecord],
  );
  usePageGridStep(svgRef, pageScale);
  const isStampToolActive = activeTool === "stamp";
  // A mouse or pen picks the words themselves (finishTextDrag); a finger drags over them here.
  const isTextHighlightActive = activeTool === "text-highlight" && !deviceCanHover();
  const pageTextRef = useRef<PageTextData | null>(null);
  const highlightDragRef = useRef<{
    start: StrokePoint;
    end: StrokePoint;
    pointerId: number;
  } | null>(null);
  const washesWords = highlighterStyle.textMarkupKind === "redact" || highlighterStyle.textMarkupKind === "remove";
  const [highlightPreview, setHighlightPreview] = useState<TextHighlightPick | null>(null);
  const isTextToolActive =
    activeTool === "text" ||
    activeTool === "callout" ||
    isStampToolActive ||
    isTextHighlightActive;
  const isEraserTool = activeTool === "eraser";
  const isSelectTool = activeTool === "select";
  // A Shapes or Text tool picks marks of its own group with a click, and may
  // move and resize them (selection/tool-press-rules.ts, Survey's own table).
  const picksOwn = canMutate && picksOwnGroup(activeTool);
  const drafting = pathDraft !== null || textDraft !== null || textEdit !== null;
  const inUse = isNearViewport || drafting || calibrating || scalePrompt !== null || transformSession !== null || transformDragging;
  useLayoutEffect(() => onInUse(inUse), [inUse, onInUse]);
  const grabsPick =
    picksOwn &&
    !drafting &&
    selectedAnnotationIds.size > 0 &&
    canGrabPick(activeTool, annotations.filter(({ id }) => selectedAnnotationIds.has(id)));
  const isPanTool = activeTool === "pan";
  // Pan picks with a click, and the pick can then be moved and resized as under
  // Select (Survey useSelectionGrabHandoff.js). Its parts carry
  // data-pan-interactive, so the page does not pan under them.
  // The PDF's own marks picked on this page share the group's frame and bar.
  const pdfPick = usePickedOn(walkthroughId, "imported", pageKey);
  const nodePick = usePickedOn(walkthroughId, "nodes", pageKey);
  const pickedHere = annotations.reduce((count, { id }) => count + (selectedAnnotationIds.has(id) ? 1 : 0), 0);
  usePublishCount(walkthroughId, "marks", pageKey, pickedHere);
  const pickedInAll = selectedAnnotationIds.size + pdfPick.count;
  const panHoldsPick = isPanTool && canMutate && !drafting && selectedAnnotationIds.size > 0;
  const showsPick = isSelectTool || grabsPick || panHoldsPick;
  // What was picked before each of the last two presses, for a double-click:
  // on text that was not picked before the first of them it only picks.
  const pickedBeforePressRef = useRef<ReadonlySet<string>[]>([]);
  const pickedNowRef = useRef(selectedAnnotationIds);
  const pressedHitRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    pickedNowRef.current = selectedAnnotationIds;
  }, [selectedAnnotationIds]);
  useEffect(() => {
    if (!isSelectTool && !isPanTool && !picksOwn) return;
    const onPress = (event: PointerEvent) => {
      pressTarget.current = event.target;
      pressedHitRef.current =
        (event.target as Element | null)?.closest?.("[data-stroke-hit-segment]")?.getAttribute("data-stroke-hit-segment")?.replace(/:\d+$/, "") ?? null;
      pickedBeforePressRef.current = [...pickedBeforePressRef.current.slice(-1), pickedNowRef.current];
    };
    window.addEventListener("pointerdown", onPress, true);
    return () => {
      window.removeEventListener("pointerdown", onPress, true);
      pickedBeforePressRef.current = [];
    };
  }, [isSelectTool, isPanTool, picksOwn]);
  // Nightly "suite-match": the selection frame and grabbers as Survey draws them.
  const suiteMatch = useWebFeatureOn("suite-match");
  const moveModifierHeld = useMoveModifierHeld(
    suiteMatch && isSelectTool && selectedAnnotationIds.size > 0,
  );
  // KAL-968 (owner 2026-12-21): the phone layout's pick wears Drawboard's
  // phone look, as Survey's does: a blue wash, big white grabbers, rotate below.
  const phoneLook = usePhoneLayout();
  const { textSelect: isTextSelectMode, choose: chooseSelectMode, armTool } = useSelectionMode();
  const readonly = useIsReadonly();
  const partialEraserActive = isEraserTool && eraserMode === "partial";
  const fullEraserActive = isEraserTool && eraserMode === "entire";
  const [eraserTrail, setEraserTrail] = useState<StrokePoint[] | null>(null);
  const [eraserNodeTap] = useState(() => createEraserNodeTap());
  useEffect(() => () => eraserNodeTap.cancel(), [eraserNodeTap]);
  // The press that picks a mark can open the tool row, which moves the page
  // under a still pointer. The lift then lands on bare page, and the browser
  // sends that click to the page. So does letting go of a resize or rotate
  // handle. The click alone can't mean "drop the pick": its press must have
  // begun on the bare page too.
  const pressTarget = useRef<EventTarget | null>(null);
  const eraseSession = useRef<{
    pointerId: number;
    marks: Map<string, AnnotationRecord>;
  } | null>(null);
  const fullEraseDragRef = useRef<{
    moved: boolean;
    points: StrokePoint[];
    hitIds: Set<string>;
    startClient: { x: number; y: number };
  } | null>(null);
  const [fullEraseHitIds, setFullEraseHitIds] = useState<ReadonlySet<string>>(() => new Set());
  const { stylusOnly, holdToShape } = useDrawInputSettings();
  const [smartInkFit, setSmartInkFit] = useState<HeldShape | null>(null);
  const smartInkFitRef = useRef<HeldShape | null>(null);
  const smartInkWatchRef = useRef<ReturnType<typeof watchForHold> | null>(null);
  // The shape as it snapped and where the pen was then (page px). Moving on
  // after the snap reshapes it, as Drawboard does (Survey heldShapeAdjust.js).
  const smartInkBaseRef = useRef<{ fit: HeldShape; grab: { x: number; y: number } } | null>(null);
  const smartInkInterruptedRef = useRef(false);
  const clearSmartInk = useCallback(() => {
    smartInkWatchRef.current?.stop();
    smartInkWatchRef.current = null;
    smartInkBaseRef.current = null;
    smartInkFitRef.current = null;
    setSmartInkFit(null);
  }, []);
  useEffect(() => {
    function interruptSmartInk() {
      smartInkInterruptedRef.current = true;
      clearSmartInk();
    }
    window.addEventListener("blur", interruptSmartInk);
    return () => {
      window.removeEventListener("blur", interruptSmartInk);
      interruptSmartInk();
    };
  }, [activeTool, clearSmartInk]);
  const interactive =
    canMutate &&
    (isDrawingToolActive ||
      isShapeToolActive ||
      isPathToolActive ||
      isCounterToolActive ||
      isTextToolActive ||
      partialEraserActive ||
      fullEraserActive);
  const rootPointerEvents =
    canMutate && isNearViewport && interactive ? "auto" : "none";
  const shouldPaintAnnotations = isNearViewport || liveStroke !== null;

  // Cloud scallops are sized in PDF points, like Survey's.
  const cloudUnitScale =
    pageSizePt && pageSizePt.width > 0 && pageRect.w > 0 ? pageRect.w / pageSizePt.width : 1;
  // The eraser is sized on the paper, like Survey's: it grows with the zoom.
  const eraserRadius = eraserRadiusPt * cloudUnitScale;
  const draftPreview = useMemo(
    () => pathDraft
      ? pathPreviewPoints(pathDraft, pathHover?.point ?? null, {
          pageWidth: pageRect.w,
          pageHeight: pageRect.h,
          constrain: pathHover?.constrain ?? false,
        })
      : [],
    [pageRect.h, pageRect.w, pathDraft, pathHover],
  );
  // A Length is drawn as the dimension line it will be; a known length (the
  // page's scale) stays a plain line.
  const draftDimension =
    pathDraft?.tool === "measure-length" && !calibrating && pageSizePt && pageRect.w > 0
      ? dimensionDrawing(
          surveyMeasureMark({
            measure: { kind: "length", ...(pageScale ? { scale: pageScale } : {}) },
            points: toPtPoints(draftPreview, pageSizePt),
            strokeWidthPt: (penStyle.widthPx * pageSizePt.width) / pageRect.w,
          }),
          pageRect.w / pageSizePt.width,
        )
      : null;
  const curvesDraft =
    curveOn && penStyle.curved === true && (pathDraft?.tool === "shape-polyline" || pathDraft?.tool === "measure-polylength");
  const draftRing = Boolean(pathDraft && closesRing(pathDraft.tool) && draftPreview.length >= 3);
  const draftFill = draftRing && penStyle.fillColor && penStyle.fillColor !== "none" ? penStyle.fillColor : null;
  const hitTestFullEraser = useCallback(
    (from: StrokePoint, to: StrokePoint, hitIds: Set<string>) => {
      if (!canMutate || !fullEraserActive || !isNearViewport || marksHidden()) return;
      const hit = fullEraserSweep(from, to, pageRect.w, pageRect.h, eraserRadius, cloudUnitScale);
      for (const { id, stroke } of annotations) {
        if (hitIds.has(id) || id === textEditAnnotationId) continue;
        if (hit(stroke)) hitIds.add(id);
      }
    },
    [annotations, canMutate, cloudUnitScale, eraserRadius, fullEraserActive, isNearViewport,
      pageRect.h, pageRect.w, textEditAnnotationId],
  );
  const hitCandidates = useMemo(
    () =>
      annotations.filter(
        (mark) =>
          mark.id !== textEditAnnotationId &&
          (!picksOwn || canPickMark(activeTool, mark)),
      ),
    [activeTool, annotations, picksOwn, textEditAnnotationId],
  );
  const pickMarkAtClientPoint = useCallback(
    (clientX: number, clientY: number, pointerType = "mouse"): string | null => {
      const svg = svgRef.current;
      if (!svg || pageRect.w <= 0 || pageRect.h <= 0 || annotations.length === 0) {
        return null;
      }
      const local = clientPointInSvg(svg, clientX, clientY);
      if (!local) return null;
      return findHitAnnotationIdAtPoint({
        annotations: hitCandidates,
        x: local.x,
        y: local.y,
        pageWidth: pageRect.w,
        pageHeight: pageRect.h,
        screenToLocal: screenToLocalScale(svg),
        pointerType,
        cloudScale: cloudUnitScale,
      });
    },
    [annotations.length, cloudUnitScale, hitCandidates, pageRect.h, pageRect.w],
  );

  useEffect(() => {
    const page = svgRef.current?.closest<HTMLElement>("[data-page-key]");
    if (isPanTool && shouldPaintAnnotations && page) {
      return registerPageMarkHits(page, pickMarkAtClientPoint);
    }
  }, [isPanTool, shouldPaintAnnotations, pickMarkAtClientPoint, pageKey]);

  // R2 (dismiss rules): with a light popover open, a press on a mark in Select
  // or Pan picks it (R1). The SVG root lets the press through to the page, so
  // the bare-page check asks this page's hit test, as Survey's R1 does.
  useEffect(() => {
    const page = svgRef.current?.closest<HTMLElement>("[data-page-key]");
    if (!(isPanTool || isSelectTool) || !shouldPaintAnnotations || !canSelect || !page) return undefined;
    return registerBarePageProbe((event, target) => {
      if (!page.contains(target)) return false;
      const pointerType = "pointerType" in event && typeof event.pointerType === "string" ? event.pointerType : "mouse";
      return pickMarkAtClientPoint(event.clientX, event.clientY, pointerType) !== null;
    });
  }, [isPanTool, isSelectTool, shouldPaintAnnotations, canSelect, pickMarkAtClientPoint, pageKey]);

  // Pan and Text Select own their drags. Their quick taps can still pick a mark.
  // The glow shows on what a click would pick.
  const glowsOnHover = isPanTool || isSelectTool || (picksOwn && !drafting);
  useEffect(() => {
    if (
      !glowsOnHover ||
      !shouldPaintAnnotations ||
      !canSelect ||
      pageRect.w <= 0 ||
      pageRect.h <= 0
    ) {
      return;
    }
    const page = svgRef.current?.parentElement;
    const previousCursor = page?.style.cursor ?? "";
    const clearHover = () => {
      setHoveredMarkId(null);
      if (isPanTool && page) page.style.cursor = previousCursor;
    };
    // The next press puts a page comment down, so it picks nothing (page-pins.tsx).
    const commentTakesPress = () => getPagePins().armedFor !== null;
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch" || event.buttons !== 0 || commentTakesPress()) {
        clearHover();
        return;
      }
      if (!page?.contains(event.target as Node) || (event.target as Element | null)?.closest?.(INTERACTIVE_UI)) {
        clearHover();
        return;
      }
      const hitId = pickMarkAtClientPoint(event.clientX, event.clientY, event.pointerType);
      if (isPanTool) {
        if (hitId) page.style.cursor = "pointer";
        else page.style.cursor = previousCursor;
      }
      setHoveredMarkId((current) => (hitId ? (current === hitId ? current : hitId) : null));
    };
    // A finger wobbles more than a mouse (Survey moveCommit.js).
    const quickClickPx = (pointerType: string) => (pointerType === "touch" ? 8 : 4);
    const INTERACTIVE_UI =
      "[data-selection-handle], [data-box-move-grip], [data-poly-vertex], [data-add-vertex], [data-pin-id], [data-pdf-imported-annotation-id], button, input, textarea, select, a, [contenteditable='true'], [role='menu'], [role='dialog']";
    let downAt: { x: number; y: number; timeStamp: number; pointerType: string; pointerId: number } | null = null;
    const onPagePointerDown = (event: PointerEvent) => {
      if (!page?.contains(event.target as Node)) return;
      clearHover();
      if (event.button !== 0 || commentTakesPress()) return;
      if ((event.target as Element | null)?.closest?.(INTERACTIVE_UI)) return;
      downAt = {
        x: event.clientX,
        y: event.clientY,
        timeStamp: event.timeStamp,
        pointerType: event.pointerType,
        pointerId: event.pointerId,
      };
    };
    const onWindowPointerUp = (event: PointerEvent) => {
      const start = downAt;
      downAt = null;
      if (!start || event.pointerId !== start.pointerId) return;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > quickClickPx(start.pointerType)) {
        return;
      }
      if (event.detail > 1) return;
      if (start.pointerType === "touch" && event.timeStamp - start.timeStamp > 350) {
        return;
      }
      const pickedText = window.getSelection?.();
      if (pickedText && !pickedText.isCollapsed && pickedText.toString().length > 0) {
        return;
      }
      const hitId = pickMarkAtClientPoint(event.clientX, event.clientY, start.pointerType);
      if (hitId) {
        try {
          pickedText?.removeAllRanges?.();
        } catch {
          // Ignore browser selection clearing errors.
        }
        if (event.shiftKey || event.altKey) {
          onChangeSelection(hitId, event.altKey ? "remove" : "add");
        } else {
          onSelectAnnotation(hitId);
        }
      } else if (selectedAnnotationIds.size > 0 && !event.shiftKey && !event.altKey) {
        onClearSelection();
      }
    };
    const cancelClick = () => { downAt = null; clearHover(); };
    const trackClick = (event: PointerEvent) => {
      if (downAt?.pointerId === event.pointerId &&
          Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y) > quickClickPx(downAt.pointerType)) {
        downAt = null;
      }
    };
    // On the way down: Survey's page engine keeps Pan's presses from bubbling.
    window.addEventListener("pointermove", trackClick, { passive: true, capture: true });
    window.addEventListener("pointercancel", cancelClick, true);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    if (isPanTool || isTextSelectMode) {
      window.addEventListener("pointerdown", onPagePointerDown, true);
      window.addEventListener("pointerup", onWindowPointerUp, true);
    }
    window.addEventListener("blur", clearHover);
    return () => {
      window.removeEventListener("pointermove", trackClick, true);
      window.removeEventListener("pointercancel", cancelClick, true);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPagePointerDown, true);
      window.removeEventListener("pointerup", onWindowPointerUp, true);
      window.removeEventListener("blur", clearHover);
      clearHover();
    };
  }, [
    annotations.length,
    canSelect,
    pickMarkAtClientPoint,
    glowsOnHover,
    isPanTool,
    isTextSelectMode,
    onChangeSelection,
    onClearSelection,
    onSelectAnnotation,
    pageRect.h,
    pageRect.w,
    selectedAnnotationIds.size,
    shouldPaintAnnotations,
    walkthroughId,
  ]);

  useEffect(() => {
    if (!isNearViewport) return;
    onPageRendered({ floorId, pageIndex, pageKey });
  }, [floorId, isNearViewport, onPageRendered, pageIndex, pageKey]);

  // Re-measure when the wrapper's bbox or the enclosing viewport changes —
  // picks up zoom-driven re-layouts and live desktop<->phone resizes (#487).
  // ResizeObserver follows the SVG's parent (the data-page-key wrapper) so we
  // don't measure ourselves and infinite-loop.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const parent = svg.parentElement;
    if (!parent) return;
    const root = parent.closest(
      '[data-testid="viewer-viewport"]',
    ) as HTMLElement | null;
    const measure = () => {
      const rect = parent.getBoundingClientRect();
      const width = svg.clientWidth || parent.clientWidth || rect.width;
      const height = svg.clientHeight || parent.clientHeight || rect.height;
      setPageRect((prev) =>
        prev.w === width && prev.h === height ? prev : { w: width, h: height },
      );
      const sizePt = readPageSizePt(svg);
      setPageSizePt((prev) =>
        prev?.width === sizePt?.width && prev?.height === sizePt?.height ? prev : sizePt,
      );
      const nextScale = screenToLocalScale(svg);
      setVisualScreenToLocalScale((previous) =>
        Math.abs(previous - nextScale) > 0.001 ? nextScale : previous,
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    if (root) ro.observe(root);
    const removeInteraction = addWalkthroughSignalListener(
      WALKTHROUGH_VIEWER_INTERACTION_EVENT,
      measure,
    );
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      removeInteraction();
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, []);

  useEffect(() => {
    if (pageSizePt) setMarkupPageSize(pageKey, pageSizePt);
  }, [pageKey, pageSizePt]);

  // Read the sheet's own words ahead of the first drag.
  useEffect(() => {
    if (!isTextHighlightActive || !isNearViewport) return;
    let live = true;
    void loadTextForPage(pageKey).then((data) => {
      if (live) pageTextRef.current = data;
    });
    return () => {
      live = false;
    };
  }, [isNearViewport, isTextHighlightActive, pageKey]);

  // What keeps one size on the screen while the page is zoomed: a picked mark's
  // handles, the cross and tick beside words being typed, a drawing's corners,
  // the scale bar and the readings on the page. Without them no page listens.
  const measures = canMutate && isActivePage && isMeasureTool(activeTool);
  const hasReadings = useMemo(() => annotations.some((a) => a.stroke.measure), [annotations]);
  const keepsScreenSize =
    (showsPick && pickedInAll > 0) || drafting || measures || (hasReadings && isNearViewport);
  // Follow live zoom/resize without burning a 60fps requestAnimationFrame loop
  // while the user sits idle on a selected mark.
  useEffect(() => {
    if (!keepsScreenSize) return;
    let frame: number | null = null;
    let sampled = 0;
    const sample = () => {
      frame = null;
      const nextScale = screenToLocalScale(svgRef.current);
      sampled = nextScale;
      setVisualScreenToLocalScale((previous) =>
        Math.abs(previous - nextScale) > 0.001 ? nextScale : previous,
      );
    };
    const scheduleSample = () => {
      if (frame !== null) return;
      if (typeof requestAnimationFrame === "function") {
        frame = requestAnimationFrame(sample);
      } else {
        sample();
      }
    };
    sample();
    const removeInteraction = addWalkthroughSignalListener(
      WALKTHROUGH_VIEWER_INTERACTION_EVENT,
      scheduleSample,
    );
    window.addEventListener("resize", scheduleSample);
    const observer =
      typeof MutationObserver !== "undefined"
        ? new MutationObserver(() => {
            // The page was zoomed: size the grabbers again before it is painted.
            // A frame later they swell and shrink back at every step.
            if (Math.abs(screenToLocalScale(svgRef.current) - sampled) > 0.001) flushSync(sample);
          })
        : null;
    if (observer && svgRef.current) {
      for (
        let owner: HTMLElement | null = svgRef.current.parentElement;
        owner;
        owner = owner.parentElement
      ) {
        observer.observe(owner, {
          attributes: true,
          attributeFilter: ["style"],
        });
        if (owner.dataset.testid === "viewer-viewport") break;
      }
    }
    return () => {
      if (frame !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(frame);
      }
      removeInteraction();
      window.removeEventListener("resize", scheduleSample);
      observer?.disconnect();
    };
  }, [keepsScreenSize]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const page = svg.parentElement;
    if (!page) return;
    const root = page.closest(
      '[data-testid="viewer-viewport"]',
    ) as HTMLElement | null;
    const isNearByRect = (): boolean | null => {
      if (!page.isConnected) return false;
      const rect = page.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return null;
      const bounds = root
        ? root.getBoundingClientRect()
        : {
            left: 0,
            top: 0,
            right: window.innerWidth,
            bottom: window.innerHeight,
            width: window.innerWidth,
            height: window.innerHeight,
          };
      if (bounds.width === 0 && bounds.height === 0) return null;
      const margin = 900;
      return (
        rect.right >= bounds.left - margin &&
        rect.left <= bounds.right + margin &&
        rect.bottom >= bounds.top - margin &&
        rect.top <= bounds.bottom + margin
      );
    };
    if (typeof IntersectionObserver === "undefined") {
      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) setIsNearViewport(true);
      });
      return () => {
        cancelled = true;
      };
    }
    // Sync from real layout rects on mount, resize, and camera updates so a
    // live desktop<->phone switch cannot leave a visible page hidden when
    // Chromium's IntersectionObserver reports false on overflow:clip + transform (#487).
    const syncNear = () => {
      const rectNear = isNearByRect();
      if (rectNear !== null) setIsNearViewport(rectNear);
    };
    syncNear();
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setIsNearViewport(true);
          return;
        }
        const rectNear = isNearByRect();
        setIsNearViewport(rectNear === true);
      },
      { root, rootMargin: "900px 900px", threshold: 0 },
    );
    observer.observe(page);
    const ro =
      root && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(syncNear)
        : null;
    if (ro && root) ro.observe(root);
    const removeInteraction = addWalkthroughSignalListener(
      WALKTHROUGH_VIEWER_INTERACTION_EVENT,
      syncNear,
    );
    window.addEventListener("resize", syncNear);
    window.visualViewport?.addEventListener("resize", syncNear);
    return () => {
      observer.disconnect();
      ro?.disconnect();
      removeInteraction();
      window.removeEventListener("resize", syncNear);
      window.visualViewport?.removeEventListener("resize", syncNear);
    };
  }, []);
  // The Nodes on this page go by the same answer.
  useLayoutEffect(() => {
    const page = svgRef.current?.parentElement;
    if (!page) return;
    tellPageNear(page, isNearViewport);
    return () => tellPageNear(page, true);
  }, [isNearViewport]);

  const clientToPercent = useCallback(
    (clientX: number, clientY: number): StrokePoint | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const local = clientPointInSvg(svg, clientX, clientY);
      const width = svg.clientWidth || pageRect.w;
      const height = svg.clientHeight || pageRect.h;
      if (!local || width <= 0 || height <= 0) return null;
      const xPct = local.x / width;
      const yPct = local.y / height;
      return {
        xPct: Math.max(0, Math.min(1, xPct)),
        yPct: Math.max(0, Math.min(1, yPct)),
      };
    },
    [pageRect.h, pageRect.w],
  );
  const eventToPercent = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>): StrokePoint | null =>
      clientToPercent(e.clientX, e.clientY),
    [clientToPercent],
  );
  // A page with no size of its own (a photo) counts as Letter wide.
  const counterPage =
    pageSizePt ?? (pageRect.w > 0 ? { width: 612, height: (612 * pageRect.h) / pageRect.w } : null);
  const { preview: counterPreview, begin: beginCounterPress } = useCounterPlacement({
    page: counterPage,
    toPage: (clientX, clientY) => {
      const at = clientToPercent(clientX, clientY);
      return at && counterPage ? { x: at.xPct * counterPage.width, y: at.yPct * counterPage.height } : null;
    },
    nextPin: nextCounterPin,
    onPlace: (stroke) =>
      onTextCreate({ pageKey, floorId, pageIndex, kind: "pen", points: stroke.points, pointerId: -1, shapeStroke: stroke }),
  });
  // Drawing snaps to other marks' ends and to the plan's own lines, as in
  // Survey (draw-snap.ts). What the point landed on shows until the next move.
  const [drawSnap, setDrawSnap] = useState<DrawSnapTarget | null>(null);
  const showDrawSnap = useCallback((next: DrawSnapTarget | null) => {
    setDrawSnap((now) =>
      now === next || (now && next && now.x === next.x && now.y === next.y && now.coarse === next.coarse) ? now : next,
    );
  }, []);
  const snapsNow = canMutate && snapsWhileDrawing(activeTool);
  const drawSnapPoints = useMemo(() => (snapsNow ? markSnapPoints(annotations) : []), [annotations, snapsNow]);
  useEffect(() => {
    // Read the plan's lines when a tool that snaps is picked, so the first point finds them.
    if (snapsNow && isNearViewport) planSnapIndex(pageKey);
    if (!snapsNow) queueMicrotask(() => showDrawSnap(null));
  }, [isNearViewport, pageKey, showDrawSnap, snapsNow]);
  const snapPoint = useCallback(
    (
      anchor: StrokePoint | null,
      point: StrokePoint,
      e: ReactPointerEvent<SVGSVGElement>,
      marks: ReadonlyArray<StrokePoint> = drawSnapPoints,
    ): StrokePoint => {
      if (pageRect.w <= 0 || pageRect.h <= 0) return point;
      const page = pageSizePt ?? { width: pageRect.w, height: pageRect.h };
      const svg = svgRef.current;
      const screenToLocal = (svg && screenToLocalScale(svg)) || visualScreenToLocalScale;
      const snapped = snapDrawnPoint({
        anchor,
        point,
        event: e,
        page,
        unitsPerScreenPx: (screenToLocal * page.width) / pageRect.w,
        marks,
        plan: pageSizePt ? planSnapIndex(pageKey) : null,
        enabled: readMarkSnapping(),
      });
      showDrawSnap(snapped.target);
      return snapped.point;
    },
    [drawSnapPoints, pageKey, pageRect.h, pageRect.w, pageSizePt, showDrawSnap, visualScreenToLocalScale],
  );
  // A Rectangle, an Ellipse or a Cloud whose sides come close settles on a
  // square or circle as it is drawn (Survey's squareSnap.js, KAL-1061). Shift
  // holds a hard square by itself; Alt or the snapping switch draws freely.
  const settleDrawnSquare = useCallback(
    (
      tool: string | undefined,
      start: StrokePoint | undefined,
      point: StrokePoint,
      e: Pick<PointerEvent, "pointerType" | "altKey" | "shiftKey">,
    ): { point: StrokePoint; guides: SnapGuides | null } => {
      const settles = tool === "shape-rect" || tool === "shape-ellipse" || tool === "shape-cloud";
      if (!settles || !start || pageRect.w <= 0 || pageRect.h <= 0 || e.shiftKey || e.altKey || !readMarkSnapping()) {
        return { point, guides: null };
      }
      const from = { x: start.xPct * pageRect.w, y: start.yPct * pageRect.h };
      const settled = snapDrawToSquare(
        from,
        { x: point.xPct * pageRect.w, y: point.yPct * pageRect.h },
        {
          pageWidth: pageRect.w,
          pageHeight: pageRect.h,
          unitsPerPx: visualScreenToLocalScale,
          coarse: e.pointerType === "touch" || e.pointerType === "pen",
        },
      );
      if (!settled.square) return { point, guides: null };
      return {
        point: { ...point, xPct: settled.point.x / pageRect.w, yPct: settled.point.y / pageRect.h },
        guides: withSquareGuide(null, { x1: from.x, y1: from.y, x2: settled.point.x, y2: settled.point.y }),
      };
    },
    [pageRect.h, pageRect.w, visualScreenToLocalScale],
  );
  // Ruler (Nightly): a pen or highlighter line started just outside one of
  // its long edges runs along that edge, so it comes out straight.
  const rulerEdgeRef = useRef<RulerEdge | null>(null);
  const eventToStrokePercent = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>): StrokePoint | null => {
      const edge = rulerEdgeRef.current;
      if (!edge) return clientToPercent(e.clientX, e.clientY);
      const at = projectOntoEdge(edge, e.clientX, e.clientY);
      return clientToPercent(at.x, at.y);
    },
    [clientToPercent],
  );

  // Works out the cut as the drag goes. As in Survey, the page shows it on release.
  const trackPartialErase = useCallback(
    (points: StrokePoint[]) => {
      if (pageRect.w <= 0 || pageRect.h <= 0) return;
      const { preview, stuck } = advancePartialErase(partialEraseRef.current, {
        annotations,
        points,
        pageWidth: pageRect.w,
        pageHeight: pageRect.h,
        eraserRadiusPx: eraserRadius,
        screenToPageScale: 1,
      });
      partialEraseStuckRef.current = stuck;
      erasePreviewRef.current = preview;
    },
    [annotations, eraserRadius, pageRect.h, pageRect.w],
  );

  const canTransformMark = useCallback(
    (id: string) => canMutate || (canSelect && id.startsWith("optimistic-")),
    [canMutate, canSelect],
  );

  // What was picked before a finger's press picked a new mark, for as long as
  // that press may still turn into a pinch.
  const pressPickRef = useRef<{ pointerId: number; before: readonly string[] } | null>(null);

  const beginTransform = useCallback(
    (
      event: Pick<PointerEvent, "pointerId" | "clientX" | "clientY" | "pointerType" | "isPrimary" | "shiftKey" | "altKey" | "ctrlKey" | "metaKey" | "preventDefault" | "stopPropagation">,
      annotation: AnnotationRecord,
      mode: TransformSession["mode"],
      handle?: ResizeHandle,
      vertex?: { index: number; stroke?: AnnotationStroke },
    ) => {
      pressPickRef.current =
        event.pointerType !== "mouse" && !selectedAnnotationIds.has(annotation.id)
          ? { pointerId: event.pointerId, before: [...selectedAnnotationIds] }
          : null;
      if (
        (mode === "move" || mode === "resize") &&
        longPressMayArm(event.pointerType) &&
        event.isPrimary !== false &&
        !event.shiftKey &&
        !event.altKey &&
        isEditableTextAnnotation(annotation)
      ) {
        // On a compact phone text box, the 44px touch pad of edge resize
        // handles overlaps the box center on tap 2; track both move and resize
        // clean taps so double-tapping opens the editor while drags still work.
        activeTouchTapRef.current = {
          annotationId: annotation.id,
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          downAt: Date.now(),
          moved: false,
        };
      } else {
        clearTouchTextTap();
      }
      if (!canTransformMark(annotation.id)) return;
      if (annotation.stroke.locked) {
        // A locked mark can be picked (for its menu) but not moved or changed.
        event.preventDefault();
        event.stopPropagation();
        if (event.shiftKey || event.altKey) {
          onChangeSelection(annotation.id, event.altKey ? "remove" : "add");
        } else if (!selectedAnnotationIds.has(annotation.id)) {
          onSelectAnnotation(annotation.id);
          beginAreaSelectFromMark(svgRef.current, event);
        }
        return;
      }
      const point = eventToPercent(event as ReactPointerEvent<SVGSVGElement>);
      const pageSize = { width: pageRect.w, height: pageRect.h };
      const fittedStroke = withFittedTextBoxHeight(
        // A pin is sized and turned by its own box.
        (annotation.stroke.counter && (mode === "resize" || mode === "rotate")
          ? counterBoxStroke(annotation.stroke, pageSize)
          : annotation.stroke) as CanonicalAnnotationStroke,
        pageRect.w,
        pageRect.h,
      );
      const bbox = selectionBBox(
        fittedStroke,
        pageRect.w,
        pageRect.h,
        visualScreenToLocalScale,
        // A resize pulls the box the grabbers are drawn on.
        suiteMatch
          ? { halfWidth: !suiteSelectionFrame(fittedStroke).edgeOnly }
          : undefined,
      );
      if (!point || !bbox) return;
      event.preventDefault();
      event.stopPropagation();
      if (mode === "move" && (event.shiftKey || event.altKey)) {
        // Survey: Shift-click adds the mark to the pick, Alt-click takes it out.
        onChangeSelection(annotation.id, event.altKey ? "remove" : "add");
        return;
      }
      // Survey: a press picks a mark, but a drag from a mark that was not
      // picked is the selection box or the lasso. Only the pick itself moves.
      // Ctrl / Cmd + drag still copies any mark, and a press on a group picks
      // the group and stops there.
      if (mode === "move" && !selectedAnnotationIds.has(annotation.id) && !isCopyDragEvent(event)) {
        onSelectAnnotation(annotation.id);
        const grouped = isWebFeatureOn("group-marks") && groupMates(annotation, annotations).length > 0;
        if (!grouped) beginAreaSelectFromMark(svgRef.current, event);
        return;
      }
      if (annotation.stroke.textMarkup) {
        // A text highlight belongs to its words: pick it, never move it.
        onSelectAnnotation(annotation.id);
        return;
      }
      try {
        svgRef.current?.setPointerCapture(event.pointerId);
      } catch {
        // Capture can fail when browser dispatch already ended.
      }
      const multi = selectedAnnotationIds.size > 1 && selectedAnnotationIds.has(annotation.id);
      // A press on an unpicked group member drags its whole group (Nightly).
      const mates =
        mode === "move" && !multi && isWebFeatureOn("group-marks")
          ? new Set(groupMates(annotation, annotations).map((mate) => mate.id))
          : null;
      const members =
        mode === "move" && (multi || (mates && mates.size > 0))
          ? annotations.filter(
              (candidate) =>
                candidate.id !== annotation.id &&
                (multi ? selectedAnnotationIds.has(candidate.id) : mates!.has(candidate.id)) &&
                !candidate.stroke.textMarkup &&
                !candidate.stroke.locked,
            )
          : [];
      const nodes =
        mode === "move" && selectedAnnotationIds.has(annotation.id)
          ? holdPick(walkthroughId, ["nodes", "imported"], pageKey)
          : null;
      const bounds =
        members.length > 0 || nodes
          ? unionPickBox([
              marksBounds(
                [annotation, ...members].map((member) =>
                  withFittedTextBoxHeight(
                    member.stroke as CanonicalAnnotationStroke,
                    pageRect.w,
                    pageRect.h,
                  ),
                ),
              ),
              nodes?.box,
            ])
          : null;
      groupMoveRef.current = bounds ? { members, bounds, nodes: nodes?.mover ?? null } : null;
      setGroupPreview(null);
      const movingIds = new Set([annotation.id, ...members.map((member) => member.id)]);
      const snapTargets = annotations.flatMap((candidate) => {
        if (movingIds.has(candidate.id)) return [];
        const stroke = candidate.stroke as CanonicalAnnotationStroke;
        if (!isSnappableStroke(stroke)) return [];
        const box = strokeSnapBox(stroke, pageRect.w, pageRect.h);
        return box ? [box] : [];
      });
      const movingStrokes = [annotation, ...members].map(
        (member) => member.stroke as CanonicalAnnotationStroke,
      );
      snapRef.current = movingStrokes.every(isSnappableStroke)
        ? {
            box: unionSnapBox(movingStrokes.map((stroke) => strokeSnapBox(stroke, pageRect.w, pageRect.h))),
            targets: snapTargets,
          }
        : null;
      setSnapGuides(null);
      squareGateRef.current = null;
      if (!groupMoveRef.current || !(multi || nodes)) onSelectAnnotation(annotation.id);
      setTransformDragging(false);
      transformAnnotationRef.current = annotation;
      setTransformSession({
        annotationId: annotation.id,
        clientStart: { x: event.clientX, y: event.clientY },
        initialStroke: vertex?.stroke ?? (fittedStroke as AnnotationStroke),
        start: { x: point.xPct * pageRect.w, y: point.yPct * pageRect.h },
        bbox,
        mode,
        handle,
        vertexIndex: vertex?.index,
        pointerId: event.pointerId,
      });
      // A corner just added on a side saves even if the pointer never moves.
      setTransformPreview(
        vertex?.stroke ? { annotationId: annotation.id, stroke: vertex.stroke } : null,
      );
    },
    [
      annotations,
      canTransformMark,
      clearTouchTextTap,
      eventToPercent,
      onChangeSelection,
      onSelectAnnotation,
      pageKey,
      pageRect.h,
      pageRect.w,
      selectedAnnotationIds,
      suiteMatch,
      visualScreenToLocalScale,
      walkthroughId,
    ],
  );

  // Nodes held for a move are let go when it ends or is called off.
  useEffect(() => {
    if (!transformSession) return;
    const nodes = groupMoveRef.current?.nodes;
    return () => nodes?.cancel();
  }, [transformSession]);

  // The marks picked on this page, for a drag that starts on a picked Node.
  const [movedWithNodes, setMovedWithNodes] = useState(false);
  const pickedToMoveRef = useRef<{ annotation: AnnotationRecord; stroke: AnnotationStroke }[]>([]);
  const pickMoverSourceRef = useRef({ annotations, onPartialErase, selectedAnnotationIds });
  useLayoutEffect(() => {
    pickMoverSourceRef.current = { annotations, onPartialErase, selectedAnnotationIds };
  });
  useEffect(() => {
    if (!canMutate) return;
    const movedBy = (dx: number, dy: number) =>
      pickedToMoveRef.current.flatMap(({ annotation, stroke }) => {
        const next = shiftMark(stroke as CanonicalAnnotationStroke, dx, dy);
        return next ? [{ annotation, stroke: next as AnnotationStroke }] : [];
      });
    const letGo = () => {
      pickedToMoveRef.current = [];
      setGroupPreview(null);
      setMovedWithNodes(false);
    };
    return registerPickMover(walkthroughId, "marks", pageKey, {
      begin() {
        const source = pickMoverSourceRef.current;
        pickedToMoveRef.current = source.annotations
          .filter(
            (annotation) =>
              source.selectedAnnotationIds.has(annotation.id) &&
              !annotation.stroke.textMarkup &&
              !annotation.stroke.locked,
          )
          .map((annotation) => ({ annotation, stroke: annotation.stroke }));
        return marksBox(pickedToMoveRef.current);
      },
      preview(dx, dy) {
        setMovedWithNodes(true);
        setGroupPreview(new Map(movedBy(dx, dy).map(({ annotation, stroke }) => [annotation.id, stroke])));
      },
      drop(dx, dy, groupId) {
        const changes = dx === 0 && dy === 0 ? [] : movedBy(dx, dy);
        letGo();
        if (changes.length > 0) void pickMoverSourceRef.current.onPartialErase(changes, groupId);
      },
      cancel: letGo,
    });
  }, [canMutate, pageKey, walkthroughId]);

  // Nightly "suite-match": a press on the group frame's resize or rotate
  // grabber starts a transform of every picked mark (Survey's group-resize /
  // group-rotate, useSVGInteraction.js:6496).
  const beginGroupTransform = useCallback(
    (
      event: ReactPointerEvent<HTMLElement | SVGElement>,
      mode: "resize" | "rotate",
      handle?: ResizeHandle,
    ) => {
      if (!canMutate || !suiteMatch) return;
      const members = annotations.filter(
        (candidate) => selectedAnnotationIds.has(candidate.id),
      );
      if (members.length + pdfPick.count < 2) return;
      const fittedMembers = members.map((member) => ({
        ...member,
        stroke: withFittedTextBoxHeight(
          member.stroke as CanonicalAnnotationStroke,
          pageRect.w,
          pageRect.h,
        ) as AnnotationStroke,
      }));
      const strokes = fittedMembers.map((member) => member.stroke as CanonicalAnnotationStroke);
      const allowed = groupHandlesAllowed(strokes, pdfPick);
      if (mode === "resize" ? !allowed.resize : !allowed.rotate) return;
      const point = eventToPercent(event as ReactPointerEvent<SVGSVGElement>);
      const bbox = withPdfPick(unionSelectionBox(strokes, pageRect.w, pageRect.h), pdfPick.box, pageRect);
      if (!point || !bbox) return;
      const pdfMarks = pdfPick.count > 0 ? holdPick(walkthroughId, ["imported"], pageKey) : null;
      event.preventDefault();
      event.stopPropagation();
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Capture can fail when browser dispatch already ended.
      }
      groupMoveRef.current = null;
      groupTransformRef.current = {
        members: fittedMembers,
        keepProportions: mode === "resize" && (pdfPick.slanted || groupNeedsUniformScale(strokes, handle)),
        smallest: groupResizeMinimumScale(
          strokes.flatMap((stroke) => strokeSnapBox(stroke, pageRect.w, pageRect.h) ?? []),
          MIN_RESIZE_PAGE_UNITS * (pageSizePt ? pageRect.w / pageSizePt.width : 1),
        ),
        pdfMarks: pdfMarks?.mover ?? null,
        shown: null,
      };
      const memberIds = new Set(fittedMembers.map((member) => member.id));
      snapRef.current =
        mode === "resize" && !pdfMarks && strokes.every(isSnappableStroke)
          ? {
              box: unionSnapBox(strokes.map((stroke) => strokeSnapBox(stroke, pageRect.w, pageRect.h))),
              targets: annotations.flatMap((candidate) => {
                if (memberIds.has(candidate.id)) return [];
                const stroke = candidate.stroke as CanonicalAnnotationStroke;
                if (!isSnappableStroke(stroke)) return [];
                const box = strokeSnapBox(stroke, pageRect.w, pageRect.h);
                return box ? [box] : [];
              }),
            }
          : null;
      setSnapGuides(null);
      setGroupPreview(null);
      // A pick of the PDF's own marks alone has no drawing to lead it.
      const lead = fittedMembers[0];
      setTransformDragging(false);
      setTransformSession({
        clientStart: { x: event.clientX, y: event.clientY },
        annotationId: lead?.id ?? "",
        initialStroke: lead?.stroke ?? { points: [], color: "", widthPx: 0 },
        start: { x: point.xPct * pageRect.w, y: point.yPct * pageRect.h },
        bbox,
        mode,
        handle,
        pointerId: event.pointerId,
      });
      setTransformPreview(null);
    },
    [annotations, canMutate, eventToPercent, pageKey, pageRect, pageSizePt, pdfPick, selectedAnnotationIds, suiteMatch, walkthroughId],
  );

  const measuredMark = useCallback(
    (draft: PathDraft, scale?: MeasureScale): LiveStroke | null => {
      if (!isMeasureTool(draft.tool)) return null;
      const stroke = measurementStroke({
        // Survey: a Perimeter ended away from its first corner stays open.
        kind: draft.tool === "measure-perimeter" && !draft.closed ? "polylength" : measureKindForTool(draft.tool),
        corners: draft.points,
        scale,
        depth: measureDepth,
        color: penStyle.color,
        widthPx: penStyle.widthPx,
        lineStyle: penStyle.lineStyle === "cloud" ? "solid" : penStyle.lineStyle ?? "solid",
        opacity: suiteMatch ? penStyle.opacity : 1,
        fillColor: penStyle.fillColor,
        fillOpacity: penStyle.fillOpacity,
        curveIn:
          draft.tool === "measure-polylength" && curveOn && penStyle.curved
            ? { width: pageRect.w, height: pageRect.h }
            : undefined,
      });
      return stroke && { pageKey, floorId, pageIndex, kind: "pen", points: stroke.points, pointerId: -1, shapeStroke: stroke };
    },
    [
      curveOn,
      floorId,
      measureDepth,
      pageIndex,
      pageKey,
      pageRect.h,
      pageRect.w,
      penStyle.color,
      penStyle.curved,
      penStyle.fillColor,
      penStyle.fillOpacity,
      penStyle.lineStyle,
      penStyle.opacity,
      penStyle.widthPx,
      suiteMatch,
    ],
  );

  const applyScale = useCallback(
    (scale: MeasureScale, options: ApplyScaleOptions) => {
      const draft = scalePrompt?.draft ?? null;
      setScalePrompt(null);
      setCalibrating(false);
      onApplyScale(pageKey, scale, options, draft && measuredMark(draft, scale));
    },
    [measuredMark, onApplyScale, pageKey, scalePrompt],
  );

  const strokeForPathDraft = useCallback(
    (draft: PathDraft) =>
      pathDraftStroke({
        draft,
        color: penStyle.color,
        widthPx: penStyle.widthPx,
        lineStyle: penStyle.lineStyle ?? "solid",
        startArrowhead: penStyle.startArrowhead,
        endArrowhead: penStyle.endArrowhead,
        fillColor: penStyle.fillColor,
        fillOpacity: penStyle.fillOpacity,
        cloudIntensity: penStyle.cloudIntensity,
        hatch: hatchOn ? penStyle.hatch : undefined,
        curved: curveOn && penStyle.curved === true,
        frame: { width: pageRect.w, height: pageRect.h },
      }),
    [curveOn, hatchOn, pageRect.h, pageRect.w, penStyle],
  );

  const commitPathDraft = useCallback(
    (draft: PathDraft, leavingTool = false) => {
      // Survey leaves a short draft on screen when Enter is pressed too early.
      const minCorners = minPathCorners(draft.tool);
      const enoughCorners = draft.points.length >= minCorners;
      if (!enoughCorners && !leavingTool) return;
      setPathDraft(null);
      setPathHover(null);
      if (!enoughCorners) return;
      if (isMeasureTool(draft.tool)) {
        if (!calibrating) {
          // An unscaled sheet reads in paper inches until its scale is set.
          const mark = measuredMark(draft, pageScale ?? undefined);
          if (mark) onTextCreate(mark);
        } else if (
          new Set(draft.points.map((point) => `${point.xPct}:${point.yPct}`)).size >=
          minCorners
        ) {
          setScalePrompt({ draft });
        }
        return;
      }
      const stroke = strokeForPathDraft(draft);
      if (!stroke) return;
      // Nightly "suite-match": a polygon or cloud is drawn at its Border
      // opacity, as in Survey (suite-opacity.ts).
      const drawn = withDrawnOpacity(stroke, draft.tool, penStyle.opacity, suiteMatch);
      onTextCreate({
        pageKey,
        floorId,
        pageIndex,
        kind: "pen",
        points: drawn.points,
        pointerId: -1,
        shapeStroke: drawn,
      });
    },
    [
      floorId,
      onTextCreate,
      pageIndex,
      pageKey,
      calibrating,
      pageScale,
      penStyle.opacity,
      suiteMatch,
      measuredMark,
      setPathDraft,
      strokeForPathDraft,
    ],
  );
  const commitPathDraftRef = useRef(commitPathDraft);
  useEffect(() => {
    commitPathDraftRef.current = commitPathDraft;
  }, [commitPathDraft]);

  // Enter finishes, Escape cancels, Backspace takes back the last corner.
  // Capture phase so viewer shortcuts (Escape to Select, Delete selection)
  // don't also act while a path is open.
  useEffect(() => {
    if (!pathDraft) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        commitPathDraft(pathDraft);
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        pathPressRef.current = null;
        pathBeforePressRef.current = null;
        setPathDraft(null);
        setPathHover(null);
        showDrawSnap(null);
      } else if (event.key === "Backspace" || event.key === "Delete") {
        event.preventDefault();
        event.stopPropagation();
        setPathDraft(
          pathDraft.points.length > 1
            ? { ...pathDraft, points: pathDraft.points.slice(0, -1) }
            : null,
        );
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [commitPathDraft, pathDraft, setPathDraft, showDrawSnap]);

  useEffect(() => {
    if (!canMutate) return;
    const onSetScale = (event: Event) => {
      const viewport = svgRef.current?.closest<HTMLElement>('[data-testid="viewer-viewport"]');
      const activePage = viewport?.dataset.activePageKey ?? viewport?.querySelector<HTMLElement>("[data-page-key]")?.dataset.pageKey;
      if (activePage !== pageKey) return;
      const armLength = (event as CustomEvent<{ armLength?: () => void }>).detail?.armLength;
      setScalePrompt({ draft: null, armLength });
    };
    window.addEventListener(MEASURE_SET_SCALE_EVENT, onSetScale);
    return () => window.removeEventListener(MEASURE_SET_SCALE_EVENT, onSetScale);
  }, [canMutate, pageKey]);

  // Switching tools (or leaving the page) keeps a path that is already long
  // enough to save. So does a reload or a closed window: capture, so it goes
  // with the last sends (lib/finish-typing.ts does the same for typing).
  // Safari keeps nothing written as late as pagehide when a window closes, so
  // beforeunload does it too; a path too short to save stays, as the person may.
  useEffect(() => {
    if (!isPathToolActive) return;
    const keep = () => {
      const draft = pathDraftRef.current;
      if (draft) commitPathDraftRef.current(draft, true);
    };
    const keepIfLongEnough = () => {
      const draft = pathDraftRef.current;
      if (draft) flushSync(() => commitPathDraftRef.current(draft));
    };
    // A phone ends an app in the background with no word, as Survey's.
    const behind = () => {
      if (document.visibilityState !== "hidden") return;
      if (window.matchMedia?.("(pointer: coarse), (hover: none)")?.matches) keepIfLongEnough();
    };
    window.addEventListener(FINISH_DRAFTS_EVENT, keepIfLongEnough);
    window.addEventListener("visibilitychange", behind, true);
    window.addEventListener("beforeunload", keepIfLongEnough, true);
    window.addEventListener("pagehide", keep, true);
    return () => {
      window.removeEventListener(FINISH_DRAFTS_EVENT, keepIfLongEnough);
      window.removeEventListener("visibilitychange", behind, true);
      window.removeEventListener("beforeunload", keepIfLongEnough, true);
      window.removeEventListener("pagehide", keep, true);
      keep();
    };
  }, [activeTool, isPathToolActive]);

  // A shape's press, until it has gone far enough to be a drag (Survey's
  // dragThreshold.js: more than 6 screen px, 10 for a finger).
  const shapePressRef = useRef<{ pointerId: number; x: number; y: number; type: string; dragging: boolean } | null>(null);
  const shapePressDrags = useCallback((e: ReactPointerEvent<SVGSVGElement>) => {
    const press = shapePressRef.current;
    if (!press || press.pointerId !== e.pointerId) return true;
    press.dragging ||= hasPassedShapeDragThreshold(press, { x: e.clientX, y: e.clientY }, press.type);
    return press.dragging;
  }, []);
  // A drawing tool's press that may still turn out to be a click.
  const drawPressRef = useRef<{ pointerId: number; click: string; id: string | null } | null>(null);
  const applyDrawPress = useCallback(
    (press: { click: string; id: string | null }) => {
      if (press.click === "deselect") onClearSelection();
      else if (press.id && press.click === "add") onChangeSelection(press.id, "add");
      else if (press.id) onSelectAnnotation(press.id);
    },
    [onChangeSelection, onClearSelection, onSelectAnnotation],
  );
  // A measure starts on a mark's own end or corner instead of picking the mark.
  // The reach is Survey's end snap (drawSnap.js): 8px, 14px for a finger or pen.
  const isMarkEndNear = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      const at = svgRef.current && clientPointInSvg(svgRef.current, e.clientX, e.clientY);
      if (!at || e.ctrlKey || e.metaKey) return false;
      const reach = (e.pointerType === "mouse" ? 8 : 14) *
        screenToLocalScale(svgRef.current);
      return hitCandidates.some(({ stroke }) => {
        const line = editableLine(stroke, pageRect.w, pageRect.h);
        const ends = line
          ? [line.start, line.end]
          : editablePoly(stroke, pageRect.w, pageRect.h)?.points ?? [];
        return ends.some((end) => Math.hypot(end.x - at.x, end.y - at.y) <= reach);
      });
    },
    [hitCandidates, pageRect.h, pageRect.w],
  );

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      clearTouchTextTap();
      if (!canMutate) return;
      if (e.pointerType === "touch" && (stylusOnly || isPalmContact(e))) return;
      if (partialEraserActive || fullEraserActive) {
        if (eraseSession.current || marksHidden() || (e.button !== 0 && !(e.pointerType === "pen" && e.button === 5))) return;
        const point = eventToPercent(e);
        if (!point) return;
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Capture can fail in synthetic environments.
        }
        eraseSession.current = {
          pointerId: e.pointerId,
          marks: new Map(annotations.filter(({ stroke }) => !stroke.locked && stroke.opacity > 0)
            .map((a) => [a.id, a])),
        };
        if (partialEraserActive) {
          const drag = beginPartialEraserDrag(point);
          eraseDragRef.current = drag;
          partialEraseRef.current = new Map();
          partialEraseStuckRef.current = false;
          setEraserTrail(drag.points);
          trackPartialErase(drag.points);
          return;
        }
        const hitIds = new Set<string>();
        const points = [point];
        hitTestFullEraser(point, point, hitIds);
        fullEraseDragRef.current = {
          moved: false,
          points,
          hitIds,
          startClient: { x: e.clientX, y: e.clientY },
        };
        setEraserTrail(points);
        setFullEraseHitIds(new Set(hitIds));
        return;
      }
      // What the press does to the pick, before it is the tool's (Survey's
      // table): a click on a mark of the tool's own group picks it, a drag
      // draws even from a mark, a click on bare page only drops the pick.
      drawPressRef.current = null;
      if (
        (picksOwn || isDrawingToolActive) &&
        e.button === 0 &&
        !(e.pointerType === "touch" && e.isPrimary === false) &&
        !pathDraftRef.current && !textDraftRef.current && !textEditRef.current && !scalePrompt
      ) {
        const hitId = picksOwn ? pickMarkAtClientPoint(e.clientX, e.clientY, e.pointerType) : null;
        const mark = hitCandidates.find(({ id }) => id === hitId) ?? null;
        const answer = toolPress(activeTool, mark, {
          hasSelection: selectedAnnotationIds.size > 0,
          shiftKey: e.shiftKey,
          measuresFromEnd: activeTool.startsWith("measure-") && isMarkEndNear(e),
        });
        const picks = mark && (answer.click === "select" || answer.click === "add");
        if (answer.clearsSelection) onClearSelection();
        if (answer.drag === "none" && (picks || answer.click === "deselect")) {
          e.preventDefault();
          if (picks) applyDrawPress({ click: answer.click, id: mark.id });
          if (picks && isEditableTextAnnotation(mark) && longPressMayArm(e.pointerType) && !e.shiftKey) {
            // The first of a double-tap, which edits the words.
            activeTouchTapRef.current = {
              annotationId: mark.id,
              pointerId: e.pointerId,
              startX: e.clientX,
              startY: e.clientY,
              downAt: Date.now(),
              moved: false,
            };
          }
          return;
        }
        if (picks || answer.click === "deselect") {
          drawPressRef.current = { pointerId: e.pointerId, click: answer.click, id: mark?.id ?? null };
        }
      }
      if (isCounterToolActive) {
        if (e.pointerType === "touch" && e.isPrimary === false) return;
        if (beginCounterPress(e)) e.preventDefault();
        return;
      }
      if (isClickPathTool(activeTool)) {
        if (scalePrompt) return;
        if (e.button !== 0) return;
        // A pinch's second finger never places a corner.
        if (e.pointerType === "touch" && e.isPrimary === false) return;
        const pressed = eventToPercent(e);
        if (!pressed) return;
        e.preventDefault();
        const drawn = pathDraftRef.current?.tool === activeTool ? pathDraftRef.current.points : [];
        const point = snapsNow ? snapPoint(drawn.at(-1) ?? null, pressed, e) : pressed;
        const result = addPathClick(pathDraftRef.current, activeTool, point, {
          pageWidth: pageRect.w,
          pageHeight: pageRect.h,
          constrain: !snapsNow && e.shiftKey,
          pressed,
        });
        // A known length is one straight line: its second end finishes it.
        const knownLength = calibrating && result.draft.points.length === 2;
        pathBeforePressRef.current = null;
        if (result.type === "finish" || knownLength) {
          pathPressRef.current = null;
          commitPathDraft(result.draft);
        } else {
          pathPressRef.current =
            result.draft.points.length === 1 && activeTool === "measure-length"
              ? { pointerId: e.pointerId, x: e.clientX, y: e.clientY }
              : null;
          if (pathPressRef.current) {
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Capture can fail in synthetic environments.
            }
          }
          pathBeforePressRef.current = { pointerId: e.pointerId, before: pathDraftRef.current };
          setPathDraft(result.draft);
          setPathHover(null);
        }
        return;
      }
      if (isTextHighlightActive) {
        if (e.button !== 0) return;
        const point = eventToPercent(e);
        if (!point) return;
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Capture can fail in synthetic environments.
        }
        highlightDragRef.current = { start: point, end: point, pointerId: e.pointerId };
        const data = pageTextRef.current;
        const pick = data ? pickTextBetween(data, point, point) : null;
        setHighlightPreview(pick);
        return;
      }
      // A click away from an open text box finishes it, as in Survey. Commit
      // directly from textDraftRef so click-away works even if focus already
      // moved or preventDefault suppresses blur, and never opens an empty box
      // on the same press (#486).
      if (isTextToolActive && textDraftRef.current) {
        e.preventDefault();
        endUnlessPinch(e.nativeEvent, () => commitTextDraftRef.current());
        return;
      }
      if (activeTool === "text" || activeTool === "callout") {
        if (closingTextPressRef.current === e.nativeEvent) {
          e.preventDefault();
          return;
        }
      }
      if (isTextToolActive && activeTool === "callout") {
        const point = eventToPercent(e);
        if (!point) return;
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Capture can fail when browser dispatch already ended.
        }
        calloutPressRef.current = { pointerId: e.pointerId, tip: point };
        setCalloutPreview({ tip: point, end: point });
        return;
      }
      if (isTextToolActive) {
        const point = eventToPercent(e);
        if (!point) return;
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Capture can fail when browser dispatch already ended.
        }
        textPressRef.current = { pointerId: e.pointerId, at: point, clientX: e.clientX, clientY: e.clientY };
        return;
      }
      if (!isDrawingToolActive && !isShapeToolActive) return;
      // The right button opens the menu; it never draws.
      if (e.pointerType === "mouse" && e.button !== 0) return;
      // Drawing tools always start fresh ink; saved-stroke hit targets only
      // mount for select and whole-erase modes.
      const ruler =
        activeTool === "pen" || activeTool === "highlighter" ? getRulerPlace() : null;
      rulerEdgeRef.current = ruler ? rulerEdgeNear(ruler, e.clientX, e.clientY) : null;
      const pressed = eventToStrokePercent(e);
      if (!pressed) return;
      const point = snapsNow ? snapPoint(null, pressed, e) : pressed;
      e.preventDefault();
      // Capture the pointer so move/up keep firing even if the cursor leaves
      // the SVG bounds mid-stroke.
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* setPointerCapture can throw on some browsers; ignore. */
      }
      pointCounterRef.current = 0;
      smartInkInterruptedRef.current = false;
      if (isShapeToolActive) {
        setShapeConstrain(!snapsNow && e.shiftKey);
        shapePressRef.current = {
          pointerId: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType, dragging: false,
        };
        console.log("[draw:canvas:shape-start]", {
          tool: activeTool,
          pageKey,
          startXPct: point.xPct,
          startYPct: point.yPct,
        });
        onStrokeStart({
          pageKey,
          floorId,
          pageIndex,
          kind: "pen",
          shapeTool: activeTool,
          points: [point],
          pointerId: e.pointerId,
        });
        return;
      }
      console.log("[draw:canvas:stroke-start]", {
        kind: activeTool,
        pageKey,
        startXPct: point.xPct,
        startYPct: point.yPct,
      });
      const activePenType =
        (activeTool === "highlighter" ? highlighterStyle : penStyle).penType ?? (e.pointerType === "pen" ? "pro" : "basic");
      onStrokeStart({
        pageKey,
        floorId,
        pageIndex,
        kind: activeTool === "pen" ? "pen" : "highlighter",
        points: [point],
        pointerId: e.pointerId,
        ...(activePenType !== "basic"
          ? {
              penType: activePenType,
              penSamples: [livePenSample(e.nativeEvent)],
            }
          : {}),
      });
    },
    [
      beginCounterPress,
      snapPoint,
      snapsNow,
      activeTool,
      annotations,
      applyDrawPress,
      canMutate,
      hitCandidates,
      isMarkEndNear,
      onClearSelection,
      pickMarkAtClientPoint,
      picksOwn,
      selectedAnnotationIds.size,
      setTextDraft,
      stylusOnly,
      calibrating,
      commitPathDraft,
      eventToPercent,
      eventToStrokePercent,
      floorId,
      isCounterToolActive,
      isDrawingToolActive,
      isShapeToolActive,
      isTextToolActive,
      isTextHighlightActive,
      onStrokeStart,
      onTextCreate,
      clearTouchTextTap,
      fullEraserActive,
      hitTestFullEraser,
      pageRect.h,
      pageRect.w,
      partialEraserActive,
      pathDraft,
      pageIndex,
      pageKey,
      penStyle.penType,
      highlighterStyle.penType,
      trackPartialErase,
      scalePrompt,
      setPathDraft,
      textDraft,
    ],
  );

  // A pen or highlighter line takes the spot of every move, and of the lift:
  // a quick line on a slow phone lifts well past its last move.
  const addFreehandSamples = useCallback(
    (event: PointerEvent, stroke: LiveStroke, point: StrokePoint) => {
      const samples = pointerSamples(event);
      if (onStrokePoints) {
        const edge = rulerEdgeRef.current;
        const sampled = sampleStrokePoints(
          samples,
          (x, y) => {
            const at = edge ? projectOntoEdge(edge, x, y) : { x, y };
            return clientToPercent(at.x, at.y);
          },
          stroke.points.at(-1),
          pageRect.w,
          pageRect.h,
          Boolean(stroke.penSamples),
        );
        onStrokePoints(sampled.points, event.pointerId, sampled.penSamples);
      } else {
        onStrokePoint(point, event.pointerId, stroke.penSamples ? livePenSample(event) : undefined);
      }
      return samples;
    },
    [clientToPercent, onStrokePoint, onStrokePoints, pageRect.w, pageRect.h],
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      const activeTouchTap = activeTouchTapRef.current;
      if (
        activeTouchTap &&
        activeTouchTap.pointerId === e.pointerId &&
        !activeTouchTap.moved &&
        Math.hypot(e.clientX - activeTouchTap.startX, e.clientY - activeTouchTap.startY) >
          LONG_PRESS_MOVE_CANCEL_PX
      ) {
        activeTouchTap.moved = true;
        lastTouchTapRef.current = null;
      }
      const textPress = textPressRef.current;
      if (textPress && textPress.pointerId === e.pointerId) {
        const point = eventToPercent(e);
        setTextPreview(point && textBoxDragged(textPress, e)
          ? {
              x: Math.min(point.xPct, textPress.at.xPct) * pageRect.w,
              y: Math.min(point.yPct, textPress.at.yPct) * pageRect.h,
              w: Math.abs(point.xPct - textPress.at.xPct) * pageRect.w,
              h: Math.abs(point.yPct - textPress.at.yPct) * pageRect.h,
            }
          : null);
        return;
      }
      const calloutPress = calloutPressRef.current;
      if (calloutPress && calloutPress.pointerId === e.pointerId) {
        const point = eventToPercent(e);
        if (point) setCalloutPreview(calloutDragged(calloutPress.tip, point, pageRect) ? { tip: calloutPress.tip, end: point } : null);
        return;
      }
      const highlightDrag = highlightDragRef.current;
      if (highlightDrag && highlightDrag.pointerId === e.pointerId) {
        const point = eventToPercent(e);
        if (!point) return;
        highlightDrag.end = point;
        const data = pageTextRef.current;
        const pick = data ? pickTextBetween(data, highlightDrag.start, point) : null;
        setHighlightPreview(pick);
        return;
      }
      if (eraseSession.current && eraseSession.current.pointerId !== e.pointerId) return;
      const fullEraseDrag = fullEraseDragRef.current;
      if (fullEraseDrag) {
        const point = eventToPercent(e);
        if (!point) return;
        const prevSize = fullEraseDrag.hitIds.size;
        hitTestFullEraser(fullEraseDrag.points.at(-1)!, point, fullEraseDrag.hitIds);
        fullEraseDrag.moved ||= !isEraserTap(fullEraseDrag.startClient, e.clientX, e.clientY);
        fullEraseDrag.points = [...fullEraseDrag.points, point];
        setEraserTrail(fullEraseDrag.points);
        if (fullEraseDrag.hitIds.size !== prevSize) {
          setFullEraseHitIds(new Set(fullEraseDrag.hitIds));
        }
        return;
      }
      const eraseDrag = eraseDragRef.current;
      if (eraseDrag) {
        const point = eventToPercent(e);
        if (!point) return;
        const nextDrag = advancePartialEraserDrag(eraseDrag, point);
        eraseDragRef.current = nextDrag;
        setEraserTrail(nextDrag.points);
        trackPartialErase(nextDrag.points);
        return;
      }
      if (transformSession && e.pointerId === transformSession.pointerId) {
        const start = transformSession.clientStart;
        if (!transformDragging && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) <= 3) return;
        if (!transformDragging) setTransformDragging(true);
        const point = eventToPercent(e);
        if (!point) return;
        if (transformSession.mode === "tip" || transformSession.mode === "knee") {
          const stroke = transformSession.initialStroke as CanonicalAnnotationStroke;
          const tip = calloutTip(stroke);
          if (tip) setTransformPreview({
            annotationId: transformSession.annotationId,
            stroke: transformSession.mode === "knee"
              ? withCalloutLeader(stroke, tip, pageRect.w, pageRect.h, point)
              : withCalloutLeader(stroke, point, pageRect.w, pageRect.h,
                  calloutKneeAfter(stroke, calloutBoxRing(stroke)!, point, pageRect.w, pageRect.h)),
          });
          return;
        }
        if (transformSession.mode === "line-handle") {
          const delta = {x:point.xPct * pageRect.w - transformSession.start.x, y:point.yPct * pageRect.h - transformSession.start.y};
          const index = transformSession.vertexIndex!;
          const line = index === 2 ? null : editableLine(transformSession.initialStroke, pageRect.w, pageRect.h);
          if (line) {
            const [moved, fixed] = index === 0 ? [line.start, line.end] : [line.end, line.start];
            const at = snapPoint(
              { xPct: fixed.x / pageRect.w, yPct: fixed.y / pageRect.h },
              { xPct: (moved.x + delta.x) / pageRect.w, yPct: (moved.y + delta.y) / pageRect.h },
              e,
              markSnapPoints(annotations.filter(({ id }) => id !== transformSession.annotationId)),
            );
            delta.x = at.xPct * pageRect.w - moved.x;
            delta.y = at.yPct * pageRect.h - moved.y;
          }
          const next = dragLineHandle(transformSession.initialStroke, index, delta, pageRect.w, pageRect.h, pageSizePt ? pageRect.w / pageSizePt.width : 1, false);
          if (next) setTransformPreview({annotationId:transformSession.annotationId, stroke:next});
          return;
        }
        if (transformSession.mode === "vertex") {
          const poly = editablePoly(transformSession.initialStroke, pageRect.w, pageRect.h);
          const index = transformSession.vertexIndex ?? -1;
          if (!poly || !poly.points[index]) return;
          // Shift locks the side from the previous corner.
          const previous =
            poly.points[index - 1] ??
            (poly.kind === "polygon" ? poly.points.at(-1) : poly.points[1]);
          const at = snapPoint(
            previous ? { xPct: previous.x / pageRect.w, yPct: previous.y / pageRect.h } : null,
            point,
            e,
            markSnapPoints(annotations, { id: transformSession.annotationId, index }),
          );
          const next = strokeWithPoly(
            transformSession.initialStroke,
            movePolyPoint(poly, index, { x: at.xPct * pageRect.w, y: at.yPct * pageRect.h }),
            pageRect.w,
            pageRect.h,
          );
          if (next) {
            setTransformPreview({ annotationId: transformSession.annotationId, stroke: next });
          }
          return;
        }
        const groupTransform = groupTransformRef.current;
        if (
          groupTransform &&
          (transformSession.mode === "resize" || transformSession.mode === "rotate")
        ) {
          // Survey's group-resize / group-rotate: one frame transform for
          // every picked mark; the lead rides in transformPreview.
          const at = { x: point.xPct * pageRect.w, y: point.yPct * pageRect.h };
          let frame =
            transformSession.mode === "rotate"
              ? groupRotateTransform({
                  box: transformSession.bbox,
                  start: transformSession.start,
                  current: at,
                  shift: e.shiftKey,
                  free: e.altKey,
                  magnet: readMarkSnapping(),
                })
              : groupResizeTransform({
                  box: transformSession.bbox,
                  handle: transformSession.handle ?? "br",
                  start: transformSession.start,
                  current: at,
                  keepProportions: e.shiftKey || groupTransform.keepProportions,
                  fromCenter: e.altKey,
                  ...groupTransform.smallest,
                });
          let guides: SnapGuides | null = null;
          const snap = snapRef.current;
          const keep = e.shiftKey || groupTransform.keepProportions;
          if (
            frame.kind === "resize" &&
            snap?.box &&
            snap.targets.length > 0 &&
            !keep &&
            !e.altKey &&
            readMarkSnapping()
          ) {
            // Survey: an upright group's dragged edge(s) pull to other marks'
            // edges (not with Shift, Alt or kept proportions).
            const handle = transformSession.handle ?? "br";
            const snapped = snapResize(
              snap.box,
              frame,
              {
                x: handle === "mt" || handle === "mb" ? null : handle.endsWith("l") ? "left" : "right",
                y: handle === "ml" || handle === "mr" ? null : handle.startsWith("t") ? "top" : "bottom",
              },
              false,
              snap.targets,
              SNAP_DISTANCE_PX * visualScreenToLocalScale,
            );
            frame = { ...frame, scaleX: snapped.scaleX, scaleY: snapped.scaleY };
            guides = snapped.guides;
          }
          const moved = transformGroup(
            groupTransform.members.map((member) => ({
              id: member.id,
              stroke: member.stroke as CanonicalAnnotationStroke,
            })),
            frame,
            transformSession.handle,
            pageRect.w,
            pageRect.h,
          );
          // A step that would push a member off the page keeps the last one.
          if (!moved || groupTransform.pdfMarks?.previewFrame?.(frame, pageRect) === false) return;
          groupTransform.shown = frame;
          const lead = moved.get(transformSession.annotationId);
          moved.delete(transformSession.annotationId);
          setSnapGuides(guides);
          setGroupPreview(moved as Map<string, AnnotationStroke>);
          setTransformPreview(
            lead ? { annotationId: transformSession.annotationId, stroke: lead as AnnotationStroke } : null,
          );
          return;
        }
        const current = {
          x: point.xPct * pageRect.w,
          y: point.yPct * pageRect.h,
        };
        let transform = transformForSession(
          transformSession,
          current,
          e.shiftKey, e.altKey, e.altKey,
          pageSizePt ? pageRect.w / pageSizePt.width : undefined,
        );
        // Snapping (Survey): edges and centres pull to other marks' within
        // 6 screen px. Alt, or the switch being off, moves freely.
        const snap = snapRef.current;
        const snapping = snap?.box && snap.targets.length > 0 && !e.altKey && readMarkSnapping();
        const threshold = SNAP_DISTANCE_PX * visualScreenToLocalScale;
        let guides: SnapGuides | null = null;
        let held = { heldX: false, heldY: false };
        if (snapping && transform.kind === "move") {
          const snapped = snapMove(snap.box!, transform.dx, transform.dy, snap.targets, threshold);
          transform = { kind: "move", dx: snapped.dx, dy: snapped.dy };
        } else if (
          snapping &&
          transform.kind === "resize" &&
          !transform.frameAngle &&
          transformSession.mode === "resize"
        ) {
          const handle = transformSession.handle ?? "br";
          const snapped = snapResize(
            snap.box!,
            transform,
            {
              x: handle === "mt" || handle === "mb" ? null : handle.endsWith("l") ? "left" : "right",
              y: handle === "ml" || handle === "mr" ? null : handle.startsWith("t") ? "top" : "bottom",
            },
            !["mt", "mb", "ml", "mr"].includes(handle) &&
              (e.shiftKey || cornerKeepsProportions(transformSession.initialStroke)),
            snap.targets,
            threshold,
          );
          // Shift on a side grabber: the other way follows the snapped side.
          const across = e.shiftKey && (handle === "ml" || handle === "mr") ? Math.abs(snapped.scaleX)
            : e.shiftKey && (handle === "mt" || handle === "mb") ? Math.abs(snapped.scaleY) : null;
          transform = {
            ...transform,
            scaleX: across !== null && (handle === "mt" || handle === "mb") ? across : snapped.scaleX,
            scaleY: across !== null && (handle === "ml" || handle === "mr") ? across : snapped.scaleY,
          };
          guides = snapped.guides;
          held = snapped;
        }
        if (
          transform.kind === "resize" &&
          transformSession.mode === "resize" &&
          !e.shiftKey && !e.altKey && readMarkSnapping() &&
          settlesSquare(transformSession.initialStroke)
        ) {
          const settled = settleSquareResize(transformSession, transform, squareGateRef, {
            pageWidth: pageRect.w,
            pageHeight: pageRect.h,
            unitsPerPx: visualScreenToLocalScale,
            coarse: e.pointerType === "touch" || e.pointerType === "pen",
            heldX: held.heldX,
            heldY: held.heldY,
          });
          transform = settled.transform;
          guides = withSquareGuide(guides, settled.square);
        }
        const group = groupMoveRef.current;
        const bounds = group ? group.bounds : movingBounds(transformSession.initialStroke);
        if (bounds && transform.kind === "move") {
          // The pick stops at the page's edge, as in Survey.
          transform = {
            kind: "move",
            dx: Math.max(-bounds.left * pageRect.w, Math.min((1 - bounds.right) * pageRect.w, transform.dx)),
            dy: Math.max(-bounds.top * pageRect.h, Math.min((1 - bounds.bottom) * pageRect.h, transform.dy)),
          };
        }
        if (group && transform.kind === "move") {
          const moved = new Map<string, AnnotationStroke>();
          for (const member of group.members) {
            const fittedMember = withFittedTextBoxHeight(
              member.stroke as CanonicalAnnotationStroke,
              pageRect.w,
              pageRect.h,
            );
            const next = transformStroke(fittedMember, transform, pageRect.w, pageRect.h);
            if (next) moved.set(member.id, next as AnnotationStroke);
          }
          setGroupPreview(moved);
          // A copy leaves the Nodes where they are.
          const copying = e.ctrlKey || e.metaKey;
          group.nodes?.preview(
            copying ? 0 : transform.dx / pageRect.w,
            copying ? 0 : transform.dy / pageRect.h,
          );
          droppedShiftRef.current = { dx: transform.dx / pageRect.w, dy: transform.dy / pageRect.h };
        }
        if (snapping && transform.kind === "move") {
          guides = moveGuides(snap.box!, transform.dx, transform.dy, snap.targets);
        }
        setSnapGuides(guides);
        setCopyDrag(transform.kind === "move" && (e.ctrlKey || e.metaKey));
        const stroke = transformStroke(
          transformSession.initialStroke,
          transform,
          pageRect.w,
          pageRect.h,
        );
        const pin = transformAnnotationRef.current?.stroke;
        if (stroke) {
          setTransformPreview({
            annotationId: transformSession.annotationId,
            stroke:
              pin?.counter && !stroke.counter
                ? counterFromBox(pin, stroke, { width: pageRect.w, height: pageRect.h }, COUNTER_MIN_SIZE_PT * cloudUnitScale)
                : stroke,
          });
        }
        // A step that would push the mark off the page keeps the last one.
        return;
      }
      if (pathDraft) {
        const point = eventToPercent(e);
        if (point) {
          setPathHover(
            snapsNow
              ? { point: snapPoint(pathDraft.points.at(-1) ?? null, point, e), constrain: false }
              : { point, constrain: e.shiftKey },
          );
        }
        return;
      }
      const activeLiveStroke =
        liveStrokeRef.current?.pageKey === pageKey
          ? liveStrokeRef.current
          : liveStroke;
      if (!activeLiveStroke) {
        // Show where the first point would land.
        if (snapsNow && !e.buttons && e.pointerType !== "touch") {
          const point = eventToPercent(e);
          if (point) snapPoint(null, point, e);
        }
        return;
      }
      if (e.pointerId !== activeLiveStroke.pointerId) return;
      const point = activeLiveStroke.shapeTool ? eventToPercent(e) : eventToStrokePercent(e);
      if (!point) return;
      if (activeLiveStroke.shapeTool) {
        if (!shapePressDrags(e)) return;
        setShapeConstrain(!snapsNow && e.shiftKey);
        const settled = settleDrawnSquare(activeLiveStroke.shapeTool, activeLiveStroke.points[0], point, e);
        setSnapGuides(settled.guides);
        onStrokePoint(snapsNow ? snapPoint(activeLiveStroke.points[0] ?? null, point, e) : settled.point, e.pointerId);
        return;
      }
      addFreehandSamples(e.nativeEvent, activeLiveStroke, point);
      pointCounterRef.current += 1;
      if (pointCounterRef.current % POINT_LOG_EVERY_N === 0) {
        console.log("[draw:canvas:stroke-point]", {
          n: pointCounterRef.current,
          xPct: point.xPct,
          yPct: point.yPct,
          pageKey,
        });
      }
      const held = smartInkBaseRef.current;
      if (held && holdToShape && pageRect.w > 0 && pageRect.h > 0) {
        const next = adjustHeldShape(held.fit, held.grab, { x: point.xPct * pageRect.w, y: point.yPct * pageRect.h });
        // A drawn shape stops at the page edge.
        const outline = heldShapePreview(next) ?? [];
        if (outline.every((pt) => pt.x >= 0 && pt.y >= 0 && pt.x <= pageRect.w && pt.y <= pageRect.h)) {
          smartInkFitRef.current = next;
          setSmartInkFit(next);
        }
      } else if (holdToShape && !smartInkInterruptedRef.current && !rulerEdgeRef.current && pageRect.w > 0 && pageRect.h > 0) {
        smartInkWatchRef.current ??= watchForHold(() => {
          const current = liveStrokeRef.current;
          if (!current || current.pointerId !== e.pointerId || current.pageKey !== pageKey) return false;
          const points = current.points.map((pt) => ({ x: pt.xPct * pageRect.w, y: pt.yPct * pageRect.h }));
          const fit = keepHeldShapeOnPage(
            fitHeldStroke(points, { scale: 1 / visualScreenToLocalScale }), pageRect.w, pageRect.h);
          const grab = points.at(-1);
          if (!fit || !grab) return false;
          smartInkBaseRef.current = { fit, grab };
          smartInkFitRef.current = fit;
          setSmartInkFit(fit);
          return true;
        });
        smartInkWatchRef.current.move(e.clientX, e.clientY);
      }
    },
    [
      addFreehandSamples,
      annotations,
      settleDrawnSquare,
      snapPoint,
      snapsNow,
      clientToPercent,
      eventToPercent,
      eventToStrokePercent,
      hitTestFullEraser,
      liveStroke,
      liveStrokeRef,
      onStrokePoint,
      onStrokePoints,
      pageKey,
      pageRect.h,
      pageRect.w,
      pathDraft,
      pageSizePt,
      trackPartialErase,
      holdToShape,
      shapePressDrags,
      clearSmartInk,
      transformSession,
      transformDragging,
      cloudUnitScale,
      visualScreenToLocalScale,
    ],
  );

  const handlePointerUp = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      const drawPress = drawPressRef.current?.pointerId === e.pointerId ? drawPressRef.current : null;
      if (drawPress) drawPressRef.current = null;
      if (pathBeforePressRef.current?.pointerId === e.pointerId) pathBeforePressRef.current = null;
      if (e.pointerType !== "mouse" || !pathDraftRef.current) showDrawSnap(null);
      const pathPress = pathPressRef.current;
      if (pathPress && pathPress.pointerId === e.pointerId) {
        pathPressRef.current = null;
        const draft = pathDraftRef.current;
        const end = eventToPercent(e);
        const dragged = Math.hypot(e.clientX - pathPress.x, e.clientY - pathPress.y) > PATH_DRAG_PX;
        if (dragged && end && draft?.tool === "measure-length" && draft.points.length === 1) {
          const result = addPathClick(draft, draft.tool, snapPoint(draft.points[0]!, end, e), {
            pageWidth: pageRect.w,
            pageHeight: pageRect.h,
          });
          showDrawSnap(null);
          if (result.draft.points.length >= 2) {
            commitPathDraft({ tool: result.draft.tool, points: result.draft.points.slice(0, 2) });
          }
        }
        return;
      }
      const textPress = textPressRef.current;
      if (textPress && textPress.pointerId === e.pointerId) {
        textPressRef.current = null;
        setTextPreview(null);
        const end = eventToPercent(e) ?? textPress.at;
        const dragged = textBoxDragged(textPress, e);
        setTextDraft({
          kind: "text",
          xPct: Math.min(end.xPct, textPress.at.xPct),
          yPct: Math.min(end.yPct, textPress.at.yPct),
          value: "",
          ...(dragged ? {
            widthPx: Math.abs(end.xPct - textPress.at.xPct) * pageRect.w,
            heightPx: Math.abs(end.yPct - textPress.at.yPct) * pageRect.h,
          } : {}),
          keepSize: !readTextboxAutoFit(),
        });
        return;
      }
      const calloutPress = calloutPressRef.current;
      if (calloutPress && calloutPress.pointerId === e.pointerId) {
        calloutPressRef.current = null;
        setCalloutPreview(null);
        if (pageRect.w <= 0 || pageRect.h <= 0) return;
        const end = eventToPercent(e) ?? calloutPress.tip;
        if (!calloutDragged(calloutPress.tip, end, pageRect)) {
          if (drawPress) applyDrawPress(drawPress);
          return;
        }
        const { box } = newCalloutPlace(calloutPress.tip, end, pageRect);
        setTextDraft({
          kind: "callout",
          xPct: box.x / pageRect.w,
          yPct: box.y / pageRect.h,
          value: "",
          tip: calloutPress.tip,
        });
        return;
      }
      const highlightDrag = highlightDragRef.current;
      if (highlightDrag && highlightDrag.pointerId === e.pointerId) {
        highlightDragRef.current = null;
        const end = eventToPercent(e) ?? highlightDrag.end;
        void loadTextForPage(pageKey).then((data) => {
          setHighlightPreview(null);
          if (!data) return;
          pageTextRef.current = data;
          const pick = pickTextBetween(data, highlightDrag.start, end);
          if (!pick) return;
          onTextDrag([{ pageKey, ...pick }]);
        });
        return;
      }
      if (eraseSession.current && eraseSession.current.pointerId !== e.pointerId) return;
      const startedMarks = eraseSession.current?.marks ?? new Map<string, AnnotationRecord>();
      eraseSession.current = null;
      const fullEraseDrag = fullEraseDragRef.current;
      if (fullEraseDrag) {
        const hitIds = fullEraseDrag.hitIds;
        fullEraseDragRef.current = null;
        setEraserTrail(null);
        setFullEraseHitIds(new Set());
        if (!canMutate || !fullEraserActive || !isNearViewport || marksHidden()) return;
        const end = eventToPercent(e);
        if (end) hitTestFullEraser(fullEraseDrag.points.at(-1)!, end, hitIds);
        if (hitIds.size > 0) {
          const changes = erasedChanges([...hitIds].map((id) => [id, null] as const), startedMarks, annotations);
          if (changes.length > 0) void onPartialErase(changes);
        } else if (!fullEraseDrag.moved && isEraserTap(fullEraseDrag.startClient, e.clientX, e.clientY)) {
          // This layer sits over the Nodes while the eraser is on, so a tap
          // that erased no mark goes to the Node under it, which asks before
          // deleting (#583). It is passed on with the tap's own click, not
          // here: on touch that click comes after pointer-up and is aimed
          // afresh, so a dialog opened now would take it on its buttons.
          const node = nodeUnderPoint(e.clientX, e.clientY);
          if (node) eraserNodeTap.hold(node);
        }
        return;
      }
      const eraseDrag = eraseDragRef.current;
      if (eraseDrag) {
        const end = eventToPercent(e);
        const last = eraseDrag.points.at(-1)!;
        // Pointer-up often repeats the last sample.
        const finalDrag = end && (end.xPct !== last.xPct || end.yPct !== last.yPct)
          ? advancePartialEraserDrag(eraseDrag, end) : eraseDrag;
        if (finalDrag !== eraseDrag) {
          trackPartialErase(finalDrag.points);
        }
        const preview = erasePreviewRef.current;
        const stuck = partialEraseStuckRef.current;
        eraseDragRef.current = null;
        erasePreviewRef.current = new Map();
        partialEraseRef.current = new Map();
        partialEraseStuckRef.current = false;
        setEraserTrail(null);
        if (!canMutate || !partialEraserActive || !isNearViewport || marksHidden()) return;
        const changes = erasedChanges(
          [...preview].map(([id, erased]) => [id, erased === "deleted" ? null : erased] as const),
          startedMarks,
          annotations,
        );
        if (changes.length > 0) void onPartialErase(changes);
        else if (stuck) onPartialEraseRejected();
        return;
      }
      const activeTouchTap = activeTouchTapRef.current;
      if (activeTouchTap && activeTouchTap.pointerId === e.pointerId) {
        activeTouchTapRef.current = null;
        const now = Date.now();
        const movedPx = Math.hypot(
          e.clientX - activeTouchTap.startX,
          e.clientY - activeTouchTap.startY,
        );
        if (
          !activeTouchTap.moved &&
          now - activeTouchTap.downAt <= TOUCH_TAP_MAX_DURATION_MS &&
          movedPx <= LONG_PRESS_MOVE_CANCEL_PX
        ) {
          const previousTap = lastTouchTapRef.current;
          if (
            previousTap &&
            isSameMark(previousTap.annotationId, activeTouchTap.annotationId) &&
            now - previousTap.at <= TOUCH_DOUBLE_TAP_MS &&
            Math.hypot(e.clientX - previousTap.x, e.clientY - previousTap.y) <=
              TOUCH_DOUBLE_TAP_DISTANCE_PX
          ) {
            lastTouchTapRef.current = null;
            setSnapGuides(null);
            setCopyDrag(false);
            snapRef.current = null;
            groupMoveRef.current = null;
            groupTransformRef.current = null;
            setGroupPreview(null);
            setTransformSession(null);
            setTransformPreview(null);
            const target = annotations.find(
              (candidate) => isSameMark(candidate.id, activeTouchTap.annotationId),
            );
            if (target) beginTextEdit(target, { x: e.clientX, y: e.clientY });
            return;
          }
          lastTouchTapRef.current = {
            annotationId: activeTouchTap.annotationId,
            x: e.clientX,
            y: e.clientY,
            at: now,
          };
        } else {
          lastTouchTapRef.current = null;
        }
      }
      if (transformSession && e.pointerId === transformSession.pointerId) {
        setSnapGuides(null);
        setCopyDrag(false);
        snapRef.current = null;
        const framed = groupTransformRef.current;
        if (framed) {
          // A group resize / turn: one save and one undo step for every member.
          const stepId = framed.pdfMarks ? cryptoRandomUuid() : null;
          if (stepId && framed.shown) framed.pdfMarks?.dropFrame?.(framed.shown, pageRect, stepId);
          else framed.pdfMarks?.cancel();
          const changes = framed.members.flatMap((member) => {
            const stroke = transformPreview?.annotationId === member.id
              ? transformPreview.stroke
              : groupPreview?.get(member.id);
            const annotation = annotations.find(({ id }) => id === member.id) ?? member;
            return stroke ? [{ annotation, stroke }] : [];
          });
          if (changes.length > 0) void onPartialErase(changes, stepId);
        } else if (transformPreview) {
          const annotation = annotations.find(
            (candidate) => isSameMark(candidate.id, transformSession.annotationId),
          ) ?? transformAnnotationRef.current;
          const group = groupMoveRef.current;
          if (annotation && transformSession.mode === "move" && (e.ctrlKey || e.metaKey)) {
            // Survey: let go with Ctrl/Cmd still down and copies land here;
            // the originals stay where they were.
            onCopyDrop(pageKey, [
              { kind: annotation.kind, stroke: transformPreview.stroke },
              ...(group && groupPreview
                ? group.members.flatMap((member) => {
                    const stroke = groupPreview.get(member.id);
                    return stroke ? [{ kind: member.kind, stroke }] : [];
                  })
                : []),
            ]);
          } else if (annotation && group && groupPreview) {
            // One save and one undo step for the whole group.
            const stepId = group.nodes ? cryptoRandomUuid() : null;
            if (stepId) group.nodes?.drop(droppedShiftRef.current.dx, droppedShiftRef.current.dy, stepId);
            void onPartialErase([
              { annotation, stroke: transformPreview.stroke },
              ...group.members.flatMap((member) => {
                const stroke = groupPreview.get(member.id);
                return stroke ? [{ annotation: member, stroke }] : [];
              }),
            ], stepId);
          } else if (annotation) {
            onUpdateAnnotation(annotation, transformPreview.stroke);
          }
        }
        groupMoveRef.current = null;
        groupTransformRef.current = null;
        setGroupPreview(null);
        setTransformSession(null);
        setTransformPreview(null);
        return;
      }
      const activeLiveStroke =
        liveStrokeRef.current?.pageKey === pageKey
          ? liveStrokeRef.current
          : liveStroke;
      if (!activeLiveStroke) return;
      if (e.pointerId !== activeLiveStroke.pointerId) return;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      const snappedFit = holdToShape ? smartInkFitRef.current : null;
      clearSmartInk();
      if (activeLiveStroke.shapeTool) {
        const released = eventToPercent(e);
        const end = released && snapsNow
          ? snapPoint(activeLiveStroke.points[0] ?? null, released, e)
          : released && settleDrawnSquare(activeLiveStroke.shapeTool, activeLiveStroke.points[0], released, e).point;
        showDrawSnap(null);
        setSnapGuides(null);
        setShapeConstrain(false);
        const dragged = shapePressDrags(e);
        shapePressRef.current = null;
        onStrokeEnd(e.pointerId, (stroke) => {
          const start = stroke.points[0];
          if (!start || !end) return null;
          if (!dragged) {
            if (drawPress) applyDrawPress(drawPress);
            return null;
          }
          if (stroke.shapeTool === "hyperlink") {
            const box = {
              x: Math.min(start.xPct, end.xPct),
              y: Math.min(start.yPct, end.yPct),
              width: Math.abs(end.xPct - start.xPct),
              height: Math.abs(end.yPct - start.yPct),
            };
            // The Hyperlink card asks where it goes, then saves it.
            linkRequests.send({ walkthroughId, kind: "box", pageKey, box });
            return null;
          }
          if (stroke.shapeTool === "area-redact") {
            const rects = [{
              left: Math.min(start.xPct, end.xPct),
              top: Math.min(start.yPct, end.yPct),
              right: Math.max(start.xPct, end.xPct),
              bottom: Math.max(start.yPct, end.yPct),
            }];
            const [{ left, top, right, bottom }] = rects;
            if ((right - left) * pageRect.w < AREA_REDACT_MIN_PX || (bottom - top) * pageRect.h < AREA_REDACT_MIN_PX) return null;
            // The mark is saved, then the card asks whether to cut it out (finishDrawnMark).
            const mark = textHighlightStroke({ text: "", rects }, REDACTION_OUTLINE.color, "redact");
            return { ...stroke, points: mark.points, shapeStroke: mark };
          }
          if (!bigEnoughShape(drawnShapeKindTool(stroke.shapeTool!), start, end, pageRect, pageSizePt ?? undefined)) return null;
          const shapeStroke = shapeDraftStroke({
            tool: drawnShapeKindTool(stroke.shapeTool!),
            start,
            end,
            constrain: !snapsNow && e.shiftKey,
            lineInside: true,
            pageWidth: pageRect.w,
            pageHeight: pageRect.h,
            color: penStyle.color,
            widthPx: penStyle.widthPx,
            lineStyle: penStyle.lineStyle ?? "solid",
            startArrowhead: penStyle.startArrowhead,
            endArrowhead: penStyle.endArrowhead,
            fillColor: penStyle.fillColor,
            fillOpacity: penStyle.fillOpacity,
            cloudIntensity: penStyle.cloudIntensity,
            hatch: hatchOn ? penStyle.hatch : undefined,
          });
          // Nightly "suite-match": a line or arrow is drawn at its Opacity
          // pill's value, a shape at its Border opacity, as in Survey
          // (suite-opacity.ts).
          const drawn = shapeStroke
            ? withDrawnOpacity(shapeStroke, stroke.shapeTool!, penStyle.opacity, suiteMatch)
            : null;
          return drawn
            ? { ...stroke, points: drawn.points, shapeStroke: drawn }
            : null;
        });
        return;
      }
      if (snappedFit && pageRect.w > 0 && pageRect.h > 0) {
        const baseStyle = activeLiveStroke.kind === "highlighter"
          ? { ...HIGHLIGHTER_DEFAULT, ...highlighterStyle }
          : penStyle;
        const toPercent = (point: { x: number; y: number }) => ({
          xPct: point.x / pageRect.w, yPct: point.y / pageRect.h,
        });
        onStrokeEnd(e.pointerId, (stroke) => {
          const style = { color: baseStyle.color, widthPx: baseStyle.widthPx, lineStyle: "solid" } as const;
          const shapeStroke = "vertices" in snappedFit
            ? pathDraftStroke({
                draft: { tool: "shape-polygon", points: snappedFit.vertices.map(toPercent) },
                frame: { width: pageRect.w, height: pageRect.h },
                ...style,
              })
            : shapeDraftStroke({
                tool: ({ line: "shape-line", arrow: "shape-arrow", rect: "shape-rect", ellipse: "shape-ellipse" } as const)[snappedFit.kind],
                start: toPercent(snappedFit.start),
                end: toPercent(snappedFit.end),
                constrain: false,
                pageWidth: pageRect.w,
                pageHeight: pageRect.h,
                ...style,
              });
          if (!shapeStroke) return stroke;
          // A box turned while held keeps its turn, about its centre, as the rotate grabber saves it.
          const turned = (snappedFit.kind === "rect" || snappedFit.kind === "ellipse") && snappedFit.angle
            ? transformStroke(shapeStroke, {
                kind: "rotate",
                angleDeg: snappedFit.angle,
                cx: (snappedFit.start.x + snappedFit.end.x) / 2,
                cy: (snappedFit.start.y + snappedFit.end.y) / 2,
              }, pageRect.w, pageRect.h) ?? shapeStroke
            : shapeStroke;
          const withOpacity =
            activeLiveStroke.kind === "highlighter"
              ? { ...turned, opacity: highlighterStyle.opacity ?? HIGHLIGHTER_DEFAULT.opacity }
              : { ...turned, opacity: penStyle.opacity ?? 1 };
          return { ...stroke, points: withOpacity.points, shapeStroke: withOpacity };
        });
        return;
      }
      const lifted = eventToStrokePercent(e);
      if (lifted) addFreehandSamples(e.nativeEvent, activeLiveStroke, lifted);
      if (activeLiveStroke.penType === "pro" || activeLiveStroke.penType === "calligraphy") {
        onStrokeEnd(e.pointerId, (rawStroke) => {
          if (rawStroke.points.length === 0) return null;
          const stroke = compactLiveStroke(rawStroke, pageRect.w, pageRect.h);
          const { widthPx } = activeLiveStroke.kind === "highlighter" ? { ...HIGHLIGHTER_DEFAULT, ...highlighterStyle } : penStyle;
          const ink = variablePenInk(stroke, widthPx, pageRect.w, pageRect.h);
          return ink
            ? {
                ...stroke,
                points: ink.samples.map((p) => ({ xPct: p.x / pageRect.w, yPct: p.y / pageRect.h })),
                penWidths: roundPenFactors(ink.factors),
              }
            : stroke;
        });
        return;
      }
      // Basic pen and highlighter save the smooth curve they drew live
      // (ink-smoothing.ts), not straight runs between finger samples.
      onStrokeEnd(e.pointerId, (stroke) =>
        compactLiveStroke(
          stroke.shapeTool ? stroke : smoothLiveStroke(stroke, pageRect.w, pageRect.h),
          pageRect.w,
          pageRect.h,
        ),
      );
    },
    [
      addFreehandSamples,
      eventToStrokePercent,
      onChangeSelection,
      applyDrawPress,
      showDrawSnap,
      shapePressDrags,
      pageSizePt,
      settleDrawnSquare,
      snapPoint,
      snapsNow,
      beginTextEdit,
      commitPathDraft,
      canMutate,
      fullEraserActive,
      hitTestFullEraser,
      isNearViewport,
      partialEraserActive,
      trackPartialErase,
      clearSmartInk,
      holdToShape,
      floorId,
      highlighterStyle,
      setTextDraft,
      onTextCreate,
      pageIndex,
      pageKey,
      liveStroke,
      liveStrokeRef,
      annotations,
      onPartialErase,
      onPartialEraseRejected,
      onStrokeEnd,
      onUpdateAnnotation,
      onCopyDrop,
      groupPreview,
      transformPreview,
      transformSession,
      eventToPercent,
      pageRect,
      penStyle.color,
      penStyle.widthPx,
      penStyle.opacity,
      penStyle.lineStyle,
      penStyle.startArrowhead,
      penStyle.endArrowhead,
      penStyle.fillColor,
      penStyle.fillOpacity,
      penStyle.cloudIntensity,
      penStyle.hatch,
      hatchOn,
      suiteMatch,
      eraserNodeTap,
    ],
  );

  const handlePointerCancel = useCallback(
    (event: Pick<PointerEvent, "pointerId">) => {
      drawPressRef.current = null;
      shapePressRef.current = null;
      // A pinch or a scroll that began on a mark was never a pick.
      const pressPick = pressPickRef.current;
      pressPickRef.current = null;
      if (pressPick && pressPick.pointerId === event.pointerId) {
        const [first, ...rest] = pressPick.before;
        if (first === undefined) onClearSelection();
        else onSelectAnnotation(first);
        for (const id of rest) onChangeSelection(id, "add");
      }
      if (eraseSession.current && eraseSession.current.pointerId !== event.pointerId) return;
      eraseSession.current = null;
      showDrawSnap(null);
      clearTouchTextTap();
      textPressRef.current = null;
      setTextPreview(null);
      calloutPressRef.current = null;
      setCalloutPreview(null);
      pathPressRef.current = null;
      const beforePress = pathBeforePressRef.current;
      if (beforePress?.pointerId === event.pointerId) {
        pathBeforePressRef.current = null;
        setPathDraft(beforePress.before);
      }
      highlightDragRef.current = null;
      setHighlightPreview(null);
      fullEraseDragRef.current = null;
      setEraserTrail(null);
      setFullEraseHitIds(new Set());
      eraseDragRef.current = null;
      erasePreviewRef.current = new Map();
      partialEraseRef.current = new Map();
      partialEraseStuckRef.current = false;
      clearSmartInk();
      if (groupTransformRef.current) {
        // A cancelled group resize / turn leaves every member where it was.
        groupTransformRef.current.pdfMarks?.cancel();
        groupTransformRef.current = null;
        setGroupPreview(null);
      }
      setTransformSession(null);
      setTransformPreview(null);
      setSnapGuides(null);
      setCopyDrag(false);
      snapRef.current = null;
      setShapeConstrain(false);
      if (liveStrokeRef.current?.pageKey === pageKey || liveStroke) {
        onStrokeCancel(event.pointerId);
      }
    },
    [
      showDrawSnap,
      clearSmartInk,
      clearTouchTextTap,
      liveStroke,
      liveStrokeRef,
      onChangeSelection,
      onClearSelection,
      onSelectAnnotation,
      onStrokeCancel,
      pageKey,
      setPathDraft,
    ],
  );

  // Escape throws away what the held pointer is drawing, as in Survey. A
  // shape or text tool stays armed; a pen or highlighter goes on to Pan by
  // the viewer's own Escape.
  useEffect(() => {
    if (!canMutate) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const live = liveStrokeRef.current?.pageKey === pageKey ? liveStrokeRef.current : null;
      const press = live ?? textPressRef.current ?? calloutPressRef.current ?? highlightDragRef.current;
      if (!press) return;
      const inkTool = live ? !live.shapeTool : Boolean(highlightDragRef.current);
      handlePointerCancel({ pointerId: press.pointerId });
      if (inkTool) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [canMutate, handlePointerCancel, liveStrokeRef, pageKey]);

  // Live-stroke style — pulled per-tool so the in-progress path looks like
  // the committed style.
  const liveStyle =
    liveStroke?.kind === "highlighter"
      ? { ...HIGHLIGHTER_DEFAULT, ...highlighterStyle }
      : { ...PEN_DEFAULT, ...penStyle };
  const liveShapeStroke =
    liveStroke?.shapeTool && liveStroke.points[0]
      ? shapeDraftStroke({
          tool: drawnShapeKindTool(liveStroke.shapeTool),
          start: liveStroke.points[0],
          end: liveStroke.points[liveStroke.points.length - 1]!,
          constrain: shapeConstrain,
          lineInside: true,
          pageWidth: pageRect.w,
          pageHeight: pageRect.h,
          color: penStyle.color,
          widthPx: penStyle.widthPx,
          lineStyle: penStyle.lineStyle ?? "solid",
          startArrowhead: penStyle.startArrowhead,
          endArrowhead: penStyle.endArrowhead,
          fillColor: penStyle.fillColor,
          fillOpacity: penStyle.fillOpacity,
          cloudIntensity: penStyle.cloudIntensity,
          hatch: hatchOn ? penStyle.hatch : undefined,
        })
      : null;
  const playingAudio = useSyncExternalStore(subscribePlayingAudioNote, getPlayingAudioNote, () => null);
  const selectedAnnotation = annotations.find((annotation) =>
    selectedAnnotationIds.has(annotation.id),
  );
  const rawSelectedStroke =
    selectedAnnotation && transformPreview && isSameMark(transformPreview.annotationId, selectedAnnotation.id)
      ? transformPreview.stroke
      : selectedAnnotation?.stroke;
  const selectedStroke = rawSelectedStroke
    ? (withFittedTextBoxHeight(
        rawSelectedStroke as CanonicalAnnotationStroke,
        pageRect.w,
        pageRect.h,
      ) as AnnotationStroke)
    : undefined;
  const [boxEdit, setBoxEdit] = useState<string | null>(null);
  const editingBox = isSameMark(selectedAnnotation?.id, boxEdit) && isSelectTool;
  // A double-click types in a text box or callout, adds a corner on a side of
  // the picked shape, and puts a resize box round a line.
  const openMarkByDoubleClick = (annotation: AnnotationRecord, event: ReactMouseEvent) => {
    const pointerType = (event.nativeEvent as PointerEvent).pointerType || "mouse";
    const { stroke } = annotation;
    if (!showsPick || !canTransformMark(annotation.id)) return;
    if (stroke.text) {
      const before = pickedBeforePressRef.current;
      const wasPicked = before.length < 2 || before[0]!.has(annotation.id);
      if (doubleClickEditsText(activeTool, wasPicked, pointerType)) beginTextEdit(annotation, { x: event.clientX, y: event.clientY });
    } else if (stroke.link && walkthroughId && isTextLink(stroke)) {
      linkRequests.send({ walkthroughId, kind: "follow", link: stroke.link });
    } else if (addCornerAt(annotation.id, event)) {
      return;
    } else if (
      isSelectTool &&
      !stroke.locked &&
      (stroke.counter || editableLine(stroke, pageRect.w, pageRect.h) || editablePoly(stroke, pageRect.w, pageRect.h))
    ) {
      onSelectAnnotation(annotation.id);
      setBoxEdit(annotation.id);
    }
  };
  useEffect(() => {
    if (!boxEdit) return;
    if (!editingBox) {
      const frame = requestAnimationFrame(() => setBoxEdit(null));
      return () => cancelAnimationFrame(frame);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !shouldIgnoreViewerHotkeyTarget(event.target)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        setBoxEdit(null);
      }
    }
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [boxEdit, editingBox]);
  const selectedLine = !editingBox && selectedStroke && editableLine(selectedStroke, pageRect.w, pageRect.h);
  // What the frame goes round: a double-clicked pin's own turned box.
  const framedStroke =
    editingBox && selectedStroke?.counter
      ? counterBoxStroke(selectedStroke, { width: pageRect.w, height: pageRect.h })
      : selectedStroke;
  const pinDotOnly = Boolean(selectedStroke?.counter) && !editingBox;
  const selectedBBox = framedStroke
    ? selectionBBox(
        framedStroke,
        pageRect.w,
        pageRect.h,
        visualScreenToLocalScale,
        suiteMatch
          ? { halfWidth: !suiteSelectionFrame(framedStroke as CanonicalAnnotationStroke).edgeOnly }
          : undefined,
      )
      : null;

  const commitTextDraft = useCallback(() => {
    const draft = textDraftRef.current;
    if (!draft) return;
    setTextDraft(null);
    const value = draft.value.trim();
    const width = pageRect.w || svgRef.current?.clientWidth || 0;
    const height = pageRect.h || svgRef.current?.clientHeight || 0;
    if (!value || width <= 0 || height <= 0) {
      return;
    }
    const sized = huggedTextBoxSizePx({
      pageWidth: width,
      pageHeight: height,
      fontSizePx: textStyle.widthPx,
      value,
      kind: draft.kind,
      format: textStyle.textFormat,
      widthPx: draft.widthPx,
      heightPx: draft.heightPx,
      keepSize: draft.keepSize,
    });
    const points = boxRing(draft.xPct * width, draft.yPct * height, sized.width, sized.height, width, height);
    const boxStroke: CanonicalAnnotationStroke = {
      points,
      geometry: { type: "centerline", segments: [points] },
      color: textStyle.color,
      opacity: textStyle.opacity,
      widthPx: 1,
      text: {
        kind: draft.kind,
        value,
        fontSizePx: textStyle.widthPx,
        ...(textStyle.textFormat ? { format: textStyle.textFormat } : {}),
      },
    };
    const shapeStroke =
      draft.kind === "callout" && draft.tip
        ? withNewCalloutLeader(boxStroke, draft.tip, width, height)
        : boxStroke;
    onTextCreate({
      pageKey,
      floorId,
      pageIndex,
      kind: "pen",
      points,
      pointerId: -1,
      shapeStroke: shapeStroke as LiveStroke["shapeStroke"],
    });
  }, [floorId, onTextCreate, pageIndex, pageKey, pageRect.h, pageRect.w, setTextDraft, textStyle]);
  useEffect(() => {
    commitTextDraftRef.current = commitTextDraft;
  }, [commitTextDraft]);
  const textDraftId = textDraft?.id ?? null;
  useEffect(() => {
    if (textDraftId === null) return;
    textDraftInputRef.current?.focus({ preventScroll: true });
  }, [textDraftId]);
  // While a text box is open for typing, keep it above the phone's keyboard:
  // the plan scrolls up as the keyboard rises and as the box grows.
  const textTypingOpen = textDraftId !== null || textEditAnnotationId !== null;
  useEffect(() => {
    if (!textTypingOpen) return;
    const vv = window.visualViewport;
    const reveal = () => {
      const field = textEditInputRef.current ?? textDraftInputRef.current;
      if (field && document.activeElement === field) revealAboveKeyboard(field);
    };
    vv?.addEventListener("resize", reveal);
    window.addEventListener(PHONE_KEYBOARD_INSET_EVENT, reveal);
    document.addEventListener("input", reveal, true);
    const settle = window.setTimeout(reveal, 600);
    return () => {
      vv?.removeEventListener("resize", reveal);
      window.removeEventListener(PHONE_KEYBOARD_INSET_EVENT, reveal);
      document.removeEventListener("input", reveal, true);
      window.clearTimeout(settle);
      releaseKeyboardRoom();
    };
  }, [textTypingOpen]);
  useEffect(() => {
    if (textDraftId === null) return;
    const onOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target) return;
      if (textDraftBoxRef.current?.contains(target)) return;
      // Same-page clicks are handled by handlePointerDown so they commit
      // without opening a second empty box on the same press (#486).
      if (svgRef.current?.contains(target)) return;
      // Keep the draft open while adjusting font/color settings in the subrow.
      if (target.closest(TEXT_STYLE_CONTROLS)) return;
      endUnlessPinch(event, () => commitTextDraftRef.current());
    };
    window.addEventListener("pointerdown", onOutsidePointerDown, true);
    return () => window.removeEventListener("pointerdown", onOutsidePointerDown, true);
  }, [textDraftId]);
  useEffect(() => {
    if (activeTool === "text" || activeTool === "callout") return;
    if (textDraftRef.current) commitTextDraftRef.current();
  }, [activeTool]);
  // A press on a style control takes the focus out of the box (in Safari with
  // no new focus to see), so the press itself says why it was lost.
  const stylingTextRef = useRef(false);
  useEffect(() => {
    if (!textTypingOpen) return;
    const field = () => textEditInputRef.current ?? textDraftInputRef.current;
    const onPress = (event: PointerEvent) => {
      stylingTextRef.current = event.target instanceof Element && event.target.closest(TEXT_STYLE_CONTROLS) !== null;
    };
    let timers: number[] = [];
    const backToTyping = () => {
      const active = document.activeElement;
      if (document.querySelector(`[data-tool-dock-popover], ${TEXT_STYLE_SHEET}:not([hidden], [inert])`) || active?.matches("input, select, textarea")) return;
      field()?.focus({ preventScroll: true });
    };
    const onClick = () => {
      if (!stylingTextRef.current) return;
      // Again once a menu has had time to close.
      timers = [0, 160].map((delay) => window.setTimeout(backToTyping, delay));
    };
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("click", onClick, true);
      timers.forEach((timer) => window.clearTimeout(timer));
      stylingTextRef.current = false;
    };
  }, [textTypingOpen]);
  const leftForStyling = (event: ReactFocusEvent) =>
    stylingTextRef.current || Boolean(event.relatedTarget?.closest(TEXT_STYLE_CONTROLS));
  const commitTextEdit = useCallback(() => {
    const activeEdit = textEditRef.current;
    if (!activeEdit) return;
    const editTextarea = textEditInputRef.current;
    const editOverflowHeightPx =
      editTextarea && editTextarea.scrollHeight > editTextarea.clientHeight
        ? editTextarea.scrollHeight + 4
        : 0;
    setTextEdit(null);
    const annotation = annotations.find((candidate) => isSameMark(candidate.id, activeEdit.annotationId));
    const saved = annotation?.stroke as CanonicalAnnotationStroke | undefined;
    const stroke = saved && withStampFormat(saved, stampBoxPx(saved, pageRect.w, pageRect.h));
    const value = activeEdit.value.trim();
    if (!annotation || !stroke?.text) return;
    // Every word taken out: the box goes (one undo brings it back), as
    // clearing a box and saving must never bring the old words back.
    if (!value) {
      onMarkCommand("delete", [annotation]);
      return;
    }
    if (pageRect.w <= 0 || pageRect.h <= 0) return;
    const ring = stroke.geometry?.type === "centerline" ? stroke.geometry.segments[0] : null;
    if (!ring || ring.length !== 5) return;
    // Grow the box downward if the stored height is shorter than needed for the
    // wrapped lines — including when re-committing a pre-#507 box with unchanged text.
    const fitted =
      (readTextboxAutoFit() ? withHuggedTextBox(stroke, value, pageRect.w, pageRect.h) : null) ??
      withFittedTextBoxHeight(stroke, pageRect.w, pageRect.h, { value, extraMinHeightPx: editOverflowHeightPx });
    const textChanged = value !== stroke.text.value;
    const heightHealed = JSON.stringify(fitted.points) !== JSON.stringify(stroke.points);
    if (!textChanged && !heightHealed) return;
    const next: CanonicalAnnotationStroke = textChanged
      ? { ...fitted, text: { ...fitted.text!, value } }
      : fitted;
    onUpdateAnnotation(annotation, next as AnnotationStroke);
  }, [annotations, onMarkCommand, onUpdateAnnotation, pageRect.h, pageRect.w, setTextEdit]);
  useEffect(() => {
    commitTextEditRef.current = commitTextEdit;
  }, [commitTextEdit]);
  // Commit on any outside press (matching textDraft) so tapping blank plan space
  // still saves and closes even when touch navigation or marquee prevents blur.
  useEffect(() => {
    if (!textEditAnnotationId) return;
    const onOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target) return;
      if (textEditInputRef.current?.contains(target)) return;
      if (target.closest(TEXT_STYLE_CONTROLS)) return;
      closingTextPressRef.current = event;
      endUnlessPinch(event, () => commitTextEditRef.current());
    };
    window.addEventListener("pointerdown", onOutsidePointerDown, true);
    return () => window.removeEventListener("pointerdown", onOutsidePointerDown, true);
  }, [textEditAnnotationId]);
  // A phone ends an app in the background with no word at all: going behind is
  // the last it hears, so the words are saved then (KAL-1018). On window, first:
  // the savers listen for the same event on the document. A computer keeps the
  // page, and keeps typing.
  useEffect(() => {
    if (!textTypingOpen) return;
    const onBehind = () => {
      if (document.visibilityState !== "hidden" || !isCoarse()) return;
      if (textDraftRef.current) commitTextDraftRef.current();
      commitTextEditRef.current();
    };
    window.addEventListener("visibilitychange", onBehind, true);
    return () => window.removeEventListener("visibilitychange", onBehind, true);
  }, [textTypingOpen]);
  // Voice control, VoiceOver and switches click with no press before it (detail
  // 0), so neither box above closed: Undo then took the box away, new words and
  // all. The words are saved first, and the click does its work after (KAL-1048).
  useEffect(() => {
    if (!textTypingOpen) return;
    const onPresslessClick = (event: MouseEvent) => {
      if (event.detail !== 0 || !(event.target instanceof Element)) return;
      const { target } = event;
      if (textEditInputRef.current?.contains(target) || textDraftBoxRef.current?.contains(target)) return;
      if (target.closest(TEXT_STYLE_CONTROLS)) return;
      if (textDraftRef.current) commitTextDraftRef.current();
      commitTextEditRef.current();
    };
    window.addEventListener("click", onPresslessClick, true);
    return () => window.removeEventListener("click", onPresslessClick, true);
  }, [textTypingOpen]);

  const savedEdited = textEdit
    ? annotations.find((candidate) => candidate.id === textEditAnnotationId) ?? null
    : null;
  const editedAnnotation = savedEdited && {
    ...savedEdited,
    stroke: withStampFormat(savedEdited.stroke, stampBoxPx(savedEdited.stroke, pageRect.w, pageRect.h)),
  };
  // As tall as the words typed so far, so the border and a callout's line go
  // along with them as they will be saved.
  const fittedEditedStroke = editedAnnotation
    ? withFittedTextBoxHeight(
        editedAnnotation.stroke as CanonicalAnnotationStroke,
        pageRect.w,
        pageRect.h,
        { value: textEdit?.value },
      )
    : null;
  const editedRing =
    fittedEditedStroke?.geometry?.type === "centerline"
      ? fittedEditedStroke.geometry.segments[0] ?? null
      : null;
  const editFrame =
    editedRing && fittedEditedStroke?.rotationDeg
      ? textBoxRingFrame(editedRing, pageRect.w, pageRect.h)
      : null;
  const editRing = editedRing && !editFrame ? textBoxRingFrame(editedRing, pageRect.w, pageRect.h) : editFrame;
  const onPage = pageRect.w > 0 && pageRect.h > 0;
  const draftSize = textDraft && onPage
    ? newTextBoxSizePx({
        pageWidth: pageRect.w,
        pageHeight: pageRect.h,
        fontSizePx: textStyle.widthPx,
        value: textDraft.value,
        kind: textDraft.kind,
        format: textStyle.textFormat,
        widthPx: textDraft.widthPx,
        heightPx: textDraft.heightPx,
        keepSize: textDraft.keepSize,
      })
    : null;
  /** The open new box, kept on the page as it grows. */
  const draftBox = textDraft && draftSize
    ? {
        x: Math.max(0, Math.min(textDraft.xPct * pageRect.w, pageRect.w - draftSize.width)),
        y: Math.max(0, Math.min(textDraft.yPct * pageRect.h, pageRect.h - draftSize.height)),
        w: draftSize.width,
        h: draftSize.height,
      }
    : null;
  const draftFrame = textDraft ? textBoxFrame(textDraft.kind, textStyle.color, textStyle.textFormat) : null;
  const typedBox = draftBox ?? (textEdit && editRing && onPage ? editRing : null);
  const typedText = textDraft
    ? { kind: textDraft.kind, value: textDraft.value, fontSizePx: textStyle.widthPx, format: textStyle.textFormat }
    : textEdit && editedAnnotation?.stroke.text
      ? { ...editedAnnotation.stroke.text, value: textEdit.value }
      : null;
  const typedLeader = textDraft?.tip && draftBox
    ? newCalloutLeaderPx(textDraft.tip, draftBox, pageRect)
    : textEdit && editedAnnotation
      ? savedCalloutLeaderPx(fittedEditedStroke ?? editedAnnotation.stroke, pageRect)
      : [];
  // "Edit text" in the picked mark's settings.
  useEffect(() => {
    if (!selectedAnnotation) return;
    return addWalkthroughEventListener("walkthrough.stroke.text.edit.requested", ({ detail }) => {
      if (detail.walkthroughId === walkthroughId) beginTextEdit(selectedAnnotation);
    });
  }, [beginTextEdit, selectedAnnotation, walkthroughId]);
  const selectedLocked = Boolean(selectedStroke?.locked);
  const canEditSelected = canSelect;
  const selectedTip =
    selectedStroke && !textEdit && !selectedLocked
      ? calloutTip(selectedStroke as CanonicalAnnotationStroke)
      : null;

  const selectedKnee = selectedTip && selectedStroke ? calloutKnee(selectedStroke) : null;

  // One saved polygon or polyline: edit its corners instead of a box.
  const selectedPoly: EditablePoly | null =
    !editingBox && selectedAnnotation && selectedStroke && pickedInAll === 1 && !selectedStroke.locked
      ? editablePoly(selectedStroke, pageRect.w, pageRect.h)
      : null;
  const selectedPolyId = selectedPoly ? selectedAnnotation!.id : null;

  const savePoly = useCallback(
    (annotationId: string, change: (poly: EditablePoly) => EditablePoly | null) => {
      const annotation = annotations.find((candidate) => isSameMark(candidate.id, annotationId));
      if (!annotation || !canTransformMark(annotation.id)) return null;
      const poly = editablePoly(annotation.stroke, pageRect.w, pageRect.h);
      const changed = poly && change(poly);
      const next = changed && strokeWithPoly(annotation.stroke, changed, pageRect.w, pageRect.h);
      if (next) onUpdateAnnotation(annotation, next);
      return next ? changed : null;
    },
    [annotations, canTransformMark, onUpdateAnnotation, pageRect.h, pageRect.w],
  );
  const vertexPick = useVertexPick(selectedPolyId, savePoly);
  const {
    focused: focusedVertexLive,
    menu: vertexMenuLive,
    setFocused: setFocusedVertex,
    setMenu: setVertexMenu,
    deleteVertex,
    addVertex,
  } = vertexPick;
  /** The spot on a side of the one picked polygon or polyline under the pointer. */
  const pickedSideAt = (point: { clientX: number; clientY: number }): PolySideSpot | null => {
    const at = selectedPoly && clientToPercent(point.clientX, point.clientY);
    return at
      ? nearestPolySide(selectedPoly, { x: at.xPct * pageRect.w, y: at.yPct * pageRect.h }, POLY_SIDE_REACH_PX * handleScale)
      : null;
  };
  // A finger holds the side instead (Survey).
  const addCornerAt = (annotationId: string, event: ReactMouseEvent) => {
    if ((event.nativeEvent as PointerEvent).pointerType === "touch" || annotationId !== selectedPolyId) return false;
    const spot = pickedSideAt(event);
    if (spot) addVertex(annotationId, spot);
    return spot !== null;
  };
  const openSideMenu = (point: { x: number; y: number; touch: boolean }) => {
    const spot = pickedSideAt({ clientX: point.x, clientY: point.y });
    if (!spot || !selectedPolyId) return false;
    setCanvasMenu(null);
    setVertexMenu({ annotationId: selectedPolyId, spot, ...point });
    return true;
  };
  const openSideMenuRef = useRef(openSideMenu);
  useEffect(() => {
    openSideMenuRef.current = openSideMenu;
  });

  const clientToPagePoint = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const local = clientPointInSvg(svg, clientX, clientY);
    const width = svg.clientWidth;
    const height = svg.clientHeight;
    if (!local || width <= 0 || height <= 0) return null;
    return {
      xPct: Math.max(0, Math.min(1, local.x / width)),
      yPct: Math.max(0, Math.min(1, local.y / height)),
    };
  }, []);
  const openCanvasMenu = useCallback(
    (point: { x: number; y: number; touch: boolean }, annotationId: string | null) => {
      // A press on one of the picked marks keeps the others picked. Under Pan a
      // right click opens the mark's menu and leaves the pick alone (Survey).
      if (annotationId && !selectedAnnotationIds.has(annotationId) && (point.touch || !isPanTool)) onSelectAnnotation(annotationId);
      // Under Select a press on bare page lets go of the pick, as a click does.
      if (!annotationId && isSelectTool) onClearSelection();
      setVertexMenu(null);
      setCanvasMenu({
        ...point,
        annotationId,
        at: clientToPagePoint(point.x, point.y),
      });
    },
    [clientToPagePoint, isPanTool, isSelectTool, onClearSelection, onSelectAnnotation, selectedAnnotationIds, setVertexMenu],
  );
  // iPad Safari sends no contextmenu for a held finger: a still hold opens
  // the same menu (Survey's long press on a mark or the page).
  const pressedMarkRef = useRef<string | null>(null);
  const markLongPress = useTouchLongPress(
    useCallback(
      (press: LongPress) => {
        // The hold is a menu, not the start of a move.
        clearTouchTextTap();
        cancelAreaSelect(svgRef.current);
        setTransformSession(null);
        setTransformPreview(null);
        if (openSideMenuRef.current({ x: press.x, y: press.y, touch: true })) return;
        openCanvasMenu({ x: press.x, y: press.y, touch: true }, pressedMarkRef.current);
      },
      [clearTouchTextTap, openCanvasMenu],
    ),
  );
  // Pan opens the same menus, by a right click or a held finger (Survey).
  // A right click opens them whichever tool is on (Survey); a held finger only
  // under Select and Pan, since it draws under the others.
  const canvasMenuEnabled = canMutate && isNearViewport;
  const holdOpensMenu = isSelectTool || isPanTool;
  const selectedIdRef = useRef<string | null>(null);
  useEffect(() => {
    selectedIdRef.current = selectedAnnotation?.id ?? null;
  });
  const {
    onPointerDown: armMarkLongPress,
    cancelForNativeMenu: cancelMarkLongPress,
    consumeClick: consumeMarkLongPressClick,
  } = markLongPress;
  // Touch and pen use a wider target than the mouse SVG. Resolve their press
  // before a background/pan handler can claim it.
  useEffect(() => {
    const page = svgRef.current?.parentElement;
    if (!page || !canSelect || !showsPick || isTextSelectMode || !shouldPaintAnnotations) return;
    // A press handed on to the selection box is captured there, so its lift
    // never reaches the drawing: a double-tap on text needs it.
    let handedPressId: number | null = null;
    const lifted = (event: PointerEvent) => {
      if (event.pointerId !== handedPressId) return;
      handedPressId = null;
      if (!svgRef.current?.contains(event.target as Node)) {
        handlePointerUp(event as unknown as ReactPointerEvent<SVGSVGElement>);
      }
    };
    const press = (event: PointerEvent) => {
      if ((event.pointerType !== "touch" && event.pointerType !== "pen") ||
          event.button !== 0 || event.isPrimary === false || typeof Path2D === "undefined") return;
      const target = event.target as Element | null;
      if (target?.closest("[data-pin-id], [data-selection-handle], [data-box-move-grip], [data-poly-vertex], [data-add-vertex], [data-pdf-imported-annotation-id], button, input, textarea, select, a, [contenteditable]")) return;
      const id = pickMarkAtClientPoint(event.clientX, event.clientY, event.pointerType);
      const annotation = hitCandidates.find((candidate) => candidate.id === id);
      if (!annotation) return;
      // Under a drawing tool only the pick itself is grabbed.
      if (!isSelectTool && !selectedAnnotationIds.has(annotation.id)) return;
      handedPressId = event.pointerId;
      if (!canTransformMark(annotation.id)) {
        event.preventDefault();
        event.stopPropagation();
        onSelectAnnotation(annotation.id);
        return;
      }
      pressedMarkRef.current = annotation.id;
      armMarkLongPress(event);
      beginTransform(event, annotation, "move");
    };
    // That press can land beside the mark's own path, so its cancel (a pinch,
    // edit-cancel-on-pinch.ts) may never cross the drawing.
    const cancelled = (event: PointerEvent) =>
      handlePointerCancel(event);
    page.addEventListener("pointerdown", press, true);
    page.addEventListener("pointercancel", cancelled);
    page.addEventListener("pointerup", lifted);
    return () => {
      page.removeEventListener("pointerup", lifted);
      page.removeEventListener("pointerdown", press, true);
      page.removeEventListener("pointercancel", cancelled);
    };
  }, [armMarkLongPress, handlePointerCancel, handlePointerUp, beginTransform, canTransformMark, canSelect,
    hitCandidates, pickMarkAtClientPoint, isSelectTool, isTextSelectMode, onSelectAnnotation,
    selectedAnnotationIds, shouldPaintAnnotations, showsPick]);
  useEffect(() => {
    const page = svgRef.current?.parentElement;
    if (!page || !canvasMenuEnabled) return;
    // Pins, handles, editors and marks keep their own presses.
    const own =
      "[data-pin-id], [data-stroke-hit-segment], [data-selection-handle], [data-box-move-grip], [data-poly-vertex], [data-add-vertex], input, textarea, select, button, a, [contenteditable='true'], [role='menu']";
    const isOwn = (target: EventTarget | null) =>
      Boolean((target as Element | null)?.closest?.(own));
    const pickedMark = () => selectedIdRef.current ?? [...pickedNowRef.current][0] ?? null;
    // Anywhere inside the frame of the pick, one mark or several, is the pick.
    const pickedMarkAt = (x: number, y: number) => {
      const frame = (groupFrameRef.current ?? selectionFrameRef.current)?.getBoundingClientRect();
      if (!frame || frame.width <= 0 || frame.height <= 0) return null;
      return x >= frame.left && x <= frame.right && y >= frame.top && y <= frame.bottom ? pickedMark() : null;
    };
    const nearHandle = (x: number, y: number) =>
      [...page.querySelectorAll("[data-selection-handle]")].some((handle) => {
        const box = handle.getBoundingClientRect();
        return box.width > 0 &&
          x >= box.left - HANDLE_MENU_REACH_PX && x <= box.right + HANDLE_MENU_REACH_PX &&
          y >= box.top - HANDLE_MENU_REACH_PX && y <= box.bottom + HANDLE_MENU_REACH_PX;
      });
    const onContextMenu = (event: MouseEvent) => {
      if (pathDraftRef.current) return;
      // On a tablet the page view holds back the browser's menu before the press
      // gets here. A mouse or a trackpad there still gets this one.
      if (event.defaultPrevented && longPressMayArm((event as PointerEvent).pointerType)) return;
      // The picked mark's own handles (box corners, side "+") give its menu.
      // A grabber is hard to hit square on, so a near miss counts (Survey).
      const onHandle = Boolean((event.target as Element | null)?.closest?.(
        "[data-add-vertex], [data-selection-handle], [data-box-move-grip]",
      )) || nearHandle(event.clientX, event.clientY);
      if (!onHandle && isOwn(event.target)) return;
      if (isBrowserFingerPress(event)) {
        event.preventDefault();
        return;
      }
      // Picked PDF words keep the browser's menu (Copy).
      const picked = window.getSelection?.();
      if (picked && !picked.isCollapsed) return;
      event.preventDefault();
      cancelMarkLongPress();
      const pointerType = (event as PointerEvent).pointerType;
      const touch = pointerType === "touch" || pointerType === "pen";
      // A held finger on a side of the picked shape offers a point there; a mouse gets the mark's menu.
      if (touch && !onHandle && openSideMenuRef.current({ x: event.clientX, y: event.clientY, touch })) return;
      const markUnderId =
        !onHandle && (isTextSelectMode || !isSelectTool)
          ? pickMarkAtClientPoint(event.clientX, event.clientY, pointerType || "mouse")
          : null;
      openCanvasMenu(
        {
          x: event.clientX,
          y: event.clientY,
          touch,
        },
        markUnderId ?? (onHandle ? pickedMark() : pickedMarkAt(event.clientX, event.clientY)),
      );
    };
    const onPointerDown = (event: PointerEvent) => {
      if (isOwn(event.target)) return;
      pressedMarkRef.current =
        (isPanTool ? pickMarkAtClientPoint(event.clientX, event.clientY, event.pointerType) : null) ??
        pickedMarkAt(event.clientX, event.clientY);
      armMarkLongPress(event);
    };
    // The lift that ends a hold must not also clear the selection or place
    // anything.
    const onClick = (event: MouseEvent) => {
      if (!consumeMarkLongPressClick()) return;
      event.preventDefault();
      event.stopPropagation();
    };
    page.addEventListener("contextmenu", onContextMenu);
    // The page view keeps a Pan press for itself, so it is read on the way down.
    if (holdOpensMenu) page.addEventListener("pointerdown", onPointerDown, isPanTool);
    page.addEventListener("click", onClick, true);
    return () => {
      page.removeEventListener("contextmenu", onContextMenu);
      page.removeEventListener("pointerdown", onPointerDown, isPanTool);
      page.removeEventListener("click", onClick, true);
    };
  }, [
    armMarkLongPress,
    cancelMarkLongPress,
    canvasMenuEnabled,
    consumeMarkLongPressClick,
    holdOpensMenu,
    pickMarkAtClientPoint,
    isPanTool,
    isSelectTool,
    isTextSelectMode,
    openCanvasMenu,
  ]);
  const menuAnnotation = canvasMenu?.annotationId
    ? annotations.find((annotation) => isSameMark(annotation.id, canvasMenu.annotationId)) ?? null
    : null;
  // A press on one of several picked marks acts on all of them.
  const menuTargets = useMemo(() => {
    if (!menuAnnotation) return [];
    if (!selectedAnnotationIds.has(menuAnnotation.id) || selectedAnnotationIds.size < 2) {
      return [menuAnnotation];
    }
    return annotations.filter((annotation) => selectedAnnotationIds.has(annotation.id));
  }, [annotations, menuAnnotation, selectedAnnotationIds]);
  const sameDocument = importedPastePage && importedPastePage.slice(0, importedPastePage.lastIndexOf(":")) === pageKey.slice(0, pageKey.lastIndexOf(":"));
  const hasImportedClipboard = !!sameDocument && (isSelectTool || isPanTool);
  const importedPasteHint = !importedPastePage || hasImportedClipboard ? undefined :
    !sameDocument ? IMPORTED_PASTE_HINT : "Choose Select to paste this shape.";
  const [copiedFormatVersion, setCopiedFormatVersion] = useState(0);
  const layersEnabled = useWebFeatureOn("layers");
  const layerSnapshot = useLayers(walkthroughId, layersEnabled);
  const pasteAtMenu = useCallback(() => {
    if (!canvasMenu) return;
    if (hasImportedClipboard) {
      dispatchWalkthroughEvent("walkthrough.pdfAnnotations.paste.requested", { walkthroughId, pageKey, at: canvasMenu.at });
    } else {
      onMarkCommand("paste", [], { pageKey, at: canvasMenu.at });
    }
  }, [canvasMenu, hasImportedClipboard, onMarkCommand, pageKey, walkthroughId]);
  const canvasMenuQuickActions = useMemo((): CanvasMenuAction[] | undefined => {
    if (!canvasMenu?.annotationId || !menuAnnotation) return undefined;
    const copyable = menuTargets.some((annotation) => markCanCopy(annotation.stroke));
    const allLocked = menuTargets.every((annotation) => annotation.stroke.locked);
    return quickEditActions({
      duplicate: { disabled: !copyable, run: () => onMarkCommand("duplicate", menuTargets) },
      cut: { disabled: !copyable || allLocked, run: () => onMarkCommand("cut", menuTargets) },
      copy: { disabled: !copyable, run: () => onMarkCommand("copy", menuTargets) },
      paste: { disabled: !hasCopiedMark && !hasImportedClipboard, run: pasteAtMenu },
      remove: { disabled: allLocked, run: () => onMarkCommand("delete", menuTargets) },
    });
  }, [
    canvasMenu,
    hasCopiedMark,
    hasImportedClipboard,
    menuAnnotation,
    menuTargets,
    onMarkCommand,
    pasteAtMenu,
  ]);
  const canvasMenuItems = useMemo((): CanvasMenuItem[] => {
    if (!canvasMenu) return [];
    if (canvasMenu.annotationId) {
      if (!menuAnnotation) return [];
      const single = menuTargets.length === 1;
      // The bar over the pick holds Comment; a mark on the PDF's own words has no bar.
      const comment = single && menuAnnotation.stroke.textMarkup ? openMarkComment(menuAnnotation) : undefined;
      const anyUnlocked = menuTargets.some((annotation) => !annotation.stroke.locked);
      const allLocked = !anyUnlocked;
      const canCopyFmt = single && !menuAnnotation.stroke.image && !menuAnnotation.stroke.counter && !menuAnnotation.stroke.textMarkup;
      const hasFormat = copiedMarkFormatClipboard !== null && copiedFormatVersion >= 0;
      const layerList = layersEnabled ? layerSnapshot.layers.layers : [];
      const targetLayerIds = new Set(
        menuTargets.map((annotation) => resolveLayerId(annotation.stroke, layerSnapshot.layers)),
      );
      // One row pressed is one Undo, however many marks it changed.
      const saveTogether = (changes: { annotation: AnnotationRecord; stroke: AnnotationStroke }[]) => {
        if (changes.length === 1) onUpdateAnnotation(changes[0].annotation, changes[0].stroke);
        else if (changes.length > 1) void onPartialErase(changes, null);
      };
      const moveToLayerItems: CanvasMenuItem[] =
        layerList.length >= 2
          ? [
              {
                label: "Move to layer",
                icon: "layers",
                disabled: allLocked,
                submenu: layerList.map((layer) => ({
                  label: layer.visible ? layer.name : `${layer.name} (hidden)`,
                  disabled: allLocked || (targetLayerIds.size === 1 && targetLayerIds.has(layer.id)),
                  onSelect: () => {
                    saveTogether(
                      menuTargets
                        .filter(({ stroke }) => !stroke.locked && resolveLayerId(stroke, layerSnapshot.layers) !== layer.id)
                        .map((annotation) => ({ annotation, stroke: { ...annotation.stroke, layerId: layer.id } })),
                    );
                  },
                })),
              },
            ]
          : [];
      const copies = menuTargets.filter((annotation) => markCanCopy(annotation.stroke));
      const flips = menuTargets.some((annotation) => canFlipMark(annotation.stroke));
      const pickForPanel = () => {
        if (!selectedAnnotationIds.has(menuAnnotation.id)) onSelectAnnotation(menuAnnotation.id);
      };
      // Survey's order and words (its hooks/useAnnotationContextMenu.jsx), with
      // no rules between the rows.
      return [
        {
          label: "Copy format",
          icon: "copyFormat",
          disabled: !canCopyFmt,
          onSelect: () => {
            const s = menuAnnotation.stroke;
            copiedMarkFormatClipboard = {
              color: s.color,
              opacity: s.opacity,
              widthPx: s.widthPx,
              lineStyle: s.lineStyle,
              fillColor: s.shape?.fillColor,
              fillOpacity: s.shape?.fillOpacity,
            };
            setCopiedFormatVersion((v) => v + 1);
          },
        },
        {
          label: "Paste format",
          icon: "pasteFormat",
          disabled: !hasFormat || allLocked,
          onSelect: () => {
            const fmt = copiedMarkFormatClipboard;
            if (!fmt) return;
            const pageSize = getMarkupPageSize(pageKey);
            const changes: Parameters<typeof saveTogether>[0] = [];
            for (const annotation of menuTargets) {
              if (annotation.stroke.locked || annotation.stroke.image || annotation.stroke.counter || annotation.stroke.textMarkup) continue;
              const restyled = restyledStroke(
                {
                  ...annotation.stroke,
                  color: fmt.color,
                  opacity: fmt.opacity,
                  widthPx: fmt.widthPx,
                },
                {
                  ...(fmt.lineStyle ? { lineStyle: fmt.lineStyle } : {}),
                  ...(fmt.fillColor !== undefined ? { fillColor: fmt.fillColor } : {}),
                  ...(fmt.fillOpacity !== undefined ? { fillOpacity: fmt.fillOpacity } : {}),
                },
                pageSize,
              );
              changes.push({ annotation, stroke: restyled });
            }
            saveTogether(changes);
          },
        },
        {
          label: "Save to library",
          icon: "library",
          onSelect: () => {
            const payload = savedMarks(menuTargets, getMarkupPageSize(pageKey) ?? { width: 612, height: 792 });
            if (payload) setLibrarySave(payload);
          },
        },
        ...(pagesShown > 1 && copies.length > 0
          ? [{ label: "Apply to pages…", icon: "pages" as const, onSelect: () => setApplyMarks(copies) }]
          : []),
        {
          label: "Flip",
          icon: "flipHorizontal",
          disabled: !flips,
          submenu: [
            { label: "Horizontal", disabled: !flips, onSelect: () => onMarkCommand("flip-horizontal", menuTargets) },
            { label: "Vertical", disabled: !flips, onSelect: () => onMarkCommand("flip-vertical", menuTargets) },
          ],
        },
        ...moveToLayerItems,
        ...(single && isEditableTextAnnotation(menuAnnotation)
          ? [{ label: "Edit text", icon: "edit" as const, onSelect: () => beginTextEdit(menuAnnotation) }]
          : []),
        ...(comment ? [{ label: "Comment", icon: "comment" as const, onSelect: comment }] : []),
        // As Survey: a callout keeps no subject or note, and a phone has no such boxes.
        ...(!phoneLook && isWebFeatureOn("properties-panel") &&
        menuTargets.every((annotation) => annotation.stroke.text?.kind !== "callout")
          ? (["subject", "note"] as const).map((box) => ({
              label: box === "subject" ? "Edit subject" : "Edit note",
              icon: box === "subject" ? ("edit" as const) : ("comment" as const),
              onSelect: () => {
                pickForPanel();
                focusPanelBox(box);
              },
            }))
          : []),
        ...(phoneLook
          ? []
          : [{
              label: isSelectionBarDocked() ? "Float bar by mark" : "Dock bar to bottom",
              icon: "alignBottom" as const,
              onSelect: () => setSelectionBarDocked(!isSelectionBarDocked()),
            }]),
        ...groupMenuItems(menuTargets, onMarkCommand),
        {
          label: allLocked ? "Unlock" : "Lock",
          icon: "lock",
          onSelect: () => onMarkCommand(allLocked ? "unlock" : "lock", menuTargets),
        },
        ...arrangeMenuItems(menuTargets, onMarkCommand),
        {
          label: "Arrange",
          icon: "arrange",
          // Drawboard's four Arrange rows, with its keys; the whole pick moves.
          submenu: arrangeStackItems({
            // A lock does not hold a mark's place in the stack, as in Survey.
            can: (move) =>
              !single || restackSelection(annotations, new Set([menuAnnotation.id]), move, marksOverlap).length > 0,
            run: (command) => onMarkCommand(command, menuTargets),
          }),
        },
        // On a computer the bar over the pick has Expand menu for this, as in
        // Survey; a phone's bar has not.
        ...(phoneLook && isWebFeatureOn("properties-panel")
          ? ([
              {
                label: "Properties",
                icon: "expandMenu",
                onSelect: () => {
                  pickForPanel();
                  setPropertiesPanelOpen(true);
                },
              },
            ] satisfies CanvasMenuItem[])
          : []),
      ];
    }
    const locked = annotations.filter((annotation) => annotation.stroke.locked);
    // Nothing you can't see is picked, changed or pasted (Survey).
    const whileShown = (run: () => void) => () => {
      if (!marksHidden()) run();
    };
    return pageMenuRows({
      pageKey,
      pageNumber,
      pageActions,
      paste:
        hasCopiedMark || importedPastePage
          ? { disabled: !hasCopiedMark && !hasImportedClipboard, run: whileShown(pasteAtMenu) }
          : null,
      canPasteInPlace: hasCopiedMark,
      hasMarks: annotations.length > 0,
      hasLocked: locked.length > 0,
      onPasteInPlace: whileShown(() => onMarkCommand("paste-in-place", [], { pageKey })),
      onSelectMarks: whileShown(() =>
        replaceMarkSelection(walkthroughId, { nativeIds: annotations.map((annotation) => annotation.id) }),
      ),
      onSelectText: () => {
        // The text layer takes a pick only under Text select.
        chooseSelectMode("text");
        void selectPageText(pageKey).then((found) => {
          if (!found) onNotice("This page has no text to select.");
        });
      },
      onUnlockAll: whileShown(() => onMarkCommand("unlock", locked)),
      onSetScale: () => setScalePrompt({ draft: null, armLength: () => armTool("measure-length") }),
      onPickBlankSize: () => setBlankPicker(true),
      onPickTemplate: () => setTemplatePicker(true),
    });
  }, [
    annotations,
    armTool,
    beginTextEdit,
    canvasMenu,
    chooseSelectMode,
    copiedFormatVersion,
    hasCopiedMark,
    hasImportedClipboard,
    importedPastePage,
    layerSnapshot.layers,
    layersEnabled,
    menuAnnotation,
    menuTargets,
    onMarkCommand,
    onNotice,
    onPartialErase,
    onSelectAnnotation,
    onUpdateAnnotation,
    pageActions,
    pageKey,
    pageNumber,
    pagesShown,
    pasteAtMenu,
    phoneLook,
    selectedAnnotationIds,
    walkthroughId,
  ]);

  const selectionFrameRef = useRef<SVGRectElement | null>(null);
  const groupFrameRef = useRef<SVGRectElement | null>(null);
  // What a group looked like when a drag in the small bar's colour picker began.
  const groupPaintStartRef = useRef<Parameters<typeof groupPaintChange>[1] | null>(null);
  // Local units per page point; null on a page with no PDF size (a photo).
  const pxPerPt =
    pageSizePt && pageSizePt.width > 0 && pageRect.w > 0 ? pageRect.w / pageSizePt.width : null;
  // Survey caps how large a grabber can be relative to the paper.
  const handleScale = suiteHandleScale(visualScreenToLocalScale, pxPerPt);
  const suiteFrame =
    suiteMatch && framedStroke ? suiteSelectionFrame(framedStroke as CanonicalAnnotationStroke) : null;
  const rectBorder = suiteFrame && !suiteFrame.frame && framedStroke?.shape ? framedStroke.widthPx : 0;
  // Survey draws the frame and its grabbers 2 page units clear of the mark
  // (none for a border-flush rectangle or text box); without suite-match
  // Walkthru keeps 2 screen px at every zoom.
  const selectionPad = suiteFrame
    ? suiteFrame.padPt * (pxPerPt ?? handleScale)
    : 2 * clampHandleScale(visualScreenToLocalScale);
  // Survey's group pick: one dashed frame round every picked mark and no
  // grabbers on any one of them.
  const suiteGroup = suiteMatch && pickedInAll > 1;
  const groupBox = suiteGroup
    ? withPdfPick(unionSelectionBox(
        annotations
          .filter((annotation) => selectedAnnotationIds.has(annotation.id))
          .map(
            (annotation) => previewStroke(annotation) as CanonicalAnnotationStroke,
          ),
        pageRect.w,
        pageRect.h,
      ), pdfPick.box, pageRect)
    : null;
  const groupPad = 2 * (pxPerPt ?? handleScale);
  // The frame's 2px line and 4px dashes are sized from the screen scale, as
  // the snap guides are: non-scaling-stroke only undoes the SVG's own
  // transforms, so under the phone plan's CSS zoom it drew a faint dotted line.
  const frameStroke = 2 * visualScreenToLocalScale;
  const frameDash = `${4 * visualScreenToLocalScale} ${4 * visualScreenToLocalScale}`;
  const groupLocked =
    suiteGroup &&
    (pdfPick.locked ||
      annotations.some((annotation) => selectedAnnotationIds.has(annotation.id) && annotation.stroke.locked));
  // Survey's group grabbers (SVGAnnotationLayer.jsx:10873-10920): resize and
  // rotate the whole pick when every member can take them.
  const groupMembers = suiteGroup
    ? annotations.filter((annotation) => selectedAnnotationIds.has(annotation.id))
    : [];
  /** What the Measurement card reads: the pick when every mark in it is a measurement. */
  const pickedMeasure = (members: AnnotationRecord[]): PickedMeasure | null => {
    const first = members[0];
    if (!first || !pageSizePt || pdfPick.count > 0 || !members.every(({ stroke }) => stroke.measure)) return null;
    const mark = savedMeasureMark(savedAnnotation(first).stroke as CanonicalAnnotationStroke, pageSizePt, pageRect.w);
    return mark && { id: members.length > 1 ? "group" : first.id, mark, scale: pageScale ?? null };
  };
  /** A change from the Measurement card, on every picked measurement: one Undo. */
  const remeasurePick = (members: AnnotationRecord[], changes: MeasureChanges) => {
    if (!pageSizePt) return;
    const saves = members.filter(({ stroke }) => !stroke.locked).map(savedAnnotation).flatMap((annotation) => {
      const mark = savedMeasureMark(annotation.stroke as CanonicalAnnotationStroke, pageSizePt, pageRect.w);
      if (!mark) return [];
      const next = applyMeasureEdit(mark, changes);
      return next === mark ? [] : [{ annotation, stroke: { ...annotation.stroke, measure: next.data.measure } }];
    });
    if (saves.length === 1) {
      for (const { annotation, stroke } of saves) onUpdateAnnotation(annotation, stroke);
    } else if (saves.length > 0) {
      void onPartialErase(saves, null);
    }
  };
  /** A change from the small bar, on every picked mark that takes it: one Undo. */
  const restylePick = (members: AnnotationRecord[], patch: QuickBarStylePatch, meta?: ColourChangeMeta) => {
    const pageSize = getMarkupPageSize(pageKey);
    const changes = members
      .filter((member) => !member.stroke.locked)
      .map(savedAnnotation)
      .map((annotation) => ({ annotation, stroke: restyledByBar(annotation.stroke, patch, pageSize) }));
    const stepId = pdfPick.count > 0 && meta?.phase !== "preview" ? cryptoRandomUuid() : null;
    if (pdfPick.count > 0) restylePickedPdfMarks(walkthroughId, patch, stepId ?? undefined);
    if (meta?.phase === "preview") {
      onPreviewStrokes(new Map(changes.map(({ annotation, stroke }) => [annotation.id, stroke])));
      return;
    }
    if (changes.length === 1 && !stepId) {
      for (const { annotation, stroke } of changes) onUpdateAnnotation(annotation, stroke);
    } else if (changes.length > 0) {
      void onPartialErase(changes, stepId);
    }
    onPreviewStrokes(null);
  };
  const restyleGroup = (patch: QuickBarStylePatch, meta?: ColourChangeMeta) => {
    const picker = (patch.color && patch.opacity !== undefined) || (patch.fillColor && patch.fillOpacity !== undefined);
    if (!picker) return restylePick(groupMembers, patch, meta);
    const shown = groupPaintStartRef.current ?? quickBarPick(groupMembers, pdfPick) ?? {};
    groupPaintStartRef.current = meta?.phase === "preview" ? shown : null;
    const change = groupPaintChange(patch, shown, meta?.phase);
    if (change) return restylePick(groupMembers, change, meta);
    onPreviewStrokes(null);
    restylePickedPdfMarks(walkthroughId, null);
  };
  const groupAllowed =
    suiteGroup && canMutate && groupBox
      ? groupHandlesAllowed(groupMembers.map((member) => member.stroke as CanonicalAnnotationStroke), pdfPick)
      : { resize: false, rotate: false };
  const paddedGroupBox = groupBox
    ? {
        left: groupBox.left - groupPad,
        top: groupBox.top - groupPad,
        width: groupBox.width + groupPad * 2,
        height: groupBox.height + groupPad * 2,
      }
    : null;
  const groupHandleSpec =
    groupBox && (groupAllowed.resize || groupAllowed.rotate)
      ? getAdaptiveSelectionHandleSpec({
          bboxWidth: groupBox.width,
          bboxHeight: groupBox.height,
          screenToLocalScale: visualScreenToLocalScale,
          padding: groupPad,
          phone: phoneLook,
        })
      : null;
  const groupCenter = groupBox
    ? { x: groupBox.left + groupBox.width / 2, y: groupBox.top + groupBox.height / 2 }
    : null;
  // Survey's rule 11: while the pick is moved, resized or turned its frame
  // and grabbers step out of sight, and come back on release.
  // Escape while a pick is dragged, resized or turned puts it back and keeps it picked (Survey).
  const heldPointerId = transformSession?.pointerId ?? null;
  const cancelHeldRef = useRef(handlePointerCancel);
  useLayoutEffect(() => {
    cancelHeldRef.current = handlePointerCancel;
  }, [handlePointerCancel]);
  useEffect(() => {
    if (heldPointerId === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      pressPickRef.current = null;
      cancelHeldRef.current({ pointerId: heldPointerId } as ReactPointerEvent<SVGSVGElement>);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [heldPointerId]);
  const [textRangeHeld, setTextRangeHeld] = useState(false);
  const pdfGrip = usePdfPickGrip(walkthroughId, pageKey, (clientX, clientY) => {
    const at = svgRef.current ? clientPointInSvg(svgRef.current, clientX, clientY) : null;
    return at && { x: at.x / pageRect.w, y: at.y / pageRect.h };
  });
  const selectionGesture =
    (transformSession !== null && transformDragging) || movedWithNodes || pdfPick.dragging || pdfGrip.dragging || textRangeHeld;
  // Survey w58: Cmd / Ctrl held hides the resize grabbers (rotate stays),
  // never pulling one out from under a resize already in progress.
  const modifierMove =
    moveModifierHeld && (transformSession === null || transformSession.mode === "move");
  const frameAngle = framedStroke ? boxTurnOf(framedStroke) : 0;
  const center = selectedBBox ? {x:selectedBBox.left+selectedBBox.width/2,y:selectedBBox.top+selectedBBox.height/2} : {x:0,y:0};
  // Survey's cloud chrome (suite-match): the frame and its grabbers hug the
  // outer hull of the crowns instead of the box the cloud was drawn from.
  const cloudFrame =
    suiteMatch && !suiteGroup && selectedStroke && selectedBBox && selectedStroke.lineStyle === "cloud"
      ? cloudSelectionFrame(
          selectedStroke as CanonicalAnnotationStroke,
          pageRect.w,
          pageRect.h,
          cloudUnitScale,
          center,
          frameAngle,
        )
      : null;
  const paddedSelectedBBox = cloudFrame
    ? cloudFrame
    : selectedBBox
      ? {
          left: selectedBBox.left - selectionPad,
          top: selectedBBox.top - selectionPad,
          width: selectedBBox.width + selectionPad * 2,
          height: selectedBBox.height + selectionPad * 2,
        }
      : null;
  const framePoint = (p:{x:number;y:number}) => turnPoint(p,center,frameAngle);
  const resizeHandlesAllowed = Boolean(
    selectedBBox && !pinDotOnly && !selectedStroke?.textMarkup && !selectedPoly && !selectedLine,
  );
  // Words marked on the sheet show a wash and their two ends, no frame.
  const wordsPicked = Boolean(selectedStroke?.textMarkup && selectedStroke.textMarkup.kind !== "redact");
  const textRangePicked = wordsPicked && showsPick && canEditSelected && !selectedLocked && !suiteGroup;
  // Survey's turn and scale keys (Drawboard's Ctrl + arrows) for the one
  // picked mark on this page: Cmd/Ctrl + Left / Right turn it, Up / Down
  // scale it about its centre. Each press is one save and one Undo step.
  const turnKeysTarget = useRef<{
    annotation: AnnotationRecord;
    stroke: CanonicalAnnotationStroke;
    center: { x: number; y: number };
    canTurn: boolean;
    canScale: boolean;
  } | null>(null);
  turnKeysTarget.current =
    selectedAnnotation && pickedInAll === 1 && selectedStroke && selectedBBox &&
    canMutate && !textEdit && !editingBox && pageRect.w > 0 && pageRect.h > 0
      ? {
          annotation: selectedAnnotation,
          stroke: selectedStroke as CanonicalAnnotationStroke,
          center,
          // The same marks the rotate grabber and the resize grabbers serve.
          canTurn: !selectedAnnotation.stroke.locked && !(
            selectedStroke.textMarkup || selectedStroke.counter || selectedStroke.text?.kind === "callout" ||
            selectedPoly || selectedLine
          ),
          canScale: !selectedAnnotation.stroke.locked && resizeHandlesAllowed,
        }
      : null;
  const pageSizeRef = useRef(pageRect);
  pageSizeRef.current = pageRect;
  const onUpdateAnnotationRef = useRef(onUpdateAnnotation);
  onUpdateAnnotationRef.current = onUpdateAnnotation;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const step = turnScaleKeyStep(event);
      const target = turnKeysTarget.current;
      // Every page listens, so what costs a look through the whole page comes last.
      if (!step || !target) return;
      if (event.defaultPrevented || shouldIgnoreViewerHotkeyTarget(event.target)) return;
      // The keys belong to the pick even when this mark can't take them:
      // Cmd + Left / Right would otherwise send the browser Back / Forward.
      event.preventDefault();
      const { w, h } = pageSizeRef.current;
      const next =
        step.op === "turn"
          ? target.canTurn
            ? transformStroke(target.stroke, { kind: "rotate", angleDeg: step.by, cx: target.center.x, cy: target.center.y }, w, h)
            : null
          : target.canScale
            ? transformGroupMember(
                target.stroke,
                { kind: "resize", anchorX: target.center.x, anchorY: target.center.y, scaleX: step.factor, scaleY: step.factor },
                "br",
                w,
                h,
              )
            : null;
      if (next) onUpdateAnnotationRef.current(target.annotation, next as AnnotationStroke);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const selectedHandleSpec =
    resizeHandlesAllowed && selectedBBox
      ? getAdaptiveSelectionHandleSpec({
          // A cloud asks whether the grabbers fit on its hull frame (Survey
          // SVGSelectionOverlay.jsx:124-131, frameRect with padding 0).
          // A rectangle asks inside its border, as Survey's box is.
          bboxWidth: cloudFrame ? cloudFrame.width : selectedBBox.width - rectBorder,
          bboxHeight: cloudFrame ? cloudFrame.height : selectedBBox.height - rectBorder,
          screenToLocalScale: visualScreenToLocalScale,
          padding: cloudFrame ? 0 : selectionPad,
          alwaysAllHandles: selectedStroke?.lineStyle === "cloud",
          phone: phoneLook,
        })
      : null;
  const selectedEdgeHandles = Boolean(selectedHandleSpec?.edges);
  const selectedResizeCorners = selectedHandleSpec?.corners ?? [];
  const selectedRotationOffset =
    selectedHandleSpec?.rotationOffset ?? 36 * clampHandleScale(visualScreenToLocalScale);
  // Survey's pads shrink to the gap to the next grabber: half the frame's
  // short side with all eight showing, the whole side with corners only.
  const resizeHitSpacing = (() => {
    if (!paddedSelectedBBox || !selectedHandleSpec) return undefined;
    const shortest = Math.min(paddedSelectedBBox.width, paddedSelectedBBox.height);
    if (!(shortest > 0)) return undefined;
    const count = selectedHandleSpec.resizeHandles.length;
    if (count >= 8) return shortest / 2 / handleScale;
    if (count >= 2) return shortest / handleScale;
    return undefined;
  })();
  const frameLook: HandleLook = { suite: true, spacingPx: resizeHitSpacing, phone: phoneLook };
  const rotatePlaceKey = (box: { left: number; top: number; width: number; height: number }, angle: number) =>
    [box.left, box.top, box.width, box.height, angle, handleScale, selectionGesture].join();
  const rotateLook: HandleLook = { suite: true, spacingPx: selectedRotationOffset / handleScale, phone: phoneLook };
  const groupFrameLook: HandleLook | undefined = (() => {
    if (!paddedGroupBox || !groupHandleSpec) return undefined;
    const shortest = Math.min(paddedGroupBox.width, paddedGroupBox.height);
    const count = groupHandleSpec.resizeHandles.length;
    const spacingPx =
      shortest > 0
        ? count >= 8
          ? shortest / 2 / handleScale
          : count >= 2
            ? shortest / handleScale
            : undefined
        : undefined;
    return { suite: true, spacingPx, phone: phoneLook };
  })();
  const groupRotateLook: HandleLook | undefined = groupHandleSpec
    ? { suite: true, spacingPx: groupHandleSpec.rotationOffset / handleScale, phone: phoneLook }
    : undefined;
  // Survey w58 (moveModifier.js, SVGAnnotationLayer.jsx:10966-10985): with
  // Cmd / Ctrl held the whole selection box is a move handle, on top of the
  // marks; the rotate grabber stays above it.
  const inputKind = useInputKind();
  const gripKind = boxDragMoveKind(inputKind) === "grip";
  // A finger's grip shows under a drawing tool too, while that tool may grab the pick.
  const zoneMarks =
    suiteMatch && (isSelectTool || panHoldsPick || (gripKind && grabsPick)) && canMutate && !textEdit && !editingBox
      ? annotations.filter(
          (annotation) =>
            selectedAnnotationIds.has(annotation.id) &&
            !annotation.stroke.locked &&
            !annotation.stroke.textMarkup,
        )
      : [];
  const zoneShown =
    zoneMarks.length > 0 && ((modifierMove && transformSession === null) || zonePointerId !== null);
  // Survey 'box-drag-move': with no key held the same box, under the marks and
  // the Nodes, moves the pick, so an empty rectangle moves from its inside. A
  // finger there still pans.
  const boxZoneShown =
    zoneMarks.length > 0 &&
    !zoneShown &&
    !modifierMove &&
    !isTextSelectMode &&
    transformSession === null &&
    !gripKind;
  const gripShown = zoneMarks.length > 0 && !isTextSelectMode && gripKind;
  const zoneBoxes = zoneShown || boxZoneShown || gripShown
    ? annotations.flatMap((annotation) => {
        if (!selectedAnnotationIds.has(annotation.id)) return [];
        const box = markTurnedBox(
          previewStroke(annotation) as CanonicalAnnotationStroke,
          pageRect.w,
          pageRect.h,
        );
        return box ? [box] : [];
      })
    : [];
  const moveZone = zoneShown ? modifierMoveZone(zoneBoxes, visualScreenToLocalScale) : null;
  const boxZone = boxZoneShown ? modifierMoveZone(zoneBoxes, visualScreenToLocalScale) : null;
  const gripBounds = gripShown
    ? modifierMoveZone(zoneBoxes, visualScreenToLocalScale, { minScreenPx: 0, padScreenPx: 0 })
    : null;
  // The grip stands beside the turn handle, which draws both (KAL-1063). A
  // pick with no turn handle has the grip alone.
  const drawnGrip: GripPress | null = gripBounds
    ? {
        onPointerDown: (event) => {
          const lead = zoneMarks[0];
          if (event.button !== 0 || !lead) return;
          beginTransform(event, lead, "move");
          // The grip only moves: two taps on it never open a text box.
          clearTouchTextTap();
        },
        onPointerMove: (event) => handlePointerMove(event as unknown as ReactPointerEvent<SVGSVGElement>),
        onPointerUp: (event) => handlePointerUp(event as unknown as ReactPointerEvent<SVGSVGElement>),
        onPointerCancel: (event) => handlePointerCancel(event),
      }
    : null;
  // Several of the PDF's own marks and no drawing: this layer has their frame, so it has their grip.
  const pdfGripShown = Boolean(
    !drawnGrip && gripKind && isSelectTool && canSelect && selectedAnnotationIds.size === 0 && groupAllowed.rotate,
  );
  const grip = drawnGrip ?? (pdfGripShown ? pdfGrip.press : null);
  const markHandlesShown = Boolean(
    showsPick &&
      canEditSelected &&
      selectedAnnotation &&
      selectedBBox &&
      !selectedLocked &&
      !suiteGroup &&
      !pinDotOnly &&
      selectedAnnotation.id !== textEditAnnotationId,
  );
  const counterHandleShown = Boolean(
    showsPick && canEditSelected && selectedAnnotation && selectedStroke?.counter && pinDotOnly && !selectedLocked && !suiteGroup,
  );
  const markTurns = !(selectedStroke?.textMarkup || selectedStroke?.text?.kind === "callout" || selectedPoly || selectedLine);
  const groupHandlesShown = Boolean(showsPick && canSelect && paddedGroupBox && groupCenter && groupHandleSpec);
  const turnHandleShown =
    counterHandleShown || (markHandlesShown && markTurns) || (groupHandlesShown && groupAllowed.rotate);
  const handleFrame = (box: { left: number; top: number; width: number; height: number }, offset: number): HandleFrame => ({
    top: { x: box.left + box.width / 2, y: box.top },
    bottom: { x: box.left + box.width / 2, y: box.top + box.height },
    offset,
    scale: visualScreenToLocalScale,
    handleScale,
    phone: phoneLook,
    hidden: selectionGesture,
  });
  // A press on the rotate grabber where it lies over a picked mark itself
  // (a tiny mark zoomed out) moves the pick while the key is held.
  const rotatePressOnMark = (event: ReactPointerEvent<HTMLElement>) => {
    if (!moveZone || zoneMarks.length === 0) return false;
    const at = eventToPercent(event as unknown as ReactPointerEvent<SVGSVGElement>);
    if (!at || !isPointInBoxes({ x: at.xPct * pageRect.w, y: at.yPct * pageRect.h }, zoneBoxes)) {
      return false;
    }
    beginTransform(event, zoneMarks[0]!, "move");
    return true;
  };
  const lineLook: HandleLook | undefined =
    selectedLine
      ? (() => {
          const span = Math.hypot(
            selectedLine.end.x - selectedLine.start.x,
            selectedLine.end.y - selectedLine.start.y,
          );
          return { suite: true, spacingPx: span > 0 ? span / 2 / handleScale : undefined };
        })()
      : undefined;

  // Survey's glow: on the mark under the pointer, on any selected text-markup
  // or Counter, and on every member of a pick of more than one. It lies over the ink; a
  // cloud's lies under it, so only its rim shows.
  const hoverGlow = (underInk: boolean) =>
    shouldPaintAnnotations && (glowsOnHover || showsPick) && (!selectionGesture || textRangeHeld)
      ? annotations.flatMap((a) => {
          const isPicked = selectedAnnotationIds.has(a.id);
          // Neither has a frame of its own to show the pick.
          const glowsPicked = Boolean(a.stroke.textMarkup || a.stroke.counter);
          const glow =
            isSameMark(a.id, hoveredMarkId)
              ? glowsPicked || !isPicked || pickedInAll > 1
              : (glowsPicked && isPicked) ||
                (pickedInAll > 1 && isPicked);
          if (!glow) return [];
          if ((a.stroke.lineStyle === "cloud") !== underInk) return [];
          return [
            <MarkHoverGlow
              key={`glow:${savedMarkId(a.id)}`}
              stroke={previewStroke(a) as CanonicalAnnotationStroke}
              pageWidth={pageRect.w}
              pageHeight={pageRect.h}
              screenToLocal={visualScreenToLocalScale}
              cloudUnitScale={cloudUnitScale}
              selected={isPicked}
            />,
          ];
        })
      : null;

  return (
    <>
      <svg
        ref={svgRef}
        data-stroke-layer-page={pageKey}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          // Drawing tools own pointer events on this layer; eraser too (so the
          // SVG receives the click on a path). Otherwise pass through to
          // PinLayer / smart-delete.
          pointerEvents: rootPointerEvents,
          // Pen/highlighter: crosshair cursor matches place-node UX. The Text
          // tool shows an I-beam, as Survey's does, so it reads as "type
          // here" (#521).
          cursor:
            activeTool === "text"
              ? "text"
              : isDrawingToolActive ||
            isShapeToolActive ||
            isPathToolActive ||
            isCounterToolActive ||
            isTextToolActive
              ? "crosshair"
              : isEraserTool && canMutate
                ? ERASER_LOOK_CURSOR
                : isEraserTool
                  ? "crosshair"
                  : "default",
          // Interaction sits above the full-page pin overlay (z-50). The PDF's
          // own marks lie under both heights (z-4); only the handles of a
          // picked one are above (z-60).
          zIndex:
            canMutate &&
            (isDrawingToolActive ||
              isShapeToolActive ||
              isPathToolActive ||
              isCounterToolActive ||
              isTextToolActive ||
              isEraserTool ||
              isSelectTool)
              ? 55
              : 5,
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={() => showDrawSnap(null)}
        onLostPointerCapture={(event) => {
          if (eraseSession.current?.pointerId === event.pointerId) handlePointerCancel(event);
        }}
        onClick={(e) => {
          if (eraserNodeTap.passOn()) return;
          const press = pressTarget.current;
          pressTarget.current = null;
          if (press && press !== e.currentTarget) return;
          if (isSelectTool && e.target === e.currentTarget) onClearSelection();
        }}
        onDoubleClick={(event) => {
          // The first press hands this layer the pointer, so the double-click
          // lands here and not on the mark that was pressed.
          const pressed = annotations.find(({ id }) => id === pressedHitRef.current);
          if (pressed) openMarkByDoubleClick(pressed, event);
        }}
        // touch-action: none so the browser doesn't treat the pen-drag as
        // a scroll/pan gesture on touch devices.
        // (CSS touch-action; the inline style key uses kebab via a stringly
        // assignment below to avoid TS typing on the React style object.)
      >
        {highlightPreview ? (
          <InPageTint box={highlighterStyle.textMarkupKind || highlighterStyle.blendMode === "uniform" ? null : tintBox}>
          <g data-text-highlight-preview="" pointerEvents="none" style={highlighterStyle.textMarkupKind ? undefined : { mixBlendMode: "multiply" }}>
            <TextMarkupShape
              kind={textLineKind(highlighterStyle.textMarkupKind) ?? "highlight"}
              boxes={textMarkupBoxes(highlightPreview.rects.map(quadFromRect), pageRect.w, pageRect.h)}
              turn={highlightPreview.turn}
              color={washesWords ? liveDragPaint(highlighterStyle.textMarkupKind) : highlighterStyle.color}
              opacity={washesWords ? 1 : (highlighterStyle.opacity ?? TEXT_HIGHLIGHT_OPACITY)}
              unitScale={cloudUnitScale}
            />
          </g>
          </InPageTint>
        ) : null}
        {hoverGlow(true)}
        {/* Saved and preview ink. The SVG hit paths are above the pin layer. */}
        {shouldPaintAnnotations ? (
          <SolidHighlights marks={annotations} pageRect={pageRect} unitScale={cloudUnitScale} />
        ) : null}
        {shouldPaintAnnotations
          ? [...copyOrigins, ...annotations].map((a) => {
              const editing = textEditAnnotationId === a.id;
              return (
                <DrawnMark
                  key={savedMarkId(a.id)}
                  annotation={a}
                  stroke={editing && fittedEditedStroke && a.stroke.text?.kind !== "stamp"
                    ? (fittedEditedStroke as AnnotationStroke) : previewStroke(a)}
                  picked={selectedAnnotationIds.has(a.id)}
                  editing={editing}
                  pageRect={pageRect}
                  pageSizePt={pageSizePt}
                  unitScale={cloudUnitScale}
                  tint={tintIds.has(a.id) ? tintBox : null}
                />
              );
            })
          : null}
        {shouldPaintAnnotations && pageSizePt
          ? annotations.map((a) =>
              a.stroke.measure ? (
                <MeasuredReadings
                  key={savedMarkId(a.id)}
                  id={a.id}
                  stroke={previewStroke(a)}
                  size={pageSizePt}
                  pageWidth={pageRect.w}
                  screenToLocal={visualScreenToLocalScale}
                />
              ) : null,
            )
          : null}
        {hoverGlow(false)}
        {drawSnap ? (
          <DrawSnapMark
            target={drawSnap}
            unitToLocal={pageSizePt && pageSizePt.width > 0 ? pageRect.w / pageSizePt.width : 1}
            screenToLocal={visualScreenToLocalScale}
          />
        ) : null}
        {snapGuides ? (
          <SnapGuidesLayer guides={snapGuides} screenToLocal={visualScreenToLocalScale} />
        ) : null}

        {showsPick && canSelect && selectedAnnotation && selectedBBox && paddedSelectedBBox ? (
          <g
            data-stroke-selection={selectedAnnotation.id}
            data-selection-locked={selectedLocked ? "" : undefined}
            data-selection-gesture={selectionGesture ? "true" : undefined}
            pointerEvents="none"
            transform={frameAngle ? `rotate(${frameAngle} ${center.x} ${center.y})` : undefined}
            opacity={selectionGesture ? 0 : undefined}
          >
            {/* Survey's frame: a 2px blue dashed box, 2px clear of the mark. */}
            <rect
              ref={selectionFrameRef}
              x={paddedSelectedBBox.left}
              y={paddedSelectedBBox.top}
              width={paddedSelectedBBox.width}
              height={paddedSelectedBBox.height}
              fill={suiteMatch && !suiteGroup && (resizeHandlesAllowed || wordsPicked) ? PICK_FRAME_FILL : "none"}
              stroke={
                suiteMatch
                  ? suiteGroup ||
                    wordsPicked ||
                    !suiteFrame?.frame ||
                    (selectedLine && !selectedLocked && !modifierMove) ||
                    // A cloud polyline keeps its frame beside its corners.
                    (selectedPoly && canEditSelected && selectedStroke?.lineStyle !== "cloud")
                    ? "none"
                    : HANDLE_RING
                  : (selectedLine && !selectedLocked) || (selectedPoly && canEditSelected)
                    ? "none"
                    : HANDLE_RING
              }
              strokeWidth={frameStroke}
              strokeDasharray={frameDash}
            />
            {selectedLocked && !suiteGroup ? (
              <SelectionLockBadge
                x={paddedSelectedBBox.left + paddedSelectedBBox.width}
                y={paddedSelectedBBox.top}
                scale={handleScale}
              />
            ) : null}
          </g>
        ) : null}
        {showsPick && canSelect && groupBox ? (
          <g
            data-stroke-group-selection=""
            pointerEvents="none"
            opacity={selectionGesture ? 0 : undefined}
          >
            {/* Survey's group frame: one dashed box round every picked mark, at 0.6. */}
            <rect
              ref={groupFrameRef}
              x={groupBox.left - groupPad}
              y={groupBox.top - groupPad}
              width={groupBox.width + groupPad * 2}
              height={groupBox.height + groupPad * 2}
              fill={PICK_FRAME_FILL}
              stroke={HANDLE_RING}
              strokeOpacity={GROUP_FRAME_OPACITY}
              strokeWidth={frameStroke}
              strokeDasharray={frameDash}
            />
            {groupLocked ? (
              <SelectionLockBadge
                x={groupBox.left + groupBox.width + groupPad}
                y={groupBox.top - groupPad}
                scale={handleScale}
              />
            ) : null}
          </g>
        ) : null}

        {/* In-progress live stroke — rendered while the user holds pointer down. */}
        {liveStroke?.shapeTool === "hyperlink" && liveShapeStroke ? (
          <LinkBox stroke={{ ...liveShapeStroke, ...linkPreviewLook() }} width={pageRect.w} height={pageRect.h} />
        ) : null}
        {liveStroke?.shapeTool === "area-redact" && liveShapeStroke ? <AreaRedactBox points={liveShapeStroke.points} width={pageRect.w} height={pageRect.h} /> : null}
        {liveStroke && liveStroke.shapeTool !== "hyperlink" && liveStroke.shapeTool !== "area-redact" && pageRect.w > 0 ? (() => {
          const inPage = liveStroke.kind === "highlighter" && !liveStroke.shapeTool && !liesOnCover(liveStroke.points, annotations);
          const liveVariablePath =
            !liveStroke.shapeTool &&
            (liveStroke.penType === "pro" || liveStroke.penType === "calligraphy")
              ? (() => {
                  const ink = variablePenInk(liveStroke, liveStyle.widthPx, pageRect.w, pageRect.h);
                  return ink
                    ? variableWidthPreviewD(
                        ink.samples,
                        ink.factors.map((f) => Math.max(0.25, (liveStyle.widthPx * f) / 2)),
                      )
                    : null;
                })()
              : null;
          const snappedPoints = !liveStroke.shapeTool && holdToShape && smartInkFit ? heldShapePreview(smartInkFit) : null;
          if (snappedPoints && snappedPoints.length >= 2) {
            const snappedD = `M ${snappedPoints.map((pt) => `${pt.x} ${pt.y}`).join(" L ")}`;
            return (
              <InPageTint box={inPage ? tintBox : null}>
              <path
                data-live-stroke=""
                data-smart-ink-preview={smartInkFit!.kind}
                d={snappedD}
                stroke={liveStyle.color}
                strokeOpacity={liveStyle.opacity}
                strokeWidth={liveStyle.widthPx}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
                pointerEvents="none"
                style={
                  liveStroke.kind === "highlighter"
                    ? { mixBlendMode: "multiply" }
                    : undefined
                }
              />
              </InPageTint>
            );
          }
          if (liveVariablePath) {
            return (
              <InPageTint box={inPage ? tintBox : null}>
              <path
                data-live-stroke=""
                data-pen-type={liveStroke.penType}
                d={liveVariablePath}
                stroke="none"
                fill={liveStyle.color}
                fillOpacity={liveStyle.opacity}
                fillRule="nonzero"
                pointerEvents="none"
                style={liveStroke.kind === "highlighter" ? { mixBlendMode: "multiply" } : undefined}
              />
              </InPageTint>
            );
          }
          return (
            <InPageTint box={inPage ? tintBox : null}>
            <path
              data-live-stroke=""
              data-live-shape={liveStroke.shapeTool}
              d={
                liveShapeStroke &&
                cloudSvgPath(liveShapeStroke, pageRect.w, pageRect.h, cloudUnitScale)
                  ? cloudSvgPath(liveShapeStroke, pageRect.w, pageRect.h, cloudUnitScale)!
                  : liveShapeStroke?.geometry?.type === "centerline"
                  ? (liveShapeStroke.shape?.kind === "ellipse"
                      ? ellipseSvgPath(liveShapeStroke.geometry.segments, pageRect.w, pageRect.h)
                      : liveShapeStroke.shape?.kind === "rect"
                      ? rectSvgPath(liveShapeStroke.geometry.segments, pageRect.w, pageRect.h)
                      : shaftSvgPath(liveShapeStroke, pageRect.w, pageRect.h)) ??
                    segmentsToSvgPath(
                      liveShapeStroke.geometry.segments,
                      pageRect.w,
                      pageRect.h,
                    )
                  : pointsToSvgPath(
                      liveStroke.shapeTool
                        ? liveStroke.points
                        : smoothInkPoints(liveStroke.points, pageRect.w, pageRect.h),
                      pageRect.w,
                      pageRect.h,
                    )
              }
              stroke={liveStyle.color}
              strokeOpacity={liveStyle.opacity}
              strokeWidth={liveStyle.widthPx}
              strokeDasharray={
                liveShapeStroke ? svgStrokeDasharray(liveShapeStroke.lineStyle, liveStyle.widthPx) : undefined
              }
              strokeLinecap={dashCap(liveShapeStroke?.lineStyle, isClosedShape(liveShapeStroke?.shape?.kind))}
              strokeLinejoin={
                liveShapeStroke?.shape?.kind === "rect" && liveShapeStroke.lineStyle !== "cloud" ? "miter" : "round"
              }
              fill={liveShapeStroke ? (shapeFill(liveShapeStroke)?.fill ?? "none") : "none"}
              fillOpacity={liveShapeStroke ? shapeFill(liveShapeStroke)?.fillOpacity : undefined}
              pointerEvents="none"
              style={
                liveStroke.kind === "highlighter" && !liveStroke.shapeTool
                  ? { mixBlendMode: "multiply" }
                  : undefined
              }
            />
            </InPageTint>
          );
        })() : null}
        {liveStroke && liveShapeStroke && pageRect.w > 0 ? (
          <ArrowheadMarks
            stroke={liveShapeStroke}
            pageWidth={pageRect.w}
            pageHeight={pageRect.h}
          />
        ) : null}

        {counterPreview ? (
          <CounterPin stroke={counterPreview} width={pageRect.w} height={pageRect.h} />
        ) : null}
        <EraserHalos ids={fullEraseHitIds} unit={cloudUnitScale} />
        {eraserTrail && eraserTrail.length > 0 && pageRect.w > 0 && pageRect.h > 0 ? (() => {
          const trailD = smoothTrailPath(
            eraserTrail.map((pt) => ({ x: pt.xPct * pageRect.w, y: pt.yPct * pageRect.h })),
          );
          if (!trailD) return null;
          const displayScale = visualScreenToLocalScale > 0 ? 1 / visualScreenToLocalScale : 1;
          const { outer, inner } = trailWidths(eraserRadius, displayScale);
          return (
            <g data-eraser-trail="" opacity={ERASER_TRAIL_OPACITY} pointerEvents="none">
              <path
                d={trailD}
                fill="none"
                stroke={ERASER_TRAIL_EDGE}
                strokeWidth={outer}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {inner > 0 ? (
                <path
                  d={trailD}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={inner}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null}
            </g>
          );
        })() : null}

        {scalePrompt?.draft && pageRect.w > 0 && pageRect.h > 0 ? (
          // "This line is": the line stays while its length is asked.
          <path
            data-calibration-line=""
            d={pointsToSvgPath(scalePrompt.draft.points, pageRect.w, pageRect.h)}
            stroke={penStyle.color}
            strokeWidth={penStyle.widthPx}
            strokeLinecap="round"
            fill="none"
            pointerEvents="none"
          />
        ) : null}

        {canMutate && isMeasureTool(activeTool) && !calibrating && pageScale && pageSizePt && pageRect.w > 0 ? (
          <MeasureScaleBar scale={pageScale} size={pageSizePt} pageRect={pageRect} unit={visualScreenToLocalScale} />
        ) : null}

        {pathDraft && pageRect.w > 0 && pageRect.h > 0 ? (
          <g data-path-draft={pathDraft.tool} pointerEvents="none">
            <path
              d={draftDimension ? draftDimension.line : pointsToSvgPath(
                curvedPreview(
                  draftPreview,
                  curvesDraft,
                  pageRect.w,
                  pageRect.h,
                ),
                pageRect.w,
                pageRect.h,
              ) + (draftRing ? " Z" : "")}
              stroke={penStyle.color}
              strokeOpacity={DRAWN_OPACITY_TOOLS.has(pathDraft.tool) ? penStyle.opacity : undefined}
              strokeWidth={penStyle.widthPx}
              strokeDasharray={svgStrokeDasharray(penStyle.lineStyle, penStyle.widthPx)}
              strokeLinecap={draftDimension && penStyle.lineStyle !== "dotted" ? "butt" : dashCap(penStyle.lineStyle, pathDraft.tool === "shape-polygon")}
              strokeLinejoin="round"
              fill={draftFill ?? "none"}
              fillOpacity={draftFill ? penStyle.fillOpacity ?? DEFAULT_FILL_OPACITY : undefined}
            />
            <PathDraftCorners
              draft={pathDraft}
              pageWidth={pageRect.w}
              pageHeight={pageRect.h}
              screenToLocal={visualScreenToLocalScale}
              onFinish={commitPathDraft}
            />
            {isMeasureTool(pathDraft.tool) && pageSizePt
              ? (() => {
                  const preview = draftPreview;
                  const kind = measureKindForTool(pathDraft.tool);
                  const mark = surveyMeasureMark({
                    measure: {
                      kind,
                      ...(pageScale && !calibrating ? { scale: pageScale } : {}),
                      ...(isDepthMeasureKind(kind) ? { depth: measureDepth } : {}),
                    },
                    points: toPtPoints(curvedPreview(preview, curvesDraft, pageRect.w, pageRect.h), pageSizePt),
                    splineStep: curvesDraft && preview.length >= 3 ? SPLINE_STEP : 0,
                  });
                  const livePill =
                    pathDraft.tool === "measure-length" &&
                    preview.length >= 2 &&
                    pathHover
                      ? (() => {
                          const from = preview[preview.length - 2]!;
                          const to = preview[preview.length - 1]!;
                          const pillPt = drawReadout(
                            { x: from.xPct * pageSizePt.width, y: from.yPct * pageSizePt.height },
                            { x: to.xPct * pageSizePt.width, y: to.yPct * pageSizePt.height },
                            calibrating ? undefined : (pageScale ?? undefined),
                            (pageSizePt.width / pageRect.w) * visualScreenToLocalScale,
                            pageSizePt,
                          );
                          if (!pillPt) return null;
                          const sx = (pillPt.x / pageSizePt.width) * pageRect.w;
                          const sy = (pillPt.y / pageSizePt.height) * pageRect.h;
                          return <DrawReadoutPill x={sx} y={sy} text={pillPt.text} unit={visualScreenToLocalScale} />;
                        })()
                      : null;
                  return (
                    <>
                      {draftDimension ? (
                        <DimensionMark
                          id="draft"
                          drawing={draftDimension}
                          color={penStyle.color}
                          opacity={1}
                          widthPx={penStyle.widthPx}
                          line={null}
                        />
                      ) : mark ? (
                        <MeasureReadings
                          mark={mark}
                          size={pageSizePt}
                          k={pageRect.w / pageSizePt.width}
                          color={penStyle.color}
                          screenToLocal={visualScreenToLocalScale}
                          draft
                        />
                      ) : null}
                      {livePill}
                    </>
                  );
                })()
              : null}
          </g>
        ) : null}

        {scalePrompt?.draft && pageRect.w > 0 && pageRect.h > 0 ? (
          <path
            data-scale-prompt-line=""
            d={pointsToSvgPath(
              closesRing(scalePrompt.draft.tool)
                ? [...scalePrompt.draft.points, scalePrompt.draft.points[0]!]
                : scalePrompt.draft.points,
              pageRect.w,
              pageRect.h,
            )}
            stroke={penStyle.color}
            strokeWidth={penStyle.widthPx}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            pointerEvents="none"
          />
        ) : null}

        {textPreview ? (
          <rect
            data-text-preview=""
            x={textPreview.x}
            y={textPreview.y}
            width={textPreview.w}
            height={textPreview.h}
            rx={2 * visualScreenToLocalScale}
            fill="rgba(59, 130, 246, 0.05)"
            stroke="rgba(59, 130, 246, 0.5)"
            strokeWidth={2 * visualScreenToLocalScale}
            strokeDasharray={`${6 * visualScreenToLocalScale} ${4 * visualScreenToLocalScale}`}
            pointerEvents="none"
          />
        ) : null}

        {calloutPreview && pageRect.w > 0 ? (() => {
          const { box, points } = newCalloutPlace(calloutPreview.tip, calloutPreview.end, pageRect);
          return (
            <g opacity={0.6} pointerEvents="none">
              <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="none" stroke="#1e293b" strokeWidth={1.87} strokeDasharray="6.67 6.67" />
              <CalloutLeader preview points={points} color="#1e293b" opacity={1} widthPx={2.667} />
            </g>
          );
        })() : null}

        {textDraft?.tip && draftBox && draftFrame ? (
          <CalloutLeader
            points={newCalloutLeaderPx(textDraft.tip, draftBox, pageRect)}
            color={draftFrame.border?.color ?? textStyle.color}
            opacity={draftFrame.border?.opacity ?? textStyle.opacity}
            widthPx={draftFrame.border ? draftFrame.linePx : 1}
            arrowheadStyle={textStyle.textFormat?.arrowheadStyle}
            lineStyle={textStyle.textFormat?.lineStyle}
          />
        ) : null}

        {textEdit && editedAnnotation?.stroke.text && editedRing && pageRect.w > 0 ? (() => {
          const editWidth =
            editFrame?.w ??
            Math.max(
              24,
              (Math.max(...editedRing.map((point) => point.xPct)) -
                Math.min(...editedRing.map((point) => point.xPct))) *
                pageRect.w,
            );
          const editBaseHeight =
            editFrame?.h ??
            Math.max(
              24,
              (Math.max(...editedRing.map((point) => point.yPct)) -
                Math.min(...editedRing.map((point) => point.yPct))) *
                pageRect.h,
            );
          const editKind = editedAnnotation.stroke.text.kind;
          const editMeasuredHeight = measureTextBoxHeightPx({
            value: textEdit.value,
            boxWidthPx: editWidth,
            fontSizePx: editedAnnotation.stroke.text.fontSizePx,
            kind: editKind,
            format: editedAnnotation.stroke.text.format,
          });
          const editHeight = Math.min(
            pageRect.h * TEXT_BOX_MAX_HEIGHT_PCT,
            Math.max(editBaseHeight, editMeasuredHeight),
          );
          const editX = editFrame?.x ?? Math.min(...editedRing.map((point) => point.xPct)) * pageRect.w;
          const editRawY = editFrame?.y ?? Math.min(...editedRing.map((point) => point.yPct)) * pageRect.h;
          const editY = editFrame ? editRawY : Math.max(0, Math.min(editRawY, pageRect.h - editHeight));
          return (
          <foreignObject
            transform={editFrame ? `rotate(${editedAnnotation.stroke.rotationDeg} ${editFrame.x} ${editFrame.y})` : undefined}
            x={editX}
            y={editY}
            width={editWidth}
            height={editHeight}
            pointerEvents="auto"
          >
            <textarea
              ref={textEditInputRef}
              autoFocus
              aria-label="Edit text"
              data-text-edit={textEdit.annotationId}
              value={textEdit.value}
              maxLength={ANNOTATION_MUTATION_LIMITS.maxTextLength}
              onPointerDown={(event) => event.stopPropagation()}
              onFocus={(event) => {
                // Back from a style button: the caret stays where it was.
                if (stylingTextRef.current) {
                  stylingTextRef.current = false;
                  return;
                }
                // Survey: opened by a double-click, the caret goes between the
                // letters under it; opened from a menu, every word is picked.
                const area = event.currentTarget;
                const at = textEditCaretRef.current;
                textEditCaretRef.current = null;
                area.select();
                if (!at) return;
                requestAnimationFrame(() => {
                  if (document.activeElement !== area) return;
                  const caret = textareaCaretAt(area, at.x, at.y, editFrame ? editedAnnotation.stroke.rotationDeg : 0);
                  if (caret !== null) area.setSelectionRange(caret, caret);
                });
              }}
              onChange={(event) =>
                setTextEdit((current) =>
                  current ? { ...current, value: event.target.value } : current,
                )
              }
              onBlur={(event) => {
                if (!leftForStyling(event)) commitTextEdit();
              }}
              onKeyDown={(event) => {
                event.stopPropagation();
                // Escape closes the box and keeps the words, as Survey: typed
                // text is the one thing nobody can get back.
                if (event.key === "Escape") {
                  event.preventDefault();
                  commitTextEdit();
                }
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.currentTarget.blur();
                }
              }}
              data-mark-font=""
              {...typedBoxInk(textBoxFrame(editKind, editedAnnotation.stroke.color, editedAnnotation.stroke.text.format))}
              style={{
                ...markFontVars(editedAnnotation.stroke.text.format),
                boxSizing: "border-box",
                width: "100%",
                height: "100%",
                resize: "none",
                whiteSpace: "pre-wrap",
                overflowWrap: "break-word",
                wordBreak: "break-word",
                ...typedBoxLook(textBoxFrame(editKind, editedAnnotation.stroke.color, editedAnnotation.stroke.text.format)),
                color: editedAnnotation.stroke.color,
                padding: typedTextPadding({
                  value: textEdit.value,
                  boxWidthPx: editWidth,
                  boxHeightPx: editHeight,
                  fontSizePx: editedAnnotation.stroke.text.fontSizePx,
                  kind: editKind,
                  format: editedAnnotation.stroke.text.format,
                }),
                fontFamily: "Helvetica, Arial, sans-serif",
                fontSize: `${editedAnnotation.stroke.text.fontSizePx}px`,
                lineHeight: textLineHeight(editKind),
                ...textFormatStyle(editedAnnotation.stroke.text.format),
              }}
            />
          </foreignObject>
          );
        })() : null}

      </svg>

      {textDraft && draftBox && draftFrame ? (() => {
        return (
        <div
          ref={textDraftBoxRef}
          data-text-draft-box=""
          onPointerDown={(event) => event.stopPropagation()}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          style={{
            position: "absolute",
            left: draftBox.x,
            top: draftBox.y,
            width: draftBox.w,
            height: draftBox.h,
            zIndex: 68,
            pointerEvents: "auto",
          }}
        >
          <textarea
            ref={textDraftInputRef}
            autoFocus
            data-text-draft=""
            onFocus={() => {
              stylingTextRef.current = false;
            }}
            aria-label={textDraft.kind === "callout" ? "Callout text" : "Text annotation"}
            value={textDraft.value}
            maxLength={ANNOTATION_MUTATION_LIMITS.maxTextLength}
            onPointerDown={(event) => event.stopPropagation()}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) =>
              setTextDraft((current) =>
                current ? { ...current, value: event.target.value } : current,
              )
            }
            onBlur={(event) => {
              if (!leftForStyling(event)) commitTextDraft();
            }}
            onKeyDown={(event) => {
              event.stopPropagation();
              // Escape keeps the words too; an empty box goes.
              if (event.key === "Escape") {
                event.preventDefault();
                commitTextDraft();
                return;
              }
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                commitTextDraft();
              }
            }}
            onKeyUp={(event) => event.stopPropagation()}
            data-mark-font=""
            {...typedBoxInk(draftFrame)}
            style={{
              ...markFontVars(textStyle.textFormat),
              boxSizing: "border-box",
              width: "100%",
              height: "100%",
              resize: "none",
              overflow: "hidden",
              whiteSpace: "pre-wrap",
              overflowWrap: "break-word",
              wordBreak: "break-word",
              ...typedBoxLook(draftFrame),
              color: textStyle.color,
              padding: typedTextPadding({
                value: textDraft.value,
                boxWidthPx: draftBox.w,
                boxHeightPx: draftBox.h,
                fontSizePx: textStyle.widthPx,
                kind: textDraft.kind,
                format: textStyle.textFormat,
              }),
              fontFamily: "Helvetica, Arial, sans-serif",
              fontSize: `${textStyle.widthPx}px`,
              lineHeight: textLineHeight(textDraft.kind),
              ...textFormatStyle(textStyle.textFormat),
            }}
          />
        </div>
        );
      })() : null}

      {typedBox ? (
        <TextEditActions
          box={typedBox}
          leader={typedLeader}
          fontSizePx={typedText?.fontSizePx}
          canMoveUpDown={typedText ? boxHasRoomUpDown(typedText, typedBox) : undefined}
          scale={visualScreenToLocalScale}
          onCancel={() => {
            setTextDraft(null);
            setTextEdit(null);
          }}
          onKeep={() => {
            commitTextDraft();
            commitTextEdit();
          }}
        />
      ) : null}

      {canMutate &&
      isActivePage &&
      isMeasureTool(activeTool) &&
      activeTool !== "measure-angle" &&
      (calibrating || !pageScale) &&
      !scalePrompt &&
      !askingDepth &&
      typeof document !== "undefined"
        ? createPortal(
            // Survey's chip (PDFViewer .measure-no-scale-chip, marksHidden.css):
            // fixed above the bottom edge, at the window's own size, so the
            // page's zoom never shrinks it and the tool bar never covers it (#678).
            // On a phone it stands on the pinned tools (49px) over the dock, and
            // under a sheet (94), whose buttons it would cover.
            <div
              data-measure-scale-chip={pageKey}
              role="status"
              className="pointer-events-auto fixed left-1/2 bottom-[calc(env(safe-area-inset-bottom,0px)+72px)] z-[130] phone:bottom-[calc(var(--phone-dock-bar,46px)+57px)] phone:z-[90] inline-flex w-max max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-2.5 rounded-full border border-[var(--border-1)] bg-[var(--bg-elev-1)] py-1.5 pl-3 pr-1.5 text-[11px] leading-[13px] text-[var(--text-primary)] shadow-[0_6px_20px_rgba(0,0,0,0.28)]"
            >
              <span>{calibrating ? "Trace a known distance to set the scale." : "No scale set. Lengths read 1:1."}</span>
              {calibrating ? (
                <button
                  type="button"
                  aria-label="Stop calibrating"
                  data-plain-states
                  onClick={() => {
                    setCalibrating(false);
                    setPathDraft(null);
                    setPathHover(null);
                  }}
                  className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] pointer-coarse:h-9 pointer-coarse:w-9"
                >
                  <CloseIcon size={12} />
                </button>
              ) : (
                <button
                  type="button"
                  data-measure-set-scale-button=""
                  onClick={() => setScalePrompt({ draft: null })}
                  className="flex-none rounded-full bg-[var(--accent)] px-3 py-1 font-medium text-[var(--on-accent)] transition-colors duration-[var(--motion-state,150ms)] ease-[cubic-bezier(0.33,1,0.68,1)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-pressed)] active:duration-0"
                >
                  Set scale
                </button>
              )}
            </div>,
            document.body,
          )
        : null}

      {scalePrompt ? (
        <MeasureScaleDialog
          pageNumber={pageNumber}
          pageCount={pagesShown}
          lengthPt={
            scalePrompt.draft?.tool === "measure-length" && scalePrompt.draft.points.length === 2 && pageSizePt
              ? measuredValuePt("length", scalePrompt.draft.points, pageSizePt)
              : null
          }
          currentScale={pageScale}
          onApply={applyScale}
          onCalibrate={() => {
            scalePrompt.armLength?.();
            setCalibrating(true);
            setScalePrompt(null);
          }}
          onCancel={() => {
            setScalePrompt(null);
            setCalibrating(false);
          }}
        />
      ) : null}

      {shouldPaintAnnotations && walkthroughId ? (
        <MarkLinks walkthroughId={walkthroughId} annotations={annotations} readonly={readonly} pan={isPanTool} pageNumberOf={pageNumberOf} />
      ) : null}

      {shouldPaintAnnotations &&
      ((canSelect && showsPick && !isTextSelectMode) || (canMutate && isEraserTool && eraserMode === "entire"))
        ? <svg aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible", pointerEvents: "none", zIndex: 56 }}>
          {annotations.flatMap((annotation) => {
            const canEditMark = canTransformMark(annotation.id);
            if (
              (!canEditMark && !isSelectTool) ||
              // A Shapes or Text tool draws over a mark that is not picked, and Pan pans there.
              ((grabsPick || panHoldsPick) && !selectedAnnotationIds.has(annotation.id)) ||
              // The editor sits where the box is; let it take the clicks.
              annotation.id === textEditAnnotationId
            ) {
              return [];
            }
            const stroke = previewStroke(annotation);
            const paths = strokeHitPaths(stroke, pageRect.w, pageRect.h, cloudUnitScale);
            if (paths.length === 0) return [];
            return (
              <g
                key={savedMarkId(annotation.id)}
                data-pan-interactive={panHoldsPick ? "true" : undefined}
                style={{
                  // Survey: a pointer on a mark that can be picked, a move cross on the pick.
                  cursor:
                    showsPick && canEditMark && selectionGesture
                      ? "grabbing"
                      : showsPick && canEditMark && selectedAnnotationIds.has(annotation.id)
                        ? "move"
                        : "pointer",
                }}
                onPointerDown={
                  showsPick
                    ? (event) => {
                        // A right-click opens the menu; it never moves the mark.
                        if (event.button === 2) {
                          event.stopPropagation();
                          return;
                        }
                        if (!canEditMark) {
                          event.preventDefault();
                          event.stopPropagation();
                          if (!selectedAnnotationIds.has(annotation.id)) onSelectAnnotation(annotation.id);
                          return;
                        }
                        pressedMarkRef.current = annotation.id;
                        armMarkLongPress(event);
                        beginTransform(event, annotation, "move");
                      }
                    : undefined
                }
                onContextMenu={
                  showsPick && canEditMark
                    ? (event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        if (isBrowserFingerPress(event.nativeEvent)) return;
                        cancelMarkLongPress();
                        const pointerType = (event.nativeEvent as PointerEvent).pointerType;
                        openCanvasMenu(
                          {
                            x: event.clientX,
                            y: event.clientY,
                            touch: pointerType === "touch" || pointerType === "pen",
                          },
                          annotation.id,
                        );
                      }
                    : undefined
                }
                onDoubleClick={(event) => {
                  event.stopPropagation();
                  openMarkByDoubleClick(annotation, event);
                }}
                onPointerMove={(event) =>
                  handlePointerMove(
                    event as unknown as ReactPointerEvent<SVGSVGElement>,
                  )
                }
                onPointerUp={(event) =>
                  handlePointerUp(
                    event as unknown as ReactPointerEvent<SVGSVGElement>,
                  )
                }
                onPointerCancel={(event) =>
                  handlePointerCancel(
                    event as unknown as ReactPointerEvent<SVGSVGElement>,
                  )
                }
                onClick={
                  isEraserTool
                    ? (event) => {
                        event.stopPropagation();
                        if (!annotation.stroke.locked) onEraseAnnotation(annotation);
                      }
                    : undefined
                }
              >
                {paths.map((path, index) => (
                  <path
                    key={index}
                    data-stroke-hit-segment={`${annotation.id}:${index}`}
                    d={path.d}
                    fill={path.fill ? "transparent" : "none"}
                    fillRule={path.fill}
                    stroke="transparent"
                    strokeWidth={path.width + 2 * strokeHitSlop("mouse", visualScreenToLocalScale)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    pointerEvents="painted"
                  />
                ))}
              </g>
            );
          })}
        </svg>
        : null}

      {showsPick &&
      canEditSelected &&
      selectedAnnotation &&
      selectedLine &&
      !selectedLocked &&
      // Survey: a group pick shows no grabbers on its members, and Cmd / Ctrl
      // held leaves a line its plain frame.
      !suiteGroup &&
      !modifierMove ? (
        <>
        <StrokePointHandles kind="line"
          // A Length bends never, so it has no middle grabber.
          points={
            selectedStroke?.measure
              ? [selectedLine.start, selectedLine.end]
              : [selectedLine.start, selectedLine.end, selectedLine.peak]
          }
          scale={handleScale}
          look={lineLook}
          hidden={selectionGesture}
          onStart={(event, index) => {
            if (svgRef.current && startsNextLine(activeTool, event.pointerType, index)) {
              handlePointerDown(pressOnLayer(event as unknown as ReactPointerEvent<SVGSVGElement>, svgRef.current));
            } else beginTransform(event, selectedAnnotation, "line-handle", undefined, { index });
          }}
          onPointerMove={event => handlePointerMove(event as unknown as ReactPointerEvent<SVGSVGElement>)}
          onPointerUp={event => handlePointerUp(event as unknown as ReactPointerEvent<SVGSVGElement>)}
          onPointerCancel={event => handlePointerCancel(event)}
        />
        {selectedStroke?.measure?.kind === "length" ? (
          <DimensionHandles
            key={savedMarkId(selectedAnnotation.id)}
            stroke={selectedAnnotation.stroke}
            size={pageSizePt}
            pageWidth={pageRect.w}
            line={selectedLine}
            scale={handleScale}
            look={lineLook}
            hidden={selectionGesture}
            toPage={(clientX, clientY) => (svgRef.current ? clientPointInSvg(svgRef.current, clientX, clientY) : null)}
            onPreview={(stroke) => onPreviewStrokes(stroke ? new Map([[selectedAnnotation.id, stroke]]) : null)}
            onCommit={(stroke) => onUpdateAnnotation(savedAnnotation(selectedAnnotation), stroke)}
          />
        ) : null}
        </>
      ) : null}
      {textRangePicked && selectedAnnotation && !modifierMove ? (
        <TextRangeHandles
          key={savedMarkId(selectedAnnotation.id)}
          stroke={selectedAnnotation.stroke}
          pageKey={pageKey}
          width={pageRect.w}
          height={pageRect.h}
          scale={handleScale}
          look={frameLook}
          hidden={selectionGesture}
          onHold={setTextRangeHeld}
          toPage={(clientX, clientY) => (svgRef.current ? clientPointInSvg(svgRef.current, clientX, clientY) : null)}
          onPreview={(stroke) => onPreviewStrokes(stroke ? new Map([[selectedAnnotation.id, stroke]]) : null)}
          onCommit={(stroke) => onUpdateAnnotation(savedAnnotation(selectedAnnotation), stroke)}
        />
      ) : null}
      {showsPick && canEditSelected && selectedAnnotation && selectedStroke?.counter && pinDotOnly && !selectedLocked && !suiteGroup ? (
        <CounterTurnHandle
          key={savedMarkId(selectedAnnotation.id)}
          stroke={selectedAnnotation.stroke}
          width={pageRect.w}
          height={pageRect.h}
          scale={handleScale}
          screenScale={visualScreenToLocalScale}
          phone={phoneLook}
          grip={grip}
          hidden={selectionGesture}
          toPage={(clientX, clientY) => (svgRef.current ? clientPointInSvg(svgRef.current, clientX, clientY) : null)}
          pressOnMark={rotatePressOnMark}
          onPreview={(stroke) => onPreviewStrokes(stroke ? new Map([[selectedAnnotation.id, stroke]]) : null)}
          onCommit={(stroke) => onUpdateAnnotation(savedAnnotation(selectedAnnotation), stroke)}
        />
      ) : null}
      {showsPick &&
      canEditSelected &&
      selectedAnnotation &&
      selectedBBox &&
      !selectedLocked &&
      !suiteGroup &&
      !pinDotOnly &&
      selectedAnnotation.id !== textEditAnnotationId ? (
        <>
          <StrokeResizeHandles
            box={paddedSelectedBBox!}
            scale={handleScale}
            angle={frameAngle}
            corners={modifierMove ? [] : selectedResizeCorners}
            loneOutset={selectedHandleSpec?.loneOutset}
            edges={modifierMove ? false : selectedEdgeHandles}
            edgeHandleShape={selectedHandleSpec?.edgeHandleShape}
            edgeDotOutset={selectedHandleSpec?.edgeDotOutset}
            captured={transformSession?.mode === "resize" ? transformSession.handle : undefined}
            look={frameLook}
            hidden={selectionGesture}
            onStart={(event,key) => beginTransform(event, selectedAnnotation, "resize", key)}
            onPointerMove={event => handlePointerMove(event as unknown as ReactPointerEvent<SVGSVGElement>)}
            onPointerUp={event => handlePointerUp(event as unknown as ReactPointerEvent<SVGSVGElement>)}
            onPointerCancel={event => handlePointerCancel(event)}
          />
          {/* Survey w58: Cmd / Ctrl held hides the tip and bend grabbers too. */}
          {selectedTip && selectedKnee && !modifierMove ? (
            <StrokePointHandles
              kind="callout"
              points={[selectedTip, selectedKnee].map(p => ({ x: p.xPct * pageRect.w, y: p.yPct * pageRect.h }))}
              scale={handleScale}
              look={{ suite: true }}
              hidden={selectionGesture}
              onStart={(event, index) => beginTransform(event, selectedAnnotation, index === 0 ? "tip" : "knee")}
              onPointerMove={event => handlePointerMove(event as unknown as ReactPointerEvent<SVGSVGElement>)}
              onPointerUp={event => handlePointerUp(event as unknown as ReactPointerEvent<SVGSVGElement>)}
              onPointerCancel={event => handlePointerCancel(event)}
            />
          ) : null}
          {/* Survey w58 (SVGAnnotationLayer.jsx:10433): the corners hide too. */}
          {selectedPoly && !modifierMove ? (
            <PolyVertexHandles
              poly={selectedPoly}
              dragging={selectionGesture}
              scale={handleScale}
              suite
              hideAdd={modifierMove}
              focusedIndex={focusedVertexLive?.index ?? null}
              onCornerDown={(event, index) => {
                if (event.button !== 0) return;
                setVertexMenu(null);
                if (event.altKey) {
                  event.preventDefault();
                  event.stopPropagation();
                  deleteVertex(selectedAnnotation.id, index);
                  return;
                }
                setFocusedVertex({ annotationId: selectedAnnotation.id, index });
                beginTransform(event, selectedAnnotation, "vertex", undefined, { index });
              }}
              onCornerMenu={(point, index) => {
                // A long press began as a corner drag; the menu ends it unmoved.
                setTransformSession(null);
                setTransformPreview(null);
                setFocusedVertex({ annotationId: selectedAnnotation.id, index });
                setVertexMenu({ annotationId: selectedAnnotation.id, index, ...point });
              }}
              onAddDown={(event, side) => {
                if (event.button !== 0) return;
                const added = insertPolyPoint(selectedPoly, side, 0.5);
                const stroke = added && strokeWithPoly(selectedAnnotation.stroke, added, pageRect.w, pageRect.h);
                if (!stroke) return;
                setVertexMenu(null);
                setFocusedVertex({ annotationId: selectedAnnotation.id, index: side + 1 });
                beginTransform(event, selectedAnnotation, "vertex", undefined, {
                  index: side + 1,
                  stroke,
                });
              }}
              onPointerMove={(event) =>
                handlePointerMove(event as unknown as ReactPointerEvent<SVGSVGElement>)
              }
              onPointerUp={(event) =>
                handlePointerUp(event as unknown as ReactPointerEvent<SVGSVGElement>)
              }
              onPointerCancel={(event) =>
                handlePointerCancel(event)
              }
            />
          ) : null}
          {selectedPoly && vertexMenuLive ? (
            <VertexMenu poly={selectedPoly} pick={vertexPick} selectionTarget={() => selectionFrameRef.current} />
          ) : null}
          {!markTurns ? null : (
          <RotationHandle
            angle={frameAngle}
            onAngle={angle => {
              const next = transformStroke(selectedAnnotation.stroke, {kind:"rotate",angleDeg:angle-frameAngle,cx:center.x,cy:center.y},pageRect.w,pageRect.h);
              if (next) onUpdateAnnotation(selectedAnnotation,next);
            }}
            aria-label="Rotate stroke"
            data-selection-handle="rotate"
            data-pan-interactive="true"
            data-tip=""
            data-suite-handle=""
            className="selection-handle-hit"
            placeKey={rotatePlaceKey(paddedSelectedBBox!, frameAngle)}
            // KAL-968 (Drawboard): it hangs below the frame.
            frame={handleFrame(paddedSelectedBBox!, selectedRotationOffset)}
            toPage={framePoint}
            grip={grip}
            styleAt={(point) => ({
              ...rotateHandleStyle(point, handleScale, rotateLook),
              ...(selectionGesture ? { opacity: 0 } : null),
            })}
            onPointerDown={(event) => {
              if (rotatePressOnMark(event)) return;
              beginTransform(event, selectedAnnotation, "rotate");
            }}
            onPointerMove={(event) =>
              handlePointerMove(
                event as unknown as ReactPointerEvent<SVGSVGElement>,
              )
            }
            onPointerUp={(event) =>
              handlePointerUp(
                event as unknown as ReactPointerEvent<SVGSVGElement>,
              )
            }
            onPointerCancel={(event) =>
              handlePointerCancel(
                event as unknown as ReactPointerEvent<SVGSVGElement>,
              )
            }
          >
            <RotateGlyph angle={frameAngle} />
          </RotationHandle>
          )}
        </>
      ) : null}
      {showsPick && canSelect && paddedGroupBox && groupCenter && groupHandleSpec ? (
        <>
          {groupAllowed.resize ? (
            <StrokeResizeHandles
              box={paddedGroupBox}
              scale={handleScale}
              angle={0}
              corners={modifierMove ? [] : groupHandleSpec.corners}
              loneOutset={groupHandleSpec.loneOutset}
              edges={modifierMove ? false : groupHandleSpec.edges}
              edgeHandleShape={groupHandleSpec.edgeHandleShape}
              edgeDotOutset={groupHandleSpec.edgeDotOutset}
              captured={transformSession?.mode === "resize" ? transformSession.handle : undefined}
              look={groupFrameLook}
              hidden={selectionGesture}
              onStart={(event, key) => beginGroupTransform(event, "resize", key)}
              onPointerMove={(event) => handlePointerMove(event as unknown as ReactPointerEvent<SVGSVGElement>)}
              onPointerUp={(event) => handlePointerUp(event as unknown as ReactPointerEvent<SVGSVGElement>)}
              onPointerCancel={(event) => handlePointerCancel(event)}
            />
          ) : null}
          {groupAllowed.rotate ? (
            <RotationHandle
              angle={0}
              onAngle={(angle) => {
                if (!angle) return;
                const turn = { kind: "rotate", angleDeg: angle, cx: groupCenter.x, cy: groupCenter.y } as const;
                const moved = transformGroup(
                  groupMembers.map((member) => ({
                    id: member.id,
                    stroke: member.stroke as CanonicalAnnotationStroke,
                  })),
                  turn,
                  undefined,
                  pageRect.w,
                  pageRect.h,
                );
                const pdfMarks = pdfPick.count > 0 ? holdPick(walkthroughId, ["imported"], pageKey)?.mover : null;
                if (!moved || pdfMarks?.previewFrame?.(turn, pageRect) === false) {
                  pdfMarks?.cancel();
                  return;
                }
                const stepId = pdfMarks ? cryptoRandomUuid() : null;
                if (stepId) pdfMarks?.dropFrame?.(turn, pageRect, stepId);
                const changes = groupMembers.flatMap((member) => {
                  const stroke = moved.get(member.id);
                  return stroke ? [{ annotation: member, stroke: stroke as AnnotationStroke }] : [];
                });
                if (changes.length > 0) void onPartialErase(changes, stepId);
              }}
              aria-label="Rotate selection"
              data-selection-handle="rotate"
              data-pan-interactive="true"
              data-group-selection-handle=""
              data-tip=""
              data-suite-handle=""
              className="selection-handle-hit"
              placeKey={rotatePlaceKey(paddedGroupBox, 0)}
              frame={handleFrame(paddedGroupBox, groupHandleSpec.rotationOffset)}
              grip={grip}
              styleAt={(point) => ({
                ...rotateHandleStyle(point, handleScale, groupRotateLook),
                ...(selectionGesture ? { opacity: 0 } : null),
              })}
              onPointerDown={(event) => {
                if (rotatePressOnMark(event)) return;
                beginGroupTransform(event, "rotate");
              }}
              onPointerMove={(event) => handlePointerMove(event as unknown as ReactPointerEvent<SVGSVGElement>)}
              onPointerUp={(event) => handlePointerUp(event as unknown as ReactPointerEvent<SVGSVGElement>)}
              onPointerCancel={(event) => handlePointerCancel(event)}
            >
              <RotateGlyph />
            </RotationHandle>
          ) : null}
        </>
      ) : null}
      {boxZone ? (
        <div
          data-box-move-zone=""
          data-pan-interactive="true"
          style={{
            position: "absolute",
            left: boxZone.left,
            top: boxZone.top,
            width: boxZone.width,
            height: boxZone.height,
            transform: boxZone.angle ? `rotate(${boxZone.angle}deg)` : undefined,
            transformOrigin: "50% 50%",
            cursor: "move",
            pointerEvents: "auto",
            // Over the bare page; the marks (56) and Nodes sit higher.
            zIndex: 1,
          }}
          onPointerDown={(event) => {
            const lead = zoneMarks[0];
            if (event.button !== 0 || !lead) return;
            if (event.pointerType === "touch" || event.shiftKey) {
              // Not a move: hand the press to what lies under the zone.
              const zone = event.currentTarget;
              const below = document
                .elementsFromPoint(event.clientX, event.clientY)
                .find((element) => element !== zone);
              event.stopPropagation();
              below?.dispatchEvent(new PointerEvent("pointerdown", event.nativeEvent));
              return;
            }
            beginTransform(
              {
                pointerId: event.pointerId,
                pointerType: event.pointerType,
                isPrimary: event.isPrimary,
                clientX: event.clientX,
                clientY: event.clientY,
                ctrlKey: event.ctrlKey,
                metaKey: event.metaKey,
                shiftKey: false,
                altKey: false,
                preventDefault: () => event.preventDefault(),
                stopPropagation: () => event.stopPropagation(),
              },
              lead,
              "move",
            );
          }}
        />
      ) : null}
      {drawnGrip && gripBounds && !turnHandleShown ? (
        <MoveGrip
          {...drawnGrip}
          bounds={gripBounds}
          scale={visualScreenToLocalScale}
          handleScale={handleScale}
          phone={phoneLook}
          hidden={selectionGesture}
        />
      ) : null}
      {moveZone ? (
        <div
          data-modifier-move-zone=""
          style={{
            position: "absolute",
            left: moveZone.left,
            top: moveZone.top,
            width: moveZone.width,
            height: moveZone.height,
            transform: moveZone.angle ? `rotate(${moveZone.angle}deg)` : undefined,
            transformOrigin: "50% 50%",
            cursor: "move",
            touchAction: "none",
            pointerEvents: "auto",
            background: "transparent",
            // Above every mark's hit area (56); under the grabbers (66).
            zIndex: 65,
          }}
          onPointerDown={(event) => {
            // Only the primary button moves; any other press falls through.
            if (event.button !== 0) return;
            const lead = zoneMarks[0];
            if (!lead) return;
            setZonePointerId(event.pointerId);
            beginTransform(event, lead, "move");
          }}
          onPointerMove={(event) => handlePointerMove(event as unknown as ReactPointerEvent<SVGSVGElement>)}
          onPointerUp={(event) => {
            setZonePointerId(null);
            handlePointerUp(event as unknown as ReactPointerEvent<SVGSVGElement>);
          }}
          onPointerCancel={(event) => {
            setZonePointerId(null);
            handlePointerCancel(event);
          }}
          onLostPointerCapture={() => setZonePointerId(null)}
        />
      ) : null}
      {showsPick &&
      canEditSelected &&
      selectedAnnotation &&
      selectedStroke &&
      selectedBBox &&
      pickedInAll === 1 ? (
        <OwnMarksQuickBar
          walkthroughId={walkthroughId}
          marks={[selectedAnnotation]}
          frameRef={selectionFrameRef}
          visible={!selectionGesture && !textEdit}
          count={1 + nodePick.count}
          mark={quickBarMark(selectedAnnotation)}
          measure={pickedMeasure([selectedAnnotation])}
          onMeasure={(changes) => remeasurePick([selectedAnnotation], changes)}
          link={pickedLink(selectedAnnotation, walkthroughId, pageNumberOf)}
          audio={pickedAudio(selectedAnnotation, playingAudio)}
          onComment={openMarkComment(selectedAnnotation)}
          onStyle={(patch, meta) => restylePick([selectedAnnotation], patch, meta)}
          onDuplicate={() => onMarkCommand("duplicate", [selectedAnnotation])}
          onDelete={() => onMarkCommand("delete", [selectedAnnotation])}
          onProperties={
            isWebFeatureOn("properties-panel")
              ? () => setPropertiesPanelOpen(true)
              : undefined
          }
          onMore={(point) => openCanvasMenu(point, selectedAnnotation.id)}
        />
      ) : null}
      {/* Several picked marks get the same bar, as in Survey: how many, then
          what can be done to all of them. */}
      {showsPick && canEditSelected && groupBox ? (
        <OwnMarksQuickBar
          walkthroughId={walkthroughId}
          marks={groupMembers}
          frameRef={groupFrameRef}
          visible={!selectionGesture && !textEdit}
          count={groupMembers.length + pdfPick.count + nodePick.count}
          mark={quickBarPick(groupMembers, pdfPick)}
          measure={pickedMeasure(groupMembers)}
          onMeasure={(changes) => remeasurePick(groupMembers, changes)}
          onStyle={restyleGroup}
          onDuplicate={
            pdfPick.count > 0 && !pdfPick.copyable
              ? undefined
              : () => onMarkCommand("duplicate", groupMembers)
          }
          onDelete={groupLocked ? undefined : () => onMarkCommand("delete", groupMembers)}
          onProperties={
            isWebFeatureOn("properties-panel")
              ? () => setPropertiesPanelOpen(true)
              : undefined
          }
          onMore={groupMembers.length > 0 ? (point) => openCanvasMenu(point, groupMembers[0].id) : undefined}
        />
      ) : null}
      {blankPicker && pageActions?.onInsertBlankPage ? (
        <BlankPageDialog
          onClose={closeBlankPicker}
          onAdd={(position, size) => pageActions.onInsertBlankPage?.(pageKey, position, size)}
        />
      ) : null}
      {librarySave ? <MarkLibrarySaveDialog open payload={librarySave} onClose={() => setLibrarySave(null)} /> : null}
      {templatePicker && pageActions?.canInsertTemplatePage ? (
        <TemplatePageDialog
          onClose={closeTemplatePicker}
          onPick={(paper) => void addTemplatePage(pageActions, pageKey, paper)}
        />
      ) : null}
      {applyMarks ? (
        <ApplyToPagesDialog
          pageCount={pagesShown}
          sourcePage={pageNumber}
          markCount={applyMarks.length}
          onClose={() => setApplyMarks(null)}
          onApply={(pageNumbers) => onMarkCommand("apply-to-pages", applyMarks, { pageKey, pageNumbers })}
        />
      ) : null}
      {canvasMenu && (canvasMenuEnabled || grabsPick || panHoldsPick) && (canvasMenuItems.length > 0 || (canvasMenuQuickActions?.length ?? 0) > 0) ? (
        <CanvasContextMenu
          x={canvasMenu.x}
          y={canvasMenu.y}
          touch={canvasMenu.touch}
          selectionTarget={
            menuAnnotation && selectedAnnotationIds.has(menuAnnotation.id) ? () => groupFrameRef.current ?? selectionFrameRef.current : undefined
          }
          label={
            canvasMenu.annotationId
              ? menuTargets.length > 1
                ? `${menuTargets.length} annotations`
                : "Annotation"
              : "Page"
          }
          heading={canvasMenu.annotationId ? undefined : `Page ${pageNumber}`}
          groupLabel={importedPasteHint}
          quickActions={canvasMenuQuickActions}
          items={canvasMenuItems}
          onClose={closeCanvasMenu}
        />
      ) : null}
    </>
  );
}

// Same portal pattern as PinLayer's PortalToPageWrapper. MutationObserver keeps
// the target fresh without polling every animation frame for every PDF page.
function PortalToPageWrapper({
  floorId,
  pageIndex,
  children,
}: {
  floorId: string;
  pageIndex: number;
  children: React.ReactNode;
}) {
  const [portal, setPortal] = useState<{ el: HTMLElement; gen: number } | null>(null);
  const genRef = useRef(0);

  useEffect(() => {
    const key = `${floorId}:${pageIndex}`;
    let current: HTMLElement | null = null;
    const stop = watchPageWrappers((find) => {
      const el = find(key);
      if (el === current) return;
      current = el;
      if (el) {
        genRef.current += 1;
        setPortal({ el, gen: genRef.current });
      } else {
        setPortal(null);
      }
    });
    return () => {
      stop();
      setPortal(null);
    };
  }, [floorId, pageIndex]);

  if (!portal) return null;
  return createPortal(<Fragment key={portal.gen}>{children}</Fragment>, portal.el);
}

/** The bar over marks of yours, which starts with who made them. */
function OwnMarksQuickBar({
  walkthroughId,
  marks,
  ...bar
}: ComponentProps<typeof SelectionQuickBar> & { walkthroughId: string; marks: readonly AnnotationRecord[] }) {
  return <SelectionQuickBar {...bar} authors={useMarkAuthors(walkthroughId, marks)} />;
}

/** A curved polyline's preview bends through its corners (three or more). */
function curvedPreview(points: StrokePoint[], curved: boolean, width: number, height: number) {
  return curved && points.length >= 3 ? sampleSplinePercent(points, SPLINE_STEP, width, height) : points;
}

/** Survey keeps a box over 2 pt each way and a line over 3 pt (annotationCreationCommit.js). */
function bigEnoughShape(
  tool: ShapeToolId,
  start: StrokePoint,
  end: StrokePoint,
  page: { w: number; h: number },
  pageSizePt?: { width: number; height: number },
) {
  const unit = pageSizePt ? page.w / pageSizePt.width : 1;
  const dx = (Math.abs(end.xPct - start.xPct) * page.w) / unit;
  const dy = (Math.abs(end.yPct - start.yPct) * page.h) / unit;
  return tool === "shape-line" ? Math.hypot(dx, dy) > 3 : dx > 2 && dy > 2;
}

function openMarkComment(annotation: AnnotationRecord): (() => void) | undefined {
  const floorId = annotation.floor_id;
  if (!floorId) return undefined;
  // With no account the Comments panel opens and says what it needs, as Survey's.
  // A mark waiting for a connection is not on the server to comment on. One on
  // its way is by the time the words are typed, so the bar never grows a button.
  if (isPendingMarkId(annotation.walkthrough_id, annotation.id) && !isDeviceWalkthrough(annotation.walkthrough_id)) return undefined;
  return () => requestOpenComments({
    walkthroughId: annotation.walkthrough_id,
    annotationId: savedMarkId(annotation.id),
    floorId,
    pageIndex: annotation.pageIndex,
  });
}

/** Survey's Group / Ungroup rows (Nightly, flag "group-marks"). */
function groupMenuItems(
  targets: readonly AnnotationRecord[],
  onMarkCommand: (command: MarkCommand, targets: readonly AnnotationRecord[]) => void,
): CanvasMenuItem[] {
  if (!isWebFeatureOn("group-marks")) return [];
  const strokes = targets.map((annotation) => annotation.stroke);
  const plan = groupMenuPlan(strokes);
  // Group shows greyed when there is nothing to join; one whole group shows
  // only Ungroup.
  const oneGroup = isOneGroup(strokes);
  return [
    ...(plan.canGroup || !(plan.canUngroup || oneGroup)
      ? [{ label: "Group", icon: "group" as const, disabled: !plan.canGroup, onSelect: () => onMarkCommand("group", targets) }]
      : []),
    ...(plan.canUngroup || oneGroup ? [{ label: "Ungroup", icon: "ungroup" as const, disabled: !plan.canUngroup, onSelect: () => onMarkCommand("ungroup", targets) }] : []),
  ];
}

function arrangeMenuItems(
  targets: readonly AnnotationRecord[],
  onMarkCommand: (command: MarkCommand, targets: readonly AnnotationRecord[]) => void,
): CanvasMenuItem[] {
  if (targets.length < 2 || !isWebFeatureOn("align-marks")) return [];
  // A picked group counts as one mark (Survey).
  const movable = isOneGroup(targets.map((annotation) => annotation.stroke))
    ? 1
    : targets.filter((annotation) => !annotation.stroke.locked).length;
  return [
    {
      label: "Align",
      icon: "alignLeft",
      submenu: [
        ...ALIGN_MENU.map(({ mode, label }) => ({
          label,
          disabled: movable < 2,
          onSelect: () => onMarkCommand(`align-${mode}`, targets),
        })),
        ...DISTRIBUTE_MENU.map(({ mode, label }) => ({
          label,
          disabled: movable < 3,
          onSelect: () => onMarkCommand(`space-${mode}`, targets),
        })),
      ],
    },
  ];
}

/**
 * As in Survey, the Arrow tool draws a line whose end wears a head, so its
 * Ends pill can change both heads. Arrows drawn before keep their own kind.
 */
function drawnShapeKindTool(tool: NonNullable<LiveStroke["shapeTool"]>): ShapeToolId {
  if (tool === "hyperlink" || tool === "area-redact") return "shape-rect";
  return tool === "shape-arrow" ? "shape-line" : tool;
}
