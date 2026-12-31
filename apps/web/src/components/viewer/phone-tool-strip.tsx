"use client";

// The phone's slim settings strip under the top bar, as Survey's
// (src/mobile/MobilePdfViewerChrome.jsx MobileToolProperties). One row per
// tool, and the same row for a picked mark, both written through the tool
// sheet's binding:
//   one-colour tools   discs | width, line style
//   shapes, text box   one swatch (border round its fill) | width, line style
//   eraser             Full / Partial | size
//   a box being typed  colour | font, size | B I U S, alignment
//   Select             Box / Lasso / Text, and the lasso's "…"
// viewer-toolbar.tsx puts "Aa" and "…" after it.

import { useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { PhoneSheet } from "@/components/phone-sheet";
import {
  TEXT_FONTS,
  TEXT_FONT_SIZE_PRESETS,
  textBoxFrame,
  textFont,
} from "@/lib/text-format";
import { DEFAULT_CLOUD_INTENSITY } from "@/lib/markup-geometry/cloud";
import LassoChoices from "@/vendor/survey-viewer/src/mobile/LassoChoices";
import "@/vendor/survey-viewer/src/mobile/phoneDrawers.css";
import { SELECT_MODE_OPTIONS, getSelectModeIconName } from "@/vendor/survey-selection/selectModes";
import {
  AnchoredLayer,
  ColourCluster,
  ColourPickerSheet,
  DismissBarrier,
  LINE_STYLE_LABELS,
  MARKUP_WIDTHS,
  MenuOption,
  PillLineSample,
  PillMenu,
  pagePxToPt,
  ptToPagePx,
  type LineStyleOption,
} from "./markup-style-controls";
import { TextAlignGlyph } from "@/vendor/survey-viewer/src/components/TextAlignGrid";
import { MobileTextAlignmentCard } from "@/vendor/survey-viewer/src/mobile/ToolDrawer.jsx";
import { useDockPress } from "@/vendor/survey-viewer/src/mobile/useDockPress.js";
import { textAlignButtonLabel, textAlignColumn } from "@/vendor/survey-viewer/src/utils/textAlignGrid";
import { MaskedToolIcon } from "./masked-tool-icon";
import {
  ERASER_SIZES,
  boxBorderWidthPatch,
  boxColourPatch,
  boxKind,
  toolSheetHasFill,
  toolSheetKind,
  toolSheetLineStyles,
  type ToolSheetBinding,
} from "./phone-tool-sheet";
import type { useSelectionMode } from "./selection/selection-mode";
import { DEFAULT_FILL_OPACITY } from "./stroke-layer/shape-geometry";
import { MIN_STROKE_OPACITY } from "./suite-opacity";
import { FLAGS } from "./text-tool-settings";
import { useTypedBoxRoom } from "./text-typing-store";
import { useExitPresence, leavingProps } from "./use-exit-presence";

function Divider() {
  return <span className="chrome-divider" aria-hidden="true" />;
}

/** The value in use leads the list when it isn't one of the presets. */
const withCurrent = (presets: readonly number[], value: number | null) =>
  value === null || presets.includes(value) ? presets : [value, ...presets];

type StripOption<T> = { value: T; label: string; preview?: React.ReactNode; sample?: React.ReactNode };

/** Survey's strip dropdown: a pill, and a plain list of 26px rows. */
function StripSelect<T extends string | number>({
  label,
  value,
  options,
  onChange,
  width,
  testId,
}: {
  label: string;
  value: T | null;
  options: readonly StripOption<T>[];
  onChange: (value: T) => void;
  width: number;
  testId?: string;
}) {
  const current = options.find((option) => option.value === value);
  return (
    <PillMenu
      label={label}
      value={current?.label ?? "Mixed"}
      preview={current?.preview}
      width={`${width}px`}
      testId={testId}
      strip
    >
      {(close) =>
        options.map((option) => (
          <MenuOption
            key={option.value}
            active={option.value === value}
            sample={option.sample}
            onPick={() => {
              onChange(option.value);
              close();
            }}
          >
            {option.label}
          </MenuOption>
        ))
      }
    </PillMenu>
  );
}

const strokeSample = (width: number) => (
  <span style={{ display: "block", width: 24, height: Math.max(1, Math.min(6, width)), borderRadius: 3, background: "currentColor" }} />
);
const nibSample = <span style={{ display: "block", width: 8, height: 8, borderRadius: "50%", background: "currentColor" }} />;

function StripWidth({ value, onChange, label = "Width" }: { value: number | null; onChange: (pt: number) => void; label?: string }) {
  return (
    <StripSelect
      label={label}
      value={value}
      width={72}
      testId="markup-width-pill"
      options={withCurrent(MARKUP_WIDTHS, value).map((width) => ({ value: width, label: `${width} pt`, sample: strokeSample(width) }))}
      onChange={onChange}
    />
  );
}

function StripLineStyle({
  value,
  styles,
  onChange,
}: {
  /** Null = mixed. */
  value: LineStyleOption | null;
  styles: readonly LineStyleOption[];
  onChange: (value: LineStyleOption) => void;
}) {
  return (
    <StripSelect
      label="Style"
      value={value === null || styles.includes(value) ? value : "solid"}
      width={92}
      testId="markup-style-pill"
      options={styles.map((style) => ({
        value: style,
        label: LINE_STYLE_LABELS[style],
        preview: <PillLineSample style={style} />,
        sample: <PillLineSample style={style} size={24} />,
      }))}
      onChange={onChange}
    />
  );
}

function EraserStrip({ binding }: { binding: ToolSheetBinding }) {
  const eraser = binding.values.eraser ?? { radiusPx: 10, mode: "partial" as const };
  const size = Math.round(eraser.radiusPx * 2);
  return (
    <>
      <div className="chrome-segmented" role="group" aria-label="Eraser type" style={{ width: 120 }}>
        {(
          [
            ["entire", "Full", undefined],
            ["partial", "Partial", "2 3"],
          ] as const
        ).map(([mode, word, dash]) => (
          <button
            key={mode}
            type="button"
            aria-label={`${word} Eraser`}
            aria-pressed={eraser.mode === mode}
            data-eraser-mode={mode}
            onClick={() => binding.setEraser?.({ mode })}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M3 15C6 8 9 7 12 12C15 17 18 16 21 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeDasharray={dash} />
            </svg>
            {word}
          </button>
        ))}
      </div>
      <Divider />
      <StripSelect
        label="Size"
        value={size}
        width={72}
        testId="markup-width-pill"
        options={withCurrent(ERASER_SIZES, size).map((next) => ({ value: next, label: String(next), preview: nibSample, sample: nibSample }))}
        onChange={(next) => binding.setEraser?.({ radiusPx: next / 2 })}
      />
    </>
  );
}

/**
 * A press on the strip or its menus leaves the open text box its focus, so
 * the keyboard stays up. A field (the picker's hex) still takes it.
 */
function keepTextFocus(event: MouseEvent) {
  if (!(event.target as Element).closest("input, textarea")) event.preventDefault();
}

/** A text box open for typing: what the words look like, and nothing else. */
function TypingStrip({ binding }: { binding: ToolSheetBinding }) {
  const { values, set, setText } = binding;
  const typedRoom = useTypedBoxRoom();
  const [picker, setPicker] = useState(false);
  const [aligning, setAligning] = useState(false);
  useDockPress(aligning, () => setAligning(false), false);
  const format = values.textFormat;
  const sizePt = values.widthPx === null ? null : pagePxToPt(values.widthPx);
  return (
    <>
      <button
        type="button"
        className="phone-strip__ink"
        aria-label="Font color"
        aria-haspopup="dialog"
        aria-expanded={picker}
        onClick={() => setPicker(true)}
      >
        <span style={{ background: values.color, opacity: values.opacity }} />
      </button>
      <Divider />
      <StripSelect
        label="Font"
        value={textFont(format).value}
        width={92}
        options={TEXT_FONTS.map((font) => ({ value: font.value, label: font.label }))}
        onChange={(fontFamily) => setText({ fontFamily })}
      />
      <StripSelect
        label="Font size"
        value={sizePt}
        width={60}
        options={withCurrent(TEXT_FONT_SIZE_PRESETS, sizePt).map((size) => ({ value: size, label: `${size} pt` }))}
        onChange={(size) => set({ widthPx: ptToPagePx(size) })}
      />
      <Divider />
      <div className="phone-strip__format" role="group" aria-label="Text style">
        {FLAGS.map((flag) => (
          <button
            key={flag.key}
            type="button"
            aria-label={flag.label}
            aria-pressed={Boolean(format?.[flag.key])}
            onClick={() => setText({ [flag.key]: !format?.[flag.key] })}
          >
            <MaskedToolIcon src={`/survey-icons/tools/${flag.icon}.svg`} className="h-3 w-3" />
          </button>
        ))}
      </div>
      <button
        type="button"
        className="phone-strip__align"
        aria-label={textAlignButtonLabel(format?.textAlign, format?.verticalAlign, values.mixed?.align)}
        aria-haspopup="dialog"
        aria-expanded={aligning}
        onClick={() => setAligning((open) => !open)}
      >
        <TextAlignGlyph textAlign={format?.textAlign} verticalAlign={format?.verticalAlign} mixed={values.mixed?.align} size={12} />
      </button>
      {typeof document !== "undefined"
        ? createPortal(
            <>
              {/* Both carry the tool sheet's id: the stroke layer keeps a text
                  box open while its sheet is in use. */}
              <ColourPickerSheet
                open={picker}
                onClose={() => setPicker(false)}
                title="Font color"
                testId="tool-settings-sheet"
                color={values.color}
                opacity={values.opacity}
                minOpacity={MIN_STROKE_OPACITY}
                onChange={(change, meta) =>
                  set(
                    {
                      ...(change.color ? { color: change.color.toLowerCase() } : {}),
                      ...(change.opacity !== undefined ? { opacity: change.opacity } : {}),
                    },
                    meta,
                  )
                }
              />
              <PhoneSheet
                open={aligning}
                onClose={() => setAligning(false)}
                label="Text alignment"
                card="mobile-tool-sheet is-text is-short"
                testId="tool-settings-sheet"
              >
                <header className="mobile-tool-sheet__header">
                  <strong>Text alignment</strong>
                </header>
                <div className="mobile-pdf-text-defaults__scroll">
                  <MobileTextAlignmentCard
                    textAlign={values.mixed?.align ? "" : textAlignColumn(format?.textAlign)}
                    verticalAlign={values.mixed?.align ? "" : format?.verticalAlign ?? "top"}
                    canMoveUpDown={(typedRoom ?? values.canMoveUpDown) !== false}
                    keepFocus={keepTextFocus}
                    onTextAlign={(textAlign: NonNullable<typeof format>["textAlign"]) => setText({ textAlign })}
                    onVerticalAlign={(verticalAlign: NonNullable<typeof format>["verticalAlign"]) => setText({ verticalAlign })}
                  />
                </div>
              </PhoneSheet>
            </>,
            document.body,
          )
        : null}
    </>
  );
}

export function PhoneToolStrip({
  binding,
  picked = false,
  editing = false,
}: {
  binding: ToolSheetBinding;
  /** The strip acts on a picked mark, not the tool in hand. */
  picked?: boolean;
  /** The picked text box is open for typing. */
  editing?: boolean;
}) {
  const { values, set, setText } = binding;
  const kind = toolSheetKind(values.tool);
  const attrs = picked
    ? { "data-testid": "stroke-style-panel", "data-panel-tool": "select" }
    : { "data-testid": "annotation-tool-dock" };
  const styles = toolSheetLineStyles(values.tool, values.measure);

  let body;
  if (kind === "eraser") {
    body = <EraserStrip binding={binding} />;
  } else if (kind === "text" && editing) {
    body = <TypingStrip binding={binding} />;
  } else if (kind === "text") {
    const format = values.textFormat;
    const { border, fill } = textBoxFrame(boxKind(values.tool), values.color, format);
    body = (
      <>
        <ColourCluster
          tool={values.tool}
          color={border?.color ?? format?.borderColor ?? values.color}
          opacity={border?.opacity ?? 0}
          fillColor={fill?.color ?? "none"}
          fillOpacity={fill?.opacity ?? 0}
          hasFill
          swatch
          minOpacity={0}
          onChange={(change) => setText(boxColourPatch(change))}
        />
        <Divider />
        <StripWidth
          label="Border width"
          value={pagePxToPt(format?.borderWidth ?? 1)}
          onChange={(pt) => setText(boxBorderWidthPatch(values, pt))}
        />
        {values.tool === "callout" ? null : (
          <StripLineStyle
            value={format?.lineStyle ?? "solid"}
            styles={styles}
            onChange={(lineStyle) =>
              setText({
                lineStyle,
                ...(lineStyle === "cloud" && !format?.cloudIntensity ? { cloudIntensity: DEFAULT_CLOUD_INTENSITY } : {}),
              })
            }
          />
        )}
      </>
    );
  } else {
    const hasFill = toolSheetHasFill(values.tool);
    const marks = values.tool === "highlighter";
    body = (
      <>
        <ColourCluster
          tool={marks ? "highlighter" : values.tool}
          color={values.color}
          opacity={values.opacity}
          fillColor={hasFill ? values.fillColor : undefined}
          fillOpacity={hasFill ? values.fillOpacity ?? DEFAULT_FILL_OPACITY : undefined}
          hasFill={hasFill}
          swatch={hasFill}
          mixed={values.mixed?.paint}
          onChange={(change, meta) =>
            set({
              ...(change.color ? { color: change.color.toLowerCase() } : {}),
              ...(change.opacity !== undefined ? { opacity: change.opacity } : {}),
              ...(change.fillColor !== undefined ? { fillColor: change.fillColor } : {}),
              ...(change.fillOpacity !== undefined ? { fillOpacity: change.fillOpacity } : {}),
            }, meta)
          }
        />
        {values.showWidth === false ? null : (
          <>
            <Divider />
            <StripWidth
              value={values.widthPx === null ? null : pagePxToPt(values.widthPx)}
              onChange={(pt) => set({ widthPx: ptToPagePx(pt) })}
            />
          </>
        )}
        {(kind === "line" || kind === "polyline" || kind === "shape") && values.tool !== "shape-cloud" ? (
          <StripLineStyle value={values.mixed?.lineStyle ? null : values.lineStyle ?? "solid"} styles={styles} onChange={(lineStyle) => set({ lineStyle })} />
        ) : null}
      </>
    );
  }

  return (
    <div {...attrs} data-part="quick" className="phone-strip" onMouseDown={editing ? keepTextFocus : undefined}>
      {body}
    </div>
  );
}

const SELECT_WORDS = { rectangle: "Box", lasso: "Lasso", text: "Text" } as const;
const SELECT_ICONS = {
  rectangle: "selection-cursor-rounded",
  lasso: "lasso-select-rounded",
  text: "text-select-rounded",
} as const;

/** Select's strip: Box / Lasso / Text, with the lasso's choices behind "…". */
export function PhoneSelectStrip({ selection }: { selection: ReturnType<typeof useSelectionMode> }) {
  return (
    <div className="phone-strip">
      <div
        className="chrome-segmented"
        data-size="large"
        data-select-mode-toggle="true"
        role="group"
        aria-label="Selection mode"
      >
        {SELECT_MODE_OPTIONS.map((option) => (
          <button
            key={option.mode}
            type="button"
            aria-label={option.label}
            aria-pressed={selection.mode === option.mode}
            data-active={selection.mode === option.mode}
            data-select-mode={option.mode}
            data-morph-icon={getSelectModeIconName(option.mode)}
            onClick={() => selection.choose(option.mode)}
          >
            <MaskedToolIcon src={`/survey-icons/tools/${SELECT_ICONS[option.mode as keyof typeof SELECT_ICONS]}.svg`} className="h-3.5 w-3.5" />
            {SELECT_WORDS[option.mode as keyof typeof SELECT_WORDS]}
          </button>
        ))}
      </div>
      {selection.mode === "lasso" ? <LassoMore selection={selection} /> : null}
    </div>
  );
}

/** A finger has no Shift or Alt, so these say what the next lasso does. */
function LassoMore({ selection }: { selection: ReturnType<typeof useSelectionMode> }) {
  const [open, setOpen] = useState(false);
  const [shown, leaving] = useExitPresence(open);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  return (
    <>
      <Divider />
      <button
        ref={buttonRef}
        type="button"
        className="phone-strip__more"
        aria-label="More Lasso Select settings"
        aria-expanded={open}
        data-active={open || selection.operation !== "replace"}
        onClick={() => setOpen((was) => !was)}
      >
        <MoreDots />
      </button>
      {shown ? (
        <>
          {open ? <DismissBarrier active insideRefs={[menuRef, buttonRef]} onDismiss={() => setOpen(false)} menu /> : null}
          <AnchoredLayer anchorRef={buttonRef} align="end" gap={14}>
            {(side) => (
              <div
                ref={menuRef}
                {...leavingProps(leaving)}
                className="phone-strip__lasso"
                data-side={side}
              >
                <LassoChoices
                  operation={selection.operation}
                  mode={selection.lassoMode}
                  onOperation={selection.setOperation}
                  onMode={selection.setLassoMode}
                />
              </div>
            )}
          </AnchoredLayer>
        </>
      ) : null}
    </>
  );
}

/** The strip's "…" glyph. */
export function MoreDots() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="5" cy="12" r="1.6" fill="currentColor" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
      <circle cx="19" cy="12" r="1.6" fill="currentColor" />
    </svg>
  );
}
