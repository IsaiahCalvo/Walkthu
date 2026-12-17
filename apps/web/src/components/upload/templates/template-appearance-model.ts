import type { NodeTypeRecord } from "@/lib/walkthroughs";
import { DEFAULT_FILL, glyphFor, pickUniqueRingColor } from "./template-node-appearance";

export type TemplateIconMode = "inset" | "fullbleed";

export type TemplateAppearanceEditorState = {
  ringColor: string;
  fillColor: string;
  textColor: string;
  glyph: string;
  iconMode: TemplateIconMode;
  iconOffsetX: number;
  iconOffsetY: number;
  iconScale: number;
};

export type TemplateAppearancePatch = Pick<
  Partial<NodeTypeRecord>,
  | "color"
  | "fill_color"
  | "text_color"
  | "glyph"
  | "icon_mode"
  | "icon_offset_x"
  | "icon_offset_y"
  | "icon_scale"
>;

export type TemplateAppearanceActionPayload = {
  nodeTypeId: string;
  color: string;
  fillColor: string;
  textColor: string | null;
  glyph: string | null;
  iconMode: TemplateIconMode;
  iconOffsetX: number;
  iconOffsetY: number;
  iconScale: number;
  name?: string;
};

export function editorStateFromNodeType(
  nodeType: NodeTypeRecord,
): TemplateAppearanceEditorState {
  return {
    ringColor: nodeType.color ?? "",
    fillColor: nodeType.fill_color ?? "",
    textColor: nodeType.text_color ?? "",
    glyph: nodeType.glyph?.trim() || glyphFor(nodeType.name),
    iconMode: nodeType.icon_mode === "fullbleed" ? "fullbleed" : "inset",
    iconOffsetX: nodeType.icon_offset_x ?? 0,
    iconOffsetY: nodeType.icon_offset_y ?? 0,
    iconScale: nodeType.icon_scale ?? 1,
  };
}

export function isTemplateAppearanceDirty({
  nodeType,
  state,
  patch,
}: {
  nodeType: NodeTypeRecord | null | undefined;
  state: TemplateAppearanceEditorState;
  patch?: Partial<NodeTypeRecord>;
}) {
  if (!nodeType) return false;
  const baseState = editorStateFromNodeType(nodeType);
  const queuedNameDifferent =
    typeof patch?.name === "string" && patch.name !== nodeType.name;
  return (
    state.ringColor !== baseState.ringColor ||
    state.fillColor !== baseState.fillColor ||
    state.textColor !== baseState.textColor ||
    state.glyph !== baseState.glyph ||
    state.iconMode !== baseState.iconMode ||
    state.iconOffsetX !== baseState.iconOffsetX ||
    state.iconOffsetY !== baseState.iconOffsetY ||
    state.iconScale !== baseState.iconScale ||
    queuedNameDifferent
  );
}

export function buildTemplateAppearanceUpdate({
  nodeTypeId,
  state,
  iconOnlyMode,
  queuedName,
}: {
  nodeTypeId: string;
  state: TemplateAppearanceEditorState;
  iconOnlyMode: boolean;
  queuedName?: string;
}): {
  patch: TemplateAppearancePatch;
  eventDetail: { id: string } & TemplateAppearancePatch;
  actionPayload: TemplateAppearanceActionPayload;
} {
  const effectiveRingColor = iconOnlyMode ? "" : state.ringColor;
  const effectiveFillColor = iconOnlyMode ? "" : state.fillColor;
  const effectiveTextColor = iconOnlyMode ? "" : state.textColor;
  const trimmedTextColor = effectiveTextColor.trim();
  const patchedTextColor =
    trimmedTextColor.length === 0 ? null : trimmedTextColor;
  const trimmedGlyph = state.glyph.trim();
  const patchedGlyph = trimmedGlyph.length === 0 ? null : trimmedGlyph;
  // "No ring" only means something while there is an icon. Saved without
  // one, the server would clear the ring, fill and text colour just picked.
  const effectiveIconMode: TemplateIconMode = iconOnlyMode ? "fullbleed" : "inset";
  const patch: TemplateAppearancePatch = {
    color: effectiveRingColor,
    fill_color: effectiveFillColor,
    text_color: patchedTextColor,
    glyph: patchedGlyph,
    icon_mode: effectiveIconMode,
    icon_offset_x: state.iconOffsetX,
    icon_offset_y: state.iconOffsetY,
    icon_scale: state.iconScale,
  };
  return {
    patch,
    eventDetail: {
      id: nodeTypeId,
      ...patch,
    },
    actionPayload: {
      nodeTypeId,
      color: effectiveRingColor,
      fillColor: effectiveFillColor,
      textColor: patchedTextColor,
      glyph: patchedGlyph,
      iconMode: effectiveIconMode,
      iconOffsetX: state.iconOffsetX,
      iconOffsetY: state.iconOffsetY,
      iconScale: state.iconScale,
      ...(queuedName ? { name: queuedName } : {}),
    },
  };
}

export function removeTemplateAppearanceFields(
  patch: Partial<NodeTypeRecord>,
): Partial<NodeTypeRecord> {
  const rest = { ...patch };
  delete rest.color;
  delete rest.fill_color;
  delete rest.text_color;
  delete rest.glyph;
  delete rest.icon_mode;
  delete rest.icon_offset_x;
  delete rest.icon_offset_y;
  delete rest.icon_scale;
  return rest;
}

/**
 * Remove icon: the Category goes back to an inset pin. An icon-only one has
 * no colours left (fullbleed cleared them), so it takes a ring no other
 * Category in its template wears and a white fill; an inset one keeps its own.
 */
export function clearIconUpdate(
  nodeType: Pick<NodeTypeRecord, "icon_mode" | "color" | "fill_color">,
  siblings: ReadonlyArray<{ color: string | null }>,
): {
  actionPayload: { iconStoragePath: null; iconMode: TemplateIconMode; color?: string; fillColor?: string; textColor?: null };
  patch: Partial<NodeTypeRecord>;
} {
  if (nodeType.icon_mode !== "fullbleed") {
    return { actionPayload: { iconStoragePath: null, iconMode: "inset" }, patch: { icon_storage_path: null, icon_mode: "inset" } };
  }
  const color = nodeType.color || pickUniqueRingColor(siblings);
  const fillColor = nodeType.fill_color || DEFAULT_FILL;
  return {
    actionPayload: { iconStoragePath: null, iconMode: "inset", color, fillColor, textColor: null },
    patch: { icon_storage_path: null, icon_mode: "inset", color, fill_color: fillColor, text_color: null },
  };
}
