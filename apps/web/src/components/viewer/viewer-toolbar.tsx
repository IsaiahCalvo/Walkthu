"use client";
import {useSelectedMarkHosts,selectedMarkHosts} from "./selection/selected-mark-host";
import {selectedMarkStyle} from "./selection/selected-mark-style";
import {runSelectedMarkCommand} from "./selection/selected-mark-commands";
import {toolTooltip} from "./survey/utils/toolShortcuts";

import { cloneElement, isValidElement, useEffect, useState, type HTMLAttributes, type ReactNode } from "react";
import {pointsToCanvasLength} from "./viewer-zoom-units";
import {isShapeToolButtonActive,resolveShapeToolPick} from "./survey/utils/cloudShapeTool";
import {MeasureMenuButton} from "./survey/measure-menu-button";
import {MeasureToolDock,isMeasureTool,type MeasureToolId} from "./measure-tool-dock";
import {TextMarkupToolbar} from "./text-markup/text-markup-toolbar";
import {useTextMarkupState} from "./text-markup/text-markup-store";
import {isToolGroupPressed} from "./survey/utils/toolbarToolPressed";
import { SurveyToolbarChrome } from "./survey/toolbar-chrome";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
  type WalkthroughStrokeSelectionStyle,
} from "@/lib/walkthrough-events";
import { useViewerActiveState } from "./viewer-active-state";
import { getStrokeStyleStore, useStrokeStyles } from "./stroke-layer/stroke-style-store";
import { useIsReadonly } from "./viewer-mode";
import type { ShapeToolId } from "./stroke-layer/shape-geometry";
import {
  onAnnotationHistoryState,
  requestAnnotationHistory,
  type UndoRedoAvailability,
} from "./stroke-layer/undo-command-bus";
import { useTooltip } from "./survey/tabs/Tooltip";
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
  | MeasureToolId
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
    | MeasureToolId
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
  {id:"shape-polygon",icon:"shape-polygon",label:"Polygon",ariaLabel:"Polygon tool"},
  {id:"shape-polyline",icon:"shape-polyline",label:"Polyline",ariaLabel:"Polyline tool"},
  {id:"measure-length",icon:"measure-length",label:"Length",ariaLabel:"Length tool"},
  {id:"measure-area",icon:"measure-area",label:"Area",ariaLabel:"Area tool"},
  { id: "text", icon: "survey-text", label: "Text", ariaLabel: "Text tool" },
  {
    id: "callout",
    icon: "survey-callout",
    label: "Callout",
    ariaLabel: "Callout tool",
  },
];

type Props = {
  activePage?:{floorId:string;pageIndex:number}|null;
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

export function ViewerToolIcon({ icon, selectionMode, size = 20 }: { icon: IconName; selectionMode?: SelectMode; size?: number }) {
  const selection=useSelectionSettings();
  const names: Record<IconName, string> = {
    "survey-select": "select", "survey-pan": "pan", "record-node": "record-node",
    "survey-pen": "pen", "survey-highlighter": "highlighter", "survey-eraser-ccw": "eraser",
    "measure-length":"measureLength", "measure-area":"measureArea", "shape-polygon":"polygon", "shape-polyline":"polyline",
    "shape-line": "line", "shape-arrow": "arrow", "shape-rect": "rect", "shape-ellipse": "ellipse",
    "survey-text": "textBox", "survey-callout": "callout",
  };
  if (icon === "record-node") return <svg viewBox="0 0 24 24" aria-hidden="true" style={{ width: size, height: size }}><circle cx="12" cy="12" r="7.2" fill="none" stroke="currentColor" strokeWidth="1.5"/><circle cx="12" cy="12" r="3.4" fill="currentColor"/></svg>;
  return <SurveyIcon name={icon === "survey-select" ? getSelectModeIconName(selectionMode ?? selection.mode) : names[icon]} size={size} />;
}

// SHARE-01 — Tools available in readonly share-link view. Owner-only mutation
// tools (place-node, pen, highlighter, eraser) are hidden.
// Diagnostic seam `[share:readonly-mutation-blocked]` covers the unlikely case
// of a programmatic dispatch slipping through.
const READONLY_VISIBLE_TOOLS: ReadonlySet<ToolId> = new Set(["select", "text-select", "pan"]);

const DRAW_TOOLS = VIEWER_TOOLS.filter((tool) =>
  (["pen", "highlighter", "eraser"] as ToolId[]).includes(tool.id),
);
const SHAPE_ORDER = ["shape-rect", "shape-ellipse", "shape-polygon", "shape-polyline", "shape-line", "shape-arrow"];
const SHAPE_TOOLS = VIEWER_TOOLS.filter((tool) => isShapeTool(tool.id)).sort((a,b)=>SHAPE_ORDER.indexOf(a.id)-SHAPE_ORDER.indexOf(b.id));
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
  const tip = useTooltip();
  return <span className="inline-flex shrink-0">
    {isValidElement<HTMLAttributes<HTMLElement>>(children)
      ? cloneElement(children, tip(label, "below"))
      : children}
  </span>;
}

function ToolbarToolButton({
  tool,
  activeTool,
  onClick,
  pressed,
}: {
  pressed?:boolean;
  tool: (typeof VIEWER_TOOLS)[number];
  activeTool: ToolId;
  onClick: (toolId: ToolId) => void;
}) {
  const isActive = pressed ?? (tool.id === activeTool || (tool.id === "select" && activeTool === "text-select"));
  return (
    <ToolButtonTooltip label={toolTooltip(tool.label,tool.id)}>
      <button
        type="button"
        onClick={event => {onClick(tool.id);if(tool.id==="shape-polygon"||tool.id==="shape-polyline")event.currentTarget.blur();}}
        data-tool-switch=""
        data-tool={tool.id}
        data-morph-icon={tool.id==="shape-rect"?"rect":tool.id==="shape-ellipse"?"ellipse":tool.id==="shape-line"?"line":tool.id==="shape-arrow"?"arrow":tool.id==="shape-polygon"?"polygon":tool.id==="shape-polyline"?"polyline":tool.id==="text"?"textBox":tool.id}
        data-active={isActive}
        aria-pressed={isActive}
        aria-label={tool.ariaLabel}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] data-[active=true]:bg-[var(--bg-elev-2)] data-[active=true]:text-[var(--accent)]"
      >
        {tool.id==="select"?<SurveyIcon name="selectGroup" size={16}/>:<ViewerToolIcon icon={tool.icon} size={16} />}
      </button>
    </ToolButtonTooltip>
  );
}

export function ViewerToolbar({
  activeTool,
  activePage,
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
  const textMarkup=useTextMarkupState(activeViewer.walkthroughId ?? "");
  const [scaleOpen,setScaleOpen]=useState(false);
  useEffect(()=>addWalkthroughEventListener("walkthrough.measure.scale.state.changed",({detail})=>{if(detail.walkthroughId===activeViewer.walkthroughId&&activePage?.floorId===detail.floorId&&activePage?.pageIndex===detail.pageIndex)setScaleOpen(detail.open||detail.calibrating);}),[activeViewer.walkthroughId,activePage?.floorId,activePage?.pageIndex]);
  const contextTool = (isSelectFamilyTool(activeTool) || activeTool === "pan") && selectedStrokeStyle ? (selectedStrokeStyle.toolbarGroup==="selection"?activeTool:selectedStrokeStyle.tool ?? activeTool) : activeTool;
  const activeGroup = isShapeTool(contextTool) || isMeasureTool(contextTool)
    ? "shapes"
    : DRAW_TOOLS.some((tool) => tool.id === contextTool)
      ? "draw"
      : TEXT_TOOLS.some((tool) => tool.id === contextTool)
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
    if (isShapeTool(toolId)) {
      const pick=resolveShapeToolPick(toolId.slice(6),strokeStyles.pen.lineStyle??"solid");
      if(pick.lineBorderStyle)getStrokeStyleStore().setPenStyle({lineStyle:pick.lineBorderStyle as "solid"|"cloud"});
      setLastShapeTool(toolId);
    }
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
  const hasSubRow = activeTool === "text-select" || (activeViewer.isActive && activeTool==="pan" && Boolean(textMarkup.selection)) || (coarse && activeTool === "select" && selection.mode === "lasso") || (!isReadonly && (activeGroup !== null || Boolean(selectedStrokeStyle)));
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
    <>
      {(selectedStrokeStyle?.tool==="text-markup" || activeTool==="text-select" || (activeTool==="pan"&&textMarkup.selection)) && activeViewer.walkthroughId ? <TextMarkupToolbar walkthroughId={activeViewer.walkthroughId} activeTool={activeTool} readOnly={isReadonly}/>:null}
      {coarse && activeTool === "select" ? <LassoTouchControls/> : null}
      {activeGroup === "node" ? <div className="mx-auto shrink-0">{nodeDock}</div> : null}
      {(isSelectFamilyTool(activeTool) || activeTool === "pan") && selectedStrokeStyle && selectedStrokeStyle.tool!=="text-markup" ? <StrokeStyleFlyout activeTool={activeTool}
        activeWalkthroughId={activeViewer.walkthroughId} ownsActiveViewer={activeViewer.isActive} selectedStyle={selectedStrokeStyle} /> : null}
      {isMeasureTool(activeTool)?<MeasureToolDock activeTool={activeTool}/>:null}
      {activeTool === "pen" || activeTool === "highlighter" || activeTool === "eraser" || activeTool === "text" || activeTool === "callout" || isShapeTool(activeTool)
        ? <AnnotationToolDock activeTool={activeTool} placement="command-bar" /> : null}
    </>
  ) : null;

  return <SurveyToolbarChrome readonly={isReadonly} portalTarget={subRowPortalTarget}
    history={!isReadonly?<UndoRedoControls walkthroughId={activeViewer.walkthroughId} ownsActiveViewer={activeViewer.isActive}/>:null}
    actions={actions}
    left={<>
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
{!isReadonly?<>                <ToolbarToolButton
                  tool={nodeTool}
                  activeTool={activeTool}
                  onClick={handleClick}
                />
</>:null}</>}
    groups={!isReadonly?<>                <ToolButtonTooltip label="Draw">
                  <button
                    type="button"
                    data-tool-switch=""
                    aria-label="Draw tools"
                    aria-pressed={isToolGroupPressed({activeTool,activeCategoryDropdown:null,group:"draw",toolIds:DRAW_TOOLS.map(tool=>tool.id)})}
                    onClick={() => handleClick(drawTool.id)}
                    className="flex h-7 w-7 items-center justify-center rounded-sm text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] aria-pressed:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)]"
                  >
                    <SurveyIcon name="drawGroup" size={16} />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip label="Shapes">
                  <button
                    type="button"
                    data-tool-switch=""
                    aria-label="Shape tools"
                    aria-pressed={isToolGroupPressed({activeTool:isMeasureTool(activeTool)?"shape-line":activeTool,activeCategoryDropdown:null,group:"shape",toolIds:SHAPE_TOOLS.map(tool=>tool.id)})}
                    onClick={() => handleClick(shapeTool.id)}
                    className="flex h-7 w-7 items-center justify-center rounded-sm text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] aria-pressed:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)]"
                  >
                    <SurveyIcon name="shapes" size={16} />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip label="Text">
                  <button
                    type="button"
                    data-tool-switch=""
                    aria-label="Text tools"
                    aria-pressed={isToolGroupPressed({activeTool,activeCategoryDropdown:null,group:"review",toolIds:TEXT_TOOLS.map(tool=>tool.id)})}
                    onClick={() => handleClick(textTool.id)}
                    className="flex h-7 w-7 items-center justify-center rounded-sm text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] aria-pressed:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)]"
                  >
                    <SurveyIcon name="scanText" size={16} />
                  </button>
                </ToolButtonTooltip>
</>:null}
    loadout={isSelectFamilyTool(activeTool)&&!activeGroup?<SelectionModeControls onChange={mode=>{selectionModeStore.set({mode});onToolChange(getSelectFamilyTransition(mode).activeTool);}}/>:activeGroup==="draw"||activeGroup==="shapes"||activeGroup==="text"?<div data-chrome-subtools-host="true" className="flex items-center gap-1.5">{(activeGroup==="draw"?DRAW_TOOLS:activeGroup==="shapes"?SHAPE_TOOLS:TEXT_TOOLS).map(tool=><span key={tool.id} data-chrome-subtools-host="true" className="contents">
      <ToolbarToolButton tool={tool} activeTool={activeTool} pressed={isShapeTool(tool.id)?!isMeasureTool(activeTool)&&isShapeToolButtonActive(tool.id.slice(6),activeTool.startsWith("shape-")?activeTool.slice(6):activeTool,strokeStyles.pen.lineStyle??"solid"):undefined} onClick={handleClick}/>
      {activeGroup==="shapes"&&tool.id==="shape-polygon"?<ToolButtonTooltip label="Cloud"><button type="button" data-tool-switch="" data-morph-icon="shapeCloud" aria-label="Cloud tool" aria-pressed={isShapeToolButtonActive("cloud",activeTool.startsWith("shape-")?activeTool.slice(6):activeTool,strokeStyles.pen.lineStyle??"solid")} onClick={()=>{getStrokeStyleStore().setPenStyle({lineStyle:"cloud",widthPx:pointsToCanvasLength(2.5)});setLastShapeTool("shape-rect");onToolChange("shape-rect");}} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)]"><SurveyIcon name="shapeCloud" size={16}/></button></ToolButtonTooltip>:null}
    </span>)}{activeGroup==="shapes"?<MeasureMenuButton mode={isMeasureTool(activeTool)?(activeTool==="measure-area"?"area":"length"):null} scaleOpen={scaleOpen} onPick={mode=>{const tool=mode==="area"?"measure-area":"measure-length";setLastShapeTool(tool);onToolChange(tool);}} onScale={activePage&&activeViewer.walkthroughId?()=>dispatchWalkthroughEvent("walkthrough.measure.scale.requested",{walkthroughId:activeViewer.walkthroughId!,...activePage}):undefined}/>:null}</div>:null}
    extras={!isReadonly?<>                <ToolButtonTooltip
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
                </ToolButtonTooltip></>:null}
    formatting={subRow}
  />;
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
    <div data-undo-redo-controls="true" className="flex items-center" style={{gap:"var(--chrome-tool-gap, 6px)"}}>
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
              className="flex h-7 w-7 items-center justify-center rounded-sm text-[var(--text-muted)] transition-colors enabled:hover:bg-[var(--bg-elev-2)] enabled:hover:text-[var(--text-secondary)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <SurveyIcon name={direction} size={14}/>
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
  const selectedTool=selectedStyle.toolbarGroup==="selection"?"pen":selectedStyle.tool==="text-markup"?"pen":selectedStyle.tool??selectedStyle.kind;
  const drawingTool=isMeasureTool(selectedTool)?(selectedTool==="measure-area"?"shape-polygon":"shape-line"):selectedTool;
  return <div data-testid="stroke-style-panel" data-toolbar-settings-row="true" style={{display:"contents"}}>
    <AnnotationToolDock activeTool={drawingTool} placement="command-bar"
      styleOverride={{ ...selectedStyle, opacity: selectedStyle.opacity ?? 1 }}
      onStyleChange={(patch,meta) => {
        if(ownsActiveViewer&&activeWalkthroughId){const hosts=selectedMarkHosts(activeWalkthroughId);if(hosts.some(host=>host.kind==="imported")){if(meta?.phase!=="preview")void runSelectedMarkCommand(hosts,drawingTool==="text"||drawingTool==="callout"?{type:"text",patch:{color:patch.color,opacity:patch.opacity,fontSizePx:patch.widthPx,format:patch.textFormat,lineStyle:patch.lineStyle}}:{type:"paint",patch:{...(patch.color===undefined?{}:{color:patch.color}),...(patch.widthPx===undefined?{}:{widthPx:patch.widthPx}),...(patch.opacity===undefined?{}:{opacity:patch.opacity}),...(patch.lineStyle===undefined?{}:{lineStyle:patch.lineStyle}),...(patch.shapeStyle?.cloudIntensity===undefined?{}:{cloudIntensity:patch.shapeStyle.cloudIntensity}),...(patch.shapeStyle?.fillColor===undefined?{}:{fillColor:patch.shapeStyle.fillColor}),...(patch.shapeStyle?.fillOpacity===undefined?{}:{fillOpacity:patch.shapeStyle.fillOpacity})}});return;}}
        if (ownsActiveViewer && activeWalkthroughId) dispatchWalkthroughEvent("walkthrough.stroke.style.requested", { walkthroughId: activeWalkthroughId, patch, ...(meta?.phase === "preview" ? {preview:true} : {}) });
      }} />
  </div>;
}

function useSelectedStrokeStyle(
  walkthroughId: string | null,
  isActive: boolean,
): WalkthroughStrokeSelectionStyle | null {
  const hosts=useSelectedMarkHosts(walkthroughId??"");
  const sharedStyle=selectedMarkStyle(hosts);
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
  if(isActive&&sharedStyle)return sharedStyle;
  return isActive &&
    walkthroughId &&
    selectionState?.walkthroughId === walkthroughId
    ? selectionState.style
    : null;
}
