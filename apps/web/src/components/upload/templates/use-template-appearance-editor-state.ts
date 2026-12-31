"use client";

import {
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { shouldPulseAdjustIconButton } from "../templates-panel-behavior";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";
import {
  editorStateFromNodeType,
  isTemplateAppearanceDirty,
  type TemplateAppearanceEditorState,
} from "./template-appearance-model";

export type TemplateColorSection = "ring" | "fill" | "text";
type TemplateAppearancePatches = Record<string, Partial<NodeTypeRecord>>;

type UseTemplateAppearanceEditorStateOptions = {
  selectedType: NodeTypeRecord | null;
  templates: TemplateRecord[];
  selectedTemplateId: string;
  appearancePatches: TemplateAppearancePatches;
  setAppearancePatches: Dispatch<SetStateAction<TemplateAppearancePatches>>;
  /** Edits kept from a save that failed: shown again when their Category opens. */
  takeLookDraft?: (nodeTypeId: string) => TemplateAppearanceEditorState | null;
};

function deferStateSync(callback: () => void) {
  let cancelled = false;
  queueMicrotask(() => {
    if (!cancelled) callback();
  });
  return () => {
    cancelled = true;
  };
}

export function useTemplateAppearanceEditorState({
  selectedType,
  templates,
  selectedTemplateId,
  appearancePatches,
  setAppearancePatches,
  takeLookDraft,
}: UseTemplateAppearanceEditorStateOptions) {
  // The Category the fields below hold. Until they hold the picked one they are
  // the last one's (or the defaults), and saving them would write over its look.
  const [loadedTypeId, setLoadedTypeId] = useState<string | null>(null);
  const [ringColor, setRingColor] = useState("#e07a5e");
  const [fillColor, setFillColor] = useState("#ffffff");
  const [textColor, setTextColor] = useState("");
  const [glyph, setGlyph] = useState("C");
  const [iconMode, setIconMode] = useState<"inset" | "fullbleed">("inset");
  const [iconOffsetX, setIconOffsetX] = useState(0);
  const [iconOffsetY, setIconOffsetY] = useState(0);
  const [iconScale, setIconScale] = useState(1);
  const [framingOpen, setFramingOpen] = useState(false);
  const [iconOnlyNotice, setIconOnlyNotice] = useState(false);
  const [openSection, setOpenSection] = useState<TemplateColorSection | null>(
    null,
  );

  const selectedTypeHasIcon = Boolean(selectedType?.iconSignedUrl);
  const iconOnlyMode = selectedTypeHasIcon && iconMode === "fullbleed";
  const pulseAdjustIconButton = shouldPulseAdjustIconButton({
    iconOnlyMode,
    rejectedDropdownPulse: iconOnlyNotice,
  });

  function showIconOnlyNotice() {
    setIconOnlyNotice(true);
  }

  function setIconModeAndSync(nextMode: "inset" | "fullbleed") {
    setIconMode(nextMode);
    if (nextMode === "fullbleed") {
      setRingColor("");
      setFillColor("");
      setTextColor("");
      setOpenSection(null);
    }
  }

  function toggleColorSection(section: TemplateColorSection) {
    if (iconOnlyMode) {
      showIconOnlyNotice();
      return;
    }
    setOpenSection(openSection === section ? null : section);
  }

  useEffect(() => {
    if (!iconOnlyNotice) return;
    const timeout = window.setTimeout(() => setIconOnlyNotice(false), 2200);
    return () => window.clearTimeout(timeout);
  }, [iconOnlyNotice]);

  useEffect(() => {
    if (!iconOnlyMode) return;
    return deferStateSync(() => {
      setRingColor("");
      setFillColor("");
      setTextColor("");
      setOpenSection(null);
    });
  }, [iconOnlyMode]);

  useEffect(() => {
    if (!selectedType) return;
    return deferStateSync(() => {
      const nextState = takeLookDraft?.(selectedType.id) ?? editorStateFromNodeType(selectedType);
      setLoadedTypeId(selectedType.id);
      setRingColor(nextState.ringColor);
      setFillColor(nextState.fillColor);
      setTextColor(nextState.textColor);
      setGlyph(nextState.glyph);
      setIconMode(nextState.iconMode);
      setIconOffsetX(nextState.iconOffsetX);
      setIconOffsetY(nextState.iconOffsetY);
      setIconScale(nextState.iconScale);
    });
    // Re-sync only when the user picks a different category. Optimistic
    // patches can update the selected type object while the user is typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedType?.id]);

  const isAppearanceDirty = useMemo(() => {
    if (selectedType?.id !== loadedTypeId) return false;
    // An icon with no ring clears the colours on screen by itself (the
    // effect above); that is not an edit, so it never asks to be saved.
    const base = selectedType && iconOnlyMode ? editorStateFromNodeType(selectedType) : null;
    return isTemplateAppearanceDirty({
      nodeType: selectedType,
      state: {
        ringColor: base ? base.ringColor : ringColor,
        fillColor: base ? base.fillColor : fillColor,
        textColor: base ? base.textColor : textColor,
        glyph,
        iconMode,
        iconOffsetX,
        iconOffsetY,
        iconScale,
      },
      patch: selectedType ? appearancePatches[selectedType.id] : undefined,
    });
  }, [
    selectedType,
    loadedTypeId,
    ringColor,
    fillColor,
    textColor,
    glyph,
    iconMode,
    iconOffsetX,
    iconOffsetY,
    iconScale,
    appearancePatches,
    iconOnlyMode,
  ]);

  function cancelEdits() {
    if (!selectedType) return;
    const id = selectedType.id;
    setAppearancePatches((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });

    const canonical = templates
      .find((template) => template.id === selectedTemplateId)
      ?.nodeTypes.find((nodeType) => nodeType.id === id);
    if (!canonical) return;
    const nextState = editorStateFromNodeType(canonical);
    setRingColor(nextState.ringColor);
    setFillColor(nextState.fillColor);
    setTextColor(nextState.textColor);
    setGlyph(nextState.glyph);
    setIconMode(nextState.iconMode);
    setIconOffsetX(nextState.iconOffsetX);
    setIconOffsetY(nextState.iconOffsetY);
    setIconScale(nextState.iconScale);
  }

  function resetAppearance() {
    if (!selectedType) return;
    const nextState = editorStateFromNodeType(selectedType);
    setRingColor(nextState.ringColor);
    setFillColor(nextState.fillColor);
    setTextColor(nextState.textColor);
    setGlyph(nextState.glyph);
    setIconModeAndSync(nextState.iconMode);
    setIconOffsetX(nextState.iconOffsetX);
    setIconOffsetY(nextState.iconOffsetY);
    setIconScale(nextState.iconScale);
  }

  return {
    ringColor,
    fillColor,
    textColor,
    glyph,
    iconMode,
    iconOffsetX,
    iconOffsetY,
    iconScale,
    framingOpen,
    openSection,
    iconOnlyNotice,
    iconOnlyMode,
    pulseAdjustIconButton,
    isAppearanceDirty,
    setRingColor,
    setFillColor,
    setTextColor,
    setGlyph,
    setIconModeAndSync,
    setIconOffsetX,
    setIconOffsetY,
    setIconScale,
    setFramingOpen,
    toggleColorSection,
    cancelEdits,
    resetAppearance,
  };
}
