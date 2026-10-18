"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
  type WalkthroughStrokeSelectionStyle,
} from "@/lib/walkthrough-events";
import { useViewerActiveState } from "./viewer-active-state";
import { useStrokeStyles } from "./stroke-layer/stroke-style-store";
import { useIsReadonly } from "./viewer-mode";
import type { ShapeToolId } from "./stroke-layer/shape-geometry";
import {
  onAnnotationHistoryState,
  requestAnnotationHistory,
  type UndoRedoAvailability,
} from "./stroke-layer/undo-command-bus";
import { SurveyIcon } from "./survey/SurveyIcon";
import {SelectionModeControls,LassoTouchControls} from "./survey/selection-mode-controls";
import {selectionModeStore,useSelectionSettings} from "./survey/selection-mode-store";
import {getSelectModeIconName,getSelectFamilyTransition,isSelectFamilyTool,type SelectMode} from "./survey/utils/selectModes";
import { AnnotationToolDock } from "./annotation-tool-dock";
import { isShapeTool } from "./stroke-layer/shape-geometry";
import {
  captureFavoriteToolPreset,
  favoriteToolPresetMatches,
  getFavoriteToolsStore,
  useFavoriteTools,
} from "./favorite-tools-store";

export type ToolId =
  | "select"
  | "text-select"
  | "pan"
  | "place-node"
  | "pen"
  | "highlighter"
  | "eraser"
  | "text"
  | "callout"
  | ShapeToolId;

export const VIEWER_TOOLS: Array<{
  id: ToolId;
  icon:
    | "survey-select"
    | "survey-pan"
    | "record-node"
    | "survey-pen"
    | "survey-highlighter"
    | "survey-eraser-ccw"
    | "survey-text"
    | "survey-callout"
    | ShapeToolId;
  label: string;
  ariaLabel: string;
}> = [
  {
    id: "select",
    icon: "survey-select",
    label: "Select",
    ariaLabel: "Select tool",
  },
  { id: "pan", icon: "survey-pan", label: "Pan", ariaLabel: "Pan tool" },
  {
    id: "place-node",
    icon: "record-node",
    label: "Node",
    ariaLabel: "Node tool",
  },
  { id: "pen", icon: "survey-pen", label: "Pen", ariaLabel: "Pen tool" },
  {
    id: "highlighter",
    icon: "survey-highlighter",
    label: "Highlighter",
    ariaLabel: "Highlighter tool",
  },
  {
    id: "eraser",
    icon: "survey-eraser-ccw",
    label: "Eraser",
    ariaLabel: "Eraser tool",
  },
  {
    id: "shape-line",
    icon: "shape-line",
    label: "Line",
    ariaLabel: "Line tool",
  },
  {
    id: "shape-arrow",
    icon: "shape-arrow",
    label: "Arrow",
    ariaLabel: "Arrow tool",
  },
  {
    id: "shape-rect",
    icon: "shape-rect",
    label: "Rectangle",
    ariaLabel: "Rectangle tool",
  },
  {
    id: "shape-ellipse",
    icon: "shape-ellipse",
    label: "Ellipse",
    ariaLabel: "Ellipse tool",
  },
  { id: "text", icon: "survey-text", label: "Text", ariaLabel: "Text tool" },
  {
    id: "callout",
    icon: "survey-callout",
    label: "Callout",
    ariaLabel: "Callout tool",
  },
];

type Props = {
  activeTool: ToolId;
  onToolChange: (tool: ToolId) => void;
  actions?: ReactNode;
  nodeDock?: ReactNode;
  selectedNodeTypeId?: string | null;
  subRowPortalTarget?: HTMLElement | null;
};

type IconName = (typeof VIEWER_TOOLS)[number]["icon"];

function lineAttrs() {
  return {
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    strokeWidth: 1.5,
  };
}

export function ViewerToolIcon({ icon,selectionMode }: { icon: IconName; selectionMode?:SelectMode }) {
  const selection=useSelectionSettings();
  const names: Record<IconName, string> = {
    "survey-select": "select", "survey-pan": "pan", "record-node": "record-node",
    "survey-pen": "pen", "survey-highlighter": "highlighter", "survey-eraser-ccw": "eraser",
    "shape-line": "line", "shape-arrow": "arrow", "shape-rect": "rect", "shape-ellipse": "ellipse",
    "survey-text": "textBox", "survey-callout": "callout",
  };
  if (icon === "record-node") return <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5"><circle cx="12" cy="12" r="7.2" fill="none" stroke="currentColor" strokeWidth="1.5"/><circle cx="12" cy="12" r="3.4" fill="currentColor"/></svg>;
  return <SurveyIcon name={icon === "survey-select" ? getSelectModeIconName(selectionMode ?? selection.mode) : names[icon]} size={20} />;
}

// SHARE-01 — Tools available in readonly share-link view. Owner-only mutation
// tools (place-node, pen, highlighter, eraser) are hidden.
// Diagnostic seam `[share:readonly-mutation-blocked]` covers the unlikely case
// of a programmatic dispatch slipping through.
const READONLY_VISIBLE_TOOLS: ReadonlySet<ToolId> = new Set(["select", "text-select", "pan"]);

const DRAW_TOOLS = VIEWER_TOOLS.filter((tool) =>
  (["pen", "highlighter", "eraser"] as ToolId[]).includes(tool.id),
);
const SHAPE_TOOLS = VIEWER_TOOLS.filter((tool) => isShapeTool(tool.id));
const TEXT_TOOLS = VIEWER_TOOLS.filter((tool) =>
  (["text", "callout"] as ToolId[]).includes(tool.id),
);

function ToolButtonTooltip({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [anchor, setAnchor] = useState<{ left: number; top: number } | null>(
    null,
  );
  const show = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    setAnchor({ left: rect.left + rect.width / 2, top: rect.bottom + 8 });
  };

  return (
    <span
      className="inline-flex shrink-0"
      onMouseEnter={(event) => show(event.currentTarget)}
      onMouseLeave={() => setAnchor(null)}
      onFocusCapture={(event) => show(event.currentTarget)}
      onBlurCapture={() => setAnchor(null)}
    >
      {children}
      {anchor && typeof document !== "undefined"
        ? createPortal(
            <span
              role="tooltip"
              className="pointer-events-none fixed z-[999999] -translate-x-1/2 whitespace-nowrap rounded border border-[#2a3140] bg-[#1e1e1e] px-2 py-1 text-[11px] font-medium text-[#e8e2d4] shadow-[0_4px_16px_rgba(0,0,0,0.6)]"
              style={anchor}
            >
              {label}
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}

function ToolbarToolButton({
  tool,
  activeTool,
  onClick,
}: {
  tool: (typeof VIEWER_TOOLS)[number];
  activeTool: ToolId;
  onClick: (toolId: ToolId) => void;
}) {
  const isActive = tool.id === activeTool || (tool.id === "select" && activeTool === "text-select");
  return (
    <ToolButtonTooltip label={tool.label}>
      <button
        type="button"
        onClick={() => onClick(tool.id)}
        data-tool-switch=""
        data-tool={tool.id}
        data-active={isActive}
        aria-label={tool.ariaLabel}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] data-[active=true]:bg-[var(--bg-elev-2)] data-[active=true]:text-[var(--accent)]"
      >
        <ViewerToolIcon icon={tool.icon} />
      </button>
    </ToolButtonTooltip>
  );
}

export function ViewerToolbar({
  activeTool,
  onToolChange,
  actions,
  nodeDock,
  selectedNodeTypeId = null,
  subRowPortalTarget,
}: Props) {
  const isReadonly = useIsReadonly();
  const activeViewer = useViewerActiveState();
  const strokeStyles = useStrokeStyles();
  const favoriteTools = useFavoriteTools();
  const favoriteStore = getFavoriteToolsStore();
  const selection=useSelectionSettings();
  const [coarse,setCoarse]=useState(false);
  useEffect(()=>{
    const media=window.matchMedia?.("(pointer: coarse)");
    if(!media)return;
    const update=()=>setCoarse(media.matches);update();media.addEventListener("change",update);
    return()=>media.removeEventListener("change",update);
  },[]);
  const [lastDrawTool, setLastDrawTool] = useState<ToolId>("pen");
  const [lastShapeTool, setLastShapeTool] = useState<ToolId>("shape-rect");
  const [lastTextTool, setLastTextTool] = useState<ToolId>("text");
  const selectedStrokeStyle = useSelectedStrokeStyle(
    activeViewer.walkthroughId,
    activeViewer.isActive,
  );
  const activeGroup = isShapeTool(activeTool)
    ? "shapes"
    : DRAW_TOOLS.some((tool) => tool.id === activeTool)
      ? "draw"
      : TEXT_TOOLS.some((tool) => tool.id === activeTool)
        ? "text"
      : activeTool === "place-node"
        ? "node"
        : null;

  function handleClick(toolId: ToolId) {
    if(toolId === "select")toolId=getSelectFamilyTransition(selection.mode).activeTool;
    if (isReadonly && !READONLY_VISIBLE_TOOLS.has(toolId)) {
      console.warn("[share:readonly-mutation-blocked]", {
        attemptedAction: `tool:${toolId}`,
      });
      return;
    }
    if (DRAW_TOOLS.some((tool) => tool.id === toolId)) setLastDrawTool(toolId);
    if (isShapeTool(toolId)) setLastShapeTool(toolId);
    if (TEXT_TOOLS.some((tool) => tool.id === toolId)) setLastTextTool(toolId);
    onToolChange(toolId);
  }

  const panTool = VIEWER_TOOLS.find((tool) => tool.id === "pan")!;
  const selectTool = VIEWER_TOOLS.find((tool) => tool.id === "select")!;
  const nodeTool = VIEWER_TOOLS.find((tool) => tool.id === "place-node")!;
  const drawTool =
    VIEWER_TOOLS.find((tool) => tool.id === lastDrawTool) ?? DRAW_TOOLS[0];
  const shapeTool =
    VIEWER_TOOLS.find((tool) => tool.id === lastShapeTool) ?? SHAPE_TOOLS[0];
  const textTool =
    VIEWER_TOOLS.find((tool) => tool.id === lastTextTool) ?? TEXT_TOOLS[0];
  const hasSubRow = (coarse && activeTool === "select" && selection.mode === "lasso") || (!isReadonly && (activeGroup !== null || Boolean(selectedStrokeStyle)));
  const activeFavorite = captureFavoriteToolPreset(
    activeTool,
    strokeStyles,
    selectedNodeTypeId,
    "active-tool-preview",
  );
  const activeToolIsPinned = favoriteTools.favorites.some((favorite) =>
    favoriteToolPresetMatches(favorite, activeFavorite),
  );

  const subRow = hasSubRow ? (
    <div data-testid="viewer-tool-subrow" className="flex min-h-[34px] min-w-0 items-center justify-center-safe overflow-x-auto overflow-y-hidden border-b border-[var(--border-1)] bg-[var(--bg-elev-1)] px-3 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {coarse && activeTool === "select" ? <LassoTouchControls/> : null}
      {activeGroup === "node" ? <div className="mx-auto shrink-0">{nodeDock}</div> : null}
      {(isSelectFamilyTool(activeTool) || activeTool === "pan") && selectedStrokeStyle ? <StrokeStyleFlyout activeTool={activeTool}
        activeWalkthroughId={activeViewer.walkthroughId} ownsActiveViewer={activeViewer.isActive} selectedStyle={selectedStrokeStyle} /> : null}
      {activeTool === "pen" || activeTool === "highlighter" || activeTool === "eraser" || activeTool === "text" || activeTool === "callout" || isShapeTool(activeTool)
        ? <AnnotationToolDock activeTool={activeTool} placement="command-bar" /> : null}
    </div>
  ) : null;

  return (
    <div
      data-testid="viewer-toolbar"
      data-readonly={isReadonly ? "true" : "false"}
      className="relative z-50 shrink-0 border-b border-[var(--border-1)] bg-[var(--bg-chrome)]"
    >
      <div className="grid h-12 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3">
        <div className="flex items-center">
          {!isReadonly ? (
            <UndoRedoControls
              walkthroughId={activeViewer.walkthroughId}
              ownsActiveViewer={activeViewer.isActive}
            />
          ) : null}
        </div>

        <div className="flex h-full min-w-0 items-center overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="mx-auto flex min-w-max items-center gap-0.5">
            <ToolbarToolButton
              tool={panTool}
              activeTool={activeTool}
              onClick={handleClick}
            />
            <ToolbarToolButton
              tool={selectTool}
              activeTool={activeTool}
              onClick={handleClick}
            />
            {isSelectFamilyTool(activeTool) ? <SelectionModeControls onChange={mode=>{
              selectionModeStore.set({mode});
              onToolChange(getSelectFamilyTransition(mode).activeTool);
            }}/> : null}
            {!isReadonly ? (
              <>
                <ToolbarToolButton
                  tool={nodeTool}
                  activeTool={activeTool}
                  onClick={handleClick}
                />
                <span className="mx-1 h-5 w-px bg-[var(--border-1)]" />
                <ToolButtonTooltip label="Draw">
                  <button
                    type="button"
                    data-tool-switch=""
                    aria-label="Draw tools"
                    aria-pressed={activeGroup === "draw"}
                    onClick={() => handleClick(drawTool.id)}
                    className="flex h-9 w-9 items-center justify-center rounded-sm text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] aria-pressed:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)]"
                  >
                    <SurveyIcon name="drawGroup" size={20} />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip label="Shapes">
                  <button
                    type="button"
                    data-tool-switch=""
                    aria-label="Shape tools"
                    aria-pressed={activeGroup === "shapes"}
                    onClick={() => handleClick(shapeTool.id)}
                    className="flex h-9 w-9 items-center justify-center rounded-sm text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] aria-pressed:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)]"
                  >
                    <SurveyIcon name="shapes" size={20} />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip label="Text">
                  <button
                    type="button"
                    data-tool-switch=""
                    aria-label="Text tools"
                    aria-pressed={activeGroup === "text"}
                    onClick={() => handleClick(textTool.id)}
                    className="flex h-9 w-9 items-center justify-center rounded-sm text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] aria-pressed:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)]"
                  >
                    <SurveyIcon name="scanText" size={20} />
                  </button>
                </ToolButtonTooltip>
                {activeGroup === "draw" || activeGroup === "shapes" || activeGroup === "text" ? <>
                  <span className="mx-1 h-5 w-px bg-[var(--border-1)]" />
                  {(activeGroup === "draw" ? DRAW_TOOLS : activeGroup === "shapes" ? SHAPE_TOOLS : TEXT_TOOLS).map(tool =>
                    <ToolbarToolButton key={tool.id} tool={tool} activeTool={activeTool} onClick={handleClick} />)}
                </> : null}
                <span className="mx-1 h-5 w-px bg-[var(--border-1)]" />
                <ToolButtonTooltip
                  label={
                    activeToolIsPinned
                      ? "Current tool is pinned"
                      : "Pin current tool"
                  }
                >
                  <button
                    type="button"
                    aria-label={
                      activeToolIsPinned
                        ? "Current tool is pinned"
                        : "Pin current tool"
                    }
                    aria-pressed={activeToolIsPinned}
                    onClick={() =>
                      favoriteStore.addFavorite(
                        captureFavoriteToolPreset(
                          activeTool,
                          strokeStyles,
                          selectedNodeTypeId,
                        ),
                      )
                    }
                    className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] aria-pressed:text-[var(--accent)]"
                  >
                    <PinFavoriteIcon />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip
                  label={
                    favoriteTools.visible
                      ? "Hide pinned tools"
                      : "Show pinned tools"
                  }
                >
                  <button
                    type="button"
                    aria-label={
                      favoriteTools.visible
                        ? "Hide pinned tools"
                        : "Show pinned tools"
                    }
                    aria-pressed={favoriteTools.visible}
                    onClick={() => favoriteStore.toggleVisible()}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] aria-pressed:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)]"
                  >
                    <FavoriteDockIcon />
                  </button>
                </ToolButtonTooltip>
              </>
            ) : null}
          </div>
        </div>

        <div className="flex items-center justify-end">{actions}</div>
      </div>

      {subRowPortalTarget === undefined
        ? subRow
        : subRowPortalTarget && subRow
          ? createPortal(subRow, subRowPortalTarget)
          : null}
    </div>
  );
}

function PinFavoriteIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
      <path d="m8 4 8 0-1.4 5.1 2.9 2.9H6.5l2.9-2.9L8 4Z" {...lineAttrs()} />
      <line x1="12" y1="12" x2="12" y2="20" {...lineAttrs()} />
      <line x1="18" y1="17" x2="22" y2="17" {...lineAttrs()} />
      <line x1="20" y1="15" x2="20" y2="19" {...lineAttrs()} />
    </svg>
  );
}

function FavoriteDockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
      <rect x="3" y="5" width="18" height="14" rx="3" {...lineAttrs()} />
      <circle cx="8" cy="12" r="1.4" fill="currentColor" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      <circle cx="16" cy="12" r="1.4" fill="currentColor" />
    </svg>
  );
}

function UndoRedoControls({
  walkthroughId,
  ownsActiveViewer,
}: {
  walkthroughId: string | null;
  ownsActiveViewer: boolean;
}) {
  const [historyState, setHistoryState] = useState<{
    walkthroughId: string;
    availability: UndoRedoAvailability;
  } | null>(null);
  useEffect(() => {
    if (!walkthroughId || !ownsActiveViewer) return;
    return onAnnotationHistoryState(walkthroughId, (availability) => {
      setHistoryState({ walkthroughId, availability });
    });
  }, [ownsActiveViewer, walkthroughId]);
  const availability =
    ownsActiveViewer && historyState?.walkthroughId === walkthroughId
      ? historyState.availability
      : { canUndo: false, canRedo: false, busy: false };

  return (
    <div className="flex items-center gap-0.5 border-r border-[var(--border-1)] pr-2">
      {(["undo", "redo"] as const).map((direction) => {
        const available =
          direction === "undo" ? availability.canUndo : availability.canRedo;
        const disabled =
          !walkthroughId ||
          !ownsActiveViewer ||
          availability.busy ||
          !available;
        const label = direction === "undo" ? "Undo" : "Redo";
        return (
          <ToolButtonTooltip key={direction} label={label}>
            <button
              type="button"
              aria-label={label}
              data-action={direction}
              disabled={disabled}
              onClick={() => {
                if (!disabled && walkthroughId) {
                  requestAnnotationHistory(walkthroughId, direction);
                }
              }}
              className="flex h-9 w-9 items-center justify-center rounded-sm text-[var(--text-muted)] transition-colors enabled:hover:bg-[var(--bg-elev-2)] enabled:hover:text-[var(--text-secondary)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="h-3.5 w-3.5"
              >
                <path
                  d={
                    direction === "undo"
                      ? "M9 14L5 10L9 6"
                      : "M15 14L19 10L15 6"
                  }
                  {...lineAttrs()}
                  strokeWidth={2}
                />
                <path
                  d={
                    direction === "undo"
                      ? "M5 10H16C18.2091 10 20 11.7909 20 14C20 16.2091 18.2091 18 16 18H15"
                      : "M19 10H8C5.79086 10 4 11.7909 4 14C4 16.2091 5.79086 18 8 18H9"
                  }
                  {...lineAttrs()}
                  strokeWidth={2}
                />
              </svg>
            </button>
          </ToolButtonTooltip>
        );
      })}
    </div>
  );
}

function StrokeStyleFlyout({ activeWalkthroughId, ownsActiveViewer, selectedStyle }: {
  activeTool: ToolId; activeWalkthroughId: string | null; ownsActiveViewer: boolean;
  selectedStyle: WalkthroughStrokeSelectionStyle | null;
}) {
  if (!selectedStyle) return null;
  return <div data-testid="stroke-style-panel">
    <AnnotationToolDock activeTool={selectedStyle.tool ?? selectedStyle.kind} placement="command-bar"
      styleOverride={{ ...selectedStyle, opacity: selectedStyle.opacity ?? 1 }}
      onStyleChange={(patch,meta) => {
        if (ownsActiveViewer && activeWalkthroughId) dispatchWalkthroughEvent("walkthrough.stroke.style.requested", { walkthroughId: activeWalkthroughId, patch, ...(meta?.phase === "preview" ? {preview:true} : {}) });
      }} />
  </div>;
}

function useSelectedStrokeStyle(
  walkthroughId: string | null,
  isActive: boolean,
): WalkthroughStrokeSelectionStyle | null {
  const [selectionState, setSelectionState] = useState<{
    walkthroughId: string;
    style: WalkthroughStrokeSelectionStyle | null;
  } | null>(null);
  useEffect(
    () =>
      addWalkthroughEventListener(
        "walkthrough.stroke.selectionStyle.changed",
        ({ detail }) => {
          setSelectionState({
            walkthroughId: detail.walkthroughId,
            style: detail.selection,
          });
        },
      ),
    [],
  );
  return isActive &&
    walkthroughId &&
    selectionState?.walkthroughId === walkthroughId
    ? selectionState.style
    : null;
}
