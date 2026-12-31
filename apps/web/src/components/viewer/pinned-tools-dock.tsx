"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { pickImageToInsert } from "@/lib/inserted-image";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";
import { setImagePicker } from "@/vendor/survey-viewer/src/components/InsertImage";
import SurveyPinnedToolsDock from "@/vendor/survey-viewer/src/components/PinnedToolsDock";
import { useTooltip } from "@/vendor/survey-viewer/src/components/Tooltip";
import { requestPageComment } from "./comments/page-pins-store";
import { useCounterTool } from "./counter/counter-store";
import { setLaserOn, useLaserOn } from "./laser-switch";
import {
  getPinnedToolsStore,
  nodePinRef,
  readPinStyle,
  setPinNodeTypes,
  usePinnedTools,
  writePinStyle,
  type PinnedToolsApi,
  type PinnedToolsStore,
} from "./pinned-tools";
import { openToolRow } from "./stroke-layer/measure-tool";
import { getStrokeStyleStore, useStrokeStyles } from "./stroke-layer/stroke-style-store";
import { usePhoneWidth } from "./use-phone-width";
import type { ToolId } from "./viewer-toolbar";
import "./pinned-tools-dock.css";

const Dock = SurveyPinnedToolsDock as unknown as ComponentType<{
  api: PinnedToolsApi;
  tip: unknown;
  phone: boolean;
  store: PinnedToolsStore;
}>;
const NO_TEMPLATES: TemplateRecord[] = [];
const NO_NODE_TYPES: NodeTypeRecord[] = [];

/** Survey's pinned tools bar (KAL-990) over the walk's page area. */
export function PinnedToolsDock({
  walkthroughId,
  templates = NO_TEMPLATES,
  nodeTypes = NO_NODE_TYPES,
  activeTool,
  onToolChange,
  selectedNodeTypeId,
  onNodeTypeChange,
  store = getPinnedToolsStore(),
}: {
  walkthroughId?: string;
  templates?: TemplateRecord[];
  nodeTypes?: NodeTypeRecord[];
  activeTool: ToolId;
  onToolChange: (tool: ToolId) => void;
  selectedNodeTypeId: string | null;
  onNodeTypeChange: (nodeTypeId: string | null) => void;
  store?: PinnedToolsStore;
}) {
  const phone = usePhoneWidth();
  const tip = useTooltip();
  const laserOn = useLaserOn();
  const strokeStyles = useStrokeStyles();
  const counter = useCounterTool();
  const { placement, visible } = usePinnedTools(store);
  const [ownerToken] = useState(() => ({}));
  const areaRef = useRef<HTMLDivElement | null>(null);

  const api = useMemo<PinnedToolsApi>(() => {
    setPinNodeTypes([...nodeTypes, ...templates.flatMap((template) => template.nodeTypes)]);
    const strokeStore = getStrokeStyleStore();
    return {
      __ownerToken: ownerToken,
      lineStylePerTool: true,
      activeTool: laserOn ? "laser" : activeTool,
      lineBorderStyle: readPinStyle(strokeStyles, activeTool).lineStyle,
      setActiveTool: (tool: ToolId | "sticky-note") => {
        setLaserOn(false);
        if (tool !== "sticky-note") {
          onToolChange(tool);
          return;
        }
        // The Page comment pin: the Insert row's own button, which rides on Pan.
        openToolRow("insert");
        if (walkthroughId) requestPageComment(walkthroughId);
      },
      holdInsertRow: () => openToolRow("insert"),
      readToolStyle: (tool) => readPinStyle(strokeStore.getState(), tool),
      writeToolStyle: (tool, style) => writePinStyle(strokeStore, tool, style),
      node: nodePinRef(selectedNodeTypeId),
      pickNodeType: onNodeTypeChange,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- readToolStyle reads the Counter's store; a change must tell the bar.
  }, [activeTool, counter, laserOn, nodeTypes, onNodeTypeChange, onToolChange, ownerToken, selectedNodeTypeId, strokeStyles, templates, walkthroughId]);

  useEffect(() => {
    if (!walkthroughId) return undefined;
    setImagePicker(() =>
      pickImageToInsert(walkthroughId, (aim) => {
        setLaserOn(false);
        onToolChange(aim ? "select" : "pan");
      }),
    );
    return () => setImagePicker(null);
  }, [onToolChange, walkthroughId]);

  // Marks other parts of Walkthru look for, which Survey's bar doesn't carry:
  // it glides with the side panels (lib/panel-glide.ts), toasts stand clear of
  // it along the bottom, and on a phone the quick bar keeps off it.
  useLayoutEffect(() => {
    const dock = areaRef.current?.querySelector<HTMLElement>(".pinned-dock");
    if (!dock) return;
    dock.dataset.panelGlide = "move";
    dock.toggleAttribute("data-toast-bottom-chrome", phone || placement === "bottom");
    dock.toggleAttribute("data-viewer-occluder", phone);
  }, [phone, placement, visible]);

  return (
    <div ref={areaRef} data-testid="pinned-tools-area" className="pinned-tools-area">
      <Dock api={api} tip={tip} phone={phone} store={store} />
    </div>
  );
}
