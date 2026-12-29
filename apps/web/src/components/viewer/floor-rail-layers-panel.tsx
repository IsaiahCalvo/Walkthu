"use client";

import { useEffect, type ComponentType } from "react";
import type { AnnotationLayerState } from "@/lib/annotation-layers";
import SurveyLayersPanel from "@/vendor/survey-viewer/src/sidebar/LayersPanel";
import { applyLayerFocusCss, layerFocusCss, useLayerFocus } from "@/vendor/survey-viewer/src/utils/layerFocus";
import { changeLayers, setActiveLayer, useLayers } from "./layers/layers-store";
import { useSidePanelActionsHost } from "./side-panel-head";
import { usePhoneWidth } from "./use-phone-width";
import "./survey-panels.css";

const Panel = SurveyLayersPanel as unknown as ComponentType<{
  layerState: AnnotationLayerState;
  activeLayerId: string;
  onLayersChange: (next: AnnotationLayerState) => void;
  onActiveLayerChange: (id: string) => void;
  readOnly: boolean;
  headActionsHost: HTMLElement | null;
}>;

/**
 * Survey's focus rule for Walkthru's marks. Survey's own attribute for a mark
 * can't be used here: the shared hit tests read it as one of Survey's.
 */
function walkFocusCss(css: string) {
  return css
    .replaceAll("[data-svg-annotation-layer]", ":is([data-stroke-layer-page], [data-page-tint], [data-pdf-imported-annotation-layer], [data-pdf-highlights], [data-pdf-fixed-marks])")
    .replaceAll("[data-annotation-index]", "[data-mark-layer]");
}

/** Survey's own Layers panel (KAL-990) over this walk's layers. */
export function LayersPanel({
  walkthroughId,
  readOnly = false,
  shown = true,
}: {
  walkthroughId: string;
  readOnly?: boolean;
  /** Whether this walk is the one on screen: focus fades that one's marks. */
  shown?: boolean;
}) {
  const { layers, activeLayerId } = useLayers(walkthroughId, true);
  const focus = useLayerFocus();
  const css = shown ? walkFocusCss(layerFocusCss(focus, activeLayerId, layers)) : null;
  useEffect(() => {
    if (css === null) return;
    applyLayerFocusCss(css);
    return () => applyLayerFocusCss("");
  }, [css]);

  const phone = usePhoneWidth();
  const headActionsHost = useSidePanelActionsHost();
  return (
    <div className="survey-panel flex min-h-0 flex-1 flex-col">
      <Panel
        layerState={layers}
        activeLayerId={activeLayerId}
        onLayersChange={(next) => {
          if (!readOnly) changeLayers(walkthroughId, () => next);
        }}
        onActiveLayerChange={(id) => setActiveLayer(walkthroughId, id)}
        readOnly={readOnly}
        headActionsHost={phone ? null : headActionsHost}
      />
    </div>
  );
}
