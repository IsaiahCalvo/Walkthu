"use client";

import { DEFAULT_LAYER_ID, type AnnotationLayerState } from "@/lib/annotation-layers";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { useViewerActiveState } from "../viewer-active-state";
import { useIsReadonly, useViewerMode } from "../viewer-mode";
import { useLayers } from "./layers-store";

/**
 * The marks a PDF came with sit on the default layer, as in Survey: its eye
 * hides them, and exports leave them out, with your own marks on it.
 */
export function areFileMarksHidden(layers: AnnotationLayerState): boolean {
  return layers.layers.some((layer) => layer.id === DEFAULT_LAYER_ID && !layer.visible);
}

export function useFileMarksHidden(): boolean {
  const { walkthroughId } = useViewerActiveState();
  const isReadonly = useIsReadonly();
  const locked = useViewerMode().locked === true;
  const layersOn = useWebFeatureOn("layers") && Boolean(walkthroughId) && (!isReadonly || locked);
  const { layers } = useLayers(walkthroughId ?? "", layersOn);
  return layersOn && areFileMarksHidden(layers);
}
