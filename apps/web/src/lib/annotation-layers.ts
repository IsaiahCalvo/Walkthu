// Markup layers, after Survey's utils/layers.js (Nightly, flag "layers").
//
// A mark names its layer in an optional stroke.layerId. A mark with no
// layerId, or one naming a layer that no longer exists, belongs to the
// default layer, so marks saved before layers, and marks whose layer was
// deleted, keep working without being rewritten.
//
// The layer list is saved on the walkthrough (walkthroughs.annotation_layers)
// as { layers: [{ id, name, visible }], pdfOpacity }.

export const DEFAULT_LAYER_ID = "default";
export const DEFAULT_LAYER_NAME = "Default layer";
export const LAYER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const NAME_MAX = 80;
const MAX_LAYERS = 100;

export type AnnotationLayer = { id: string; name: string; visible: boolean };
export type AnnotationLayerState = { layers: AnnotationLayer[]; pdfOpacity: number };

function clampOpacity(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.min(1, Math.max(0, n));
}

function cleanName(name: unknown, fallback: string): string {
  const text = String(name ?? "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
  return text || fallback;
}

export function normalizeLayerState(value: unknown): AnnotationLayerState {
  const input = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const seen = new Set<string>();
  const layers: AnnotationLayer[] = [];
  for (const raw of Array.isArray(input.layers) ? input.layers : []) {
    if (!raw || typeof raw !== "object" || layers.length >= MAX_LAYERS) continue;
    const entry = raw as Record<string, unknown>;
    const id = String(entry.id ?? "").trim();
    if (!LAYER_ID_PATTERN.test(id) || seen.has(id)) continue;
    seen.add(id);
    layers.push({
      id,
      name: cleanName(entry.name, id === DEFAULT_LAYER_ID ? DEFAULT_LAYER_NAME : "Layer"),
      visible: entry.visible !== false,
    });
  }
  if (!seen.has(DEFAULT_LAYER_ID)) {
    layers.unshift({ id: DEFAULT_LAYER_ID, name: DEFAULT_LAYER_NAME, visible: true });
  }
  return { layers, pdfOpacity: clampOpacity(input.pdfOpacity ?? 1) };
}

export const DEFAULT_LAYER_STATE: AnnotationLayerState = normalizeLayerState(null);

export function nextLayerName(state: AnnotationLayerState): string {
  const names = new Set(state.layers.map((layer) => layer.name.toLowerCase()));
  for (let i = 1; ; i += 1) {
    const name = `Layer ${i}`;
    if (!names.has(name.toLowerCase())) return name;
  }
}

// Two layers with one name can't be told apart: a taken name gets " 2", " 3".
function distinctName(layers: AnnotationLayer[], name: string, selfId: string | null = null): string {
  const taken = new Set(layers.filter((l) => l.id !== selfId).map((l) => l.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let i = 2; ; i += 1) {
    const next = `${name.slice(0, NAME_MAX - String(i).length - 1)} ${i}`;
    if (!taken.has(next.toLowerCase())) return next;
  }
}

export function addLayer(
  state: AnnotationLayerState,
  { name, id = `layer-${crypto.randomUUID()}` }: { name?: string; id?: string } = {},
): { state: AnnotationLayerState; layer: AnnotationLayer } | null {
  const current = normalizeLayerState(state);
  if (current.layers.length >= MAX_LAYERS) return null;
  const layer = {
    id,
    name: distinctName(current.layers, cleanName(name, nextLayerName(current))),
    visible: true,
  };
  return { state: normalizeLayerState({ ...current, layers: [...current.layers, layer] }), layer };
}

export function renameLayer(state: AnnotationLayerState, id: string, name: string): AnnotationLayerState {
  const current = normalizeLayerState(state);
  return {
    ...current,
    layers: current.layers.map((l) =>
      l.id === id ? { ...l, name: distinctName(current.layers, cleanName(name, l.name), l.id) } : l,
    ),
  };
}

export function setLayerVisible(state: AnnotationLayerState, id: string, visible: boolean): AnnotationLayerState {
  const current = normalizeLayerState(state);
  return { ...current, layers: current.layers.map((l) => (l.id === id ? { ...l, visible } : l)) };
}

/** The default layer can't be deleted; a deleted layer's marks fall back to it. */
export function deleteLayer(state: AnnotationLayerState, id: string): AnnotationLayerState {
  const current = normalizeLayerState(state);
  if (id === DEFAULT_LAYER_ID) return current;
  return { ...current, layers: current.layers.filter((l) => l.id !== id) };
}

export function setPdfOpacity(state: AnnotationLayerState, opacity: number): AnnotationLayerState {
  return { ...normalizeLayerState(state), pdfOpacity: clampOpacity(opacity) };
}

export function resolveActiveLayerId(state: AnnotationLayerState, id: string | null | undefined): string {
  return id && state.layers.some((l) => l.id === id) ? id : DEFAULT_LAYER_ID;
}

/** The layer a mark is on: its own when that layer exists, else the default. */
export function resolveLayerId(stroke: { layerId?: string } | null | undefined, state: AnnotationLayerState): string {
  const id = stroke?.layerId;
  if (!id) return DEFAULT_LAYER_ID;
  return state.layers.some((l) => l.id === id) ? id : DEFAULT_LAYER_ID;
}

/** Ids of hidden layers, or null when every layer shows (the fast path). */
export function hiddenLayerIds(state: AnnotationLayerState): ReadonlySet<string> | null {
  const hidden = state.layers.filter((l) => !l.visible).map((l) => l.id);
  return hidden.length > 0 ? new Set(hidden) : null;
}

export function isOnHiddenLayer(
  stroke: { layerId?: string } | null | undefined,
  state: AnnotationLayerState,
  hidden: ReadonlySet<string> | null = hiddenLayerIds(state),
): boolean {
  if (!hidden) return false;
  return hidden.has(resolveLayerId(stroke, state));
}
