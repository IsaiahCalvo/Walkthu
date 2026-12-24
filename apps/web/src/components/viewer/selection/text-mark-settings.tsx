"use client";

import { useEffect, type ReactNode } from "react";
import type { TextMarkup, TextMarkupKind } from "@/lib/text-markup";
import { computeTextMarkupPickerPosition } from "@/vendor/survey-viewer/src/utils/pdfTextMarkup.js";
import { unionClientRects } from "@/vendor/survey-viewer/src/utils/textSelectionQuickMenu.js";
import { ColourCluster, MenuOption, PillMenu, type ColourChange, type ColourChangeMeta } from "../markup-style-controls";
import { getStrokeStyleStore, useStrokeStyles, type TextMarkPaint } from "../stroke-layer/stroke-style-store";
import { settleTextMarkPicker, useTextMarkFocus } from "./text-mark-focus";

type BlendMode = "layered" | NonNullable<TextMarkup["overlapMode"]>;

/** Survey's samples: two squares that deepen where they cross, or one flat bar. */
const BLEND: Record<BlendMode, { label: string; sample: ReactNode }> = {
  layered: {
    label: "See-through",
    sample: (
      <>
        <rect x="1.5" y="3.5" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.45" />
        <rect x="6.5" y="3.5" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.45" />
      </>
    ),
  },
  uniform: {
    label: "Solid",
    sample: <rect x="1.5" y="3.5" width="13" height="8" rx="1.5" fill="currentColor" opacity="0.9" />,
  },
};

const BlendSample = ({ mode, size }: { mode: BlendMode; size: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    {BLEND[mode].sample}
  </svg>
);

/** The picked words, or the picked mark over them, where they show on the screen. */
function wordsOnScreen() {
  const pick = window.getSelection();
  if (pick?.rangeCount && !pick.isCollapsed) return unionClientRects(pick.getRangeAt(0).getClientRects());
  return unionClientRects(Array.from(document.querySelectorAll("[data-picked-ink]"), (ink) => ink.getBoundingClientRect()));
}

/** The picker hangs under its dot unless it would cover the words there (Survey, w42). */
function clearOfWords(place: { left: number; top: number }, { width, height }: { width: number; height: number }) {
  const words = wordsOnScreen();
  if (!words) return place;
  const covers =
    place.left < words.right && place.left + width > words.left &&
    place.top < words.bottom && place.top + height > words.top;
  if (!covers) return place;
  return computeTextMarkupPickerPosition(words, {
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    hostBottom: document.getElementById("chrome-sub-toolbar-host")?.getBoundingClientRect().bottom,
  });
}

/** The settings of the marks on a sheet's words: Survey's quick colours, then Blend. */
export function TextMarkSettings({
  picked = null,
}: {
  /** A picked text mark: the row shows its paint and changes it. */
  picked?: {
    kind: TextMarkup["kind"];
    paint: TextMarkPaint;
    overlapMode?: TextMarkup["overlapMode"];
    onChange: (
      patch: { color?: string; opacity?: number; overlapMode?: BlendMode },
      meta?: ColourChangeMeta,
    ) => void;
  } | null;
}) {
  const styles = useStrokeStyles();
  const store = getStrokeStyleStore();
  const { kind: focus, picker } = useTextMarkFocus();
  useEffect(() => {
    if (picker) settleTextMarkPicker();
  }, [picker]);
  // The dot of a mark these words don't have sets what the next one is drawn with.
  const own = picked && picked.kind === focus ? picked : null;
  const paint = own?.paint ?? styles.textMarks[focus];
  const blend: BlendMode = (picked?.kind === "highlight" ? picked.overlapMode : styles.highlighter.blendMode) ?? "layered";

  const paintWith = (change: ColourChange, meta?: ColourChangeMeta) => {
    const patch = {
      ...(change.color ? { color: change.color.toLowerCase() } : {}),
      ...(change.opacity !== undefined ? { opacity: change.opacity } : {}),
    };
    own?.onChange(patch, meta);
    if (meta?.phase !== "preview") store.setTextMarkPaints({ [focus]: patch } as Partial<Record<TextMarkupKind, Partial<TextMarkPaint>>>);
  };

  return (
    <div data-testid="text-mark-settings" className="flex min-w-max items-center gap-1.5">
      {picked?.kind === "redact" ? null : (
        <ColourCluster tool="pen" color={paint.color} opacity={paint.opacity} openAt={picker} preview={false} settle={clearOfWords} sheetTitle="Text annotation color" onChange={paintWith} />
      )}
      {picked?.kind === "redact" ? null : <span className="chrome-divider" aria-hidden="true" />}
      <PillMenu
        label="Blend"
        spoken="Blend"
        value={BLEND[blend].label}
        preview={<BlendSample mode={blend} size={14} />}
        width="var(--chrome-field-w-blend)"
        testId="text-mark-blend"
      >
        {(close) =>
          (Object.keys(BLEND) as BlendMode[]).map((mode) => (
            <MenuOption
              key={mode}
              active={blend === mode}
              sample={<BlendSample mode={mode} size={16} />}
              onPick={() => {
                picked?.onChange({ overlapMode: mode });
                store.setHighlighterStyle({ blendMode: mode === "uniform" ? mode : undefined });
                close();
              }}
            >
              {BLEND[mode].label}
            </MenuOption>
          ))
        }
      </PillMenu>
    </div>
  );
}
