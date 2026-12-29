import { normalizeLayerState, type AnnotationLayerState } from "@/lib/annotation-layers";
import { addLayer, renameLayer } from "@/vendor/survey-viewer/src/utils/layers";

const byId = (state: AnnotationLayerState | null) => new Map((state?.layers ?? []).map((layer) => [layer.id, layer]));

export const sameLayers = (a: AnnotationLayerState, b: AnnotationLayerState) =>
  a.pdfOpacity === b.pdfOpacity &&
  a.layers.length === b.layers.length &&
  a.layers.every((layer, i) => {
    const other = b.layers[i];
    return layer.id === other.id && layer.name === other.name && layer.visible === other.visible;
  });

/**
 * Two people, or two devices, changed the layers at the same time: both
 * changes stay (KAL-1048). `base` is the list both started from, null when
 * nobody kept it, and then nothing counts as deleted.
 *
 * What was changed here wins over the same thing changed there. A layer
 * deleted on either side is gone, and its marks lie on the default layer.
 */
export function mergeLayers(
  base: AnnotationLayerState | null,
  mine: AnnotationLayerState,
  theirs: AnnotationLayerState,
): AnnotationLayerState {
  const before = byId(base);
  const here = byId(mine);
  const there = byId(theirs);
  let merged = normalizeLayerState({
    pdfOpacity: base && mine.pdfOpacity === base.pdfOpacity ? theirs.pdfOpacity : mine.pdfOpacity,
    layers: theirs.layers
      .filter((layer) => here.has(layer.id) || !before.has(layer.id))
      .map((layer) => {
        const own = here.get(layer.id);
        const was = before.get(layer.id);
        return own && own.visible !== was?.visible ? { ...layer, visible: own.visible } : layer;
      }),
  });
  for (const own of mine.layers) {
    const was = before.get(own.id);
    if (there.has(own.id)) {
      // Survey's own code keeps two layers from having one name.
      if (own.name !== was?.name) merged = renameLayer(merged, own.id, own.name);
    } else if (!was) {
      merged = renameLayer(addLayer(merged, { id: own.id }).state, own.id, own.name);
      merged = { ...merged, layers: merged.layers.map((layer) => (layer.id === own.id ? { ...layer, visible: own.visible } : layer)) };
    }
  }
  return normalizeLayerState(merged);
}
