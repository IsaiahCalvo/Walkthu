"use client";

import { useLayoutEffect, useSyncExternalStore, type ReactNode } from "react";
import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import {
  TEXT_FONTS,
  textBoxFrame,
  textFont,
  type TextFormat,
  type TextFormatPatch,
} from "@/lib/text-format";
import { DEFAULT_CLOUD_INTENSITY } from "@/lib/markup-geometry/cloud";
import {
  CloudBumpControl,
  ColourCluster,
  type ColourChangeMeta,
  ENDING_NAMES,
  LineStylePill,
  MenuOption,
  PillMenu,
  WidthPill,
  pagePxToPt,
  ptToPagePx,
  type LineStyleOption,
} from "./markup-style-controls";
import TextAlignGrid, { TextAlignGlyph } from "@/vendor/survey-viewer/src/components/TextAlignGrid";
import { textAlignButtonLabel } from "@/vendor/survey-viewer/src/utils/textAlignGrid";
import { StrokeSample } from "@/vendor/survey-viewer/src/components/StrokeStyleCards";
import { useTypedBoxRoom } from "./text-typing-store";
import { MaskedToolIcon } from "./masked-tool-icon";

const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72] as const;

export const FLAGS = [
  { key: "bold", label: "Bold", icon: "format-bold" },
  { key: "italic", label: "Italic", icon: "format-italic" },
  { key: "underline", label: "Underline", icon: "format-underline" },
  { key: "strike", label: "Strikethrough", icon: "format-strikethrough" },
] as const;

export const ALIGNS = [
  { value: "left", label: "Align left", d: "M4 6H20M4 12H14M4 18H18" },
  { value: "center", label: "Align center", d: "M4 6H20M7 12H17M5 18H19" },
  { value: "right", label: "Align right", d: "M4 6H20M10 12H20M6 18H20" },
] as const;

export const VERTICAL_ALIGNS = [
  { value: "top", label: "Align to the top", d: "M4 5H20M7 10H17M7 15H17" },
  { value: "middle", label: "Align to the middle", d: "M4 12H20M7 7H17M7 17H17" },
  { value: "bottom", label: "Align to the bottom", d: "M4 19H20M7 14H17M7 9H17" },
] as const;

/** The six heads Survey offers on a callout, in its order and words. */
const CALLOUT_HEADS: ReadonlyArray<{ value: ArrowheadStyle; label: string }> = [
  { value: "none", label: "None" },
  { value: "solidTriangle", label: "Filled" },
  { value: "vShape", label: "Open" },
  { value: "openCircle", label: "Circle" },
  { value: "square", label: "Square" },
  { value: "horizontalLine", label: "Bar" },
];

export const CALLOUT_LINE_STYLES: readonly LineStyleOption[] = ["solid", "dashed", "dotted", "cloud"];

// Whether the row shows the words' settings. One switch for the whole app, as
// Survey's (AppShell showTextFormatBar): it stays put from the Text tool to
// Callout, and goes back off when text leaves the row or another box is picked.
let wordsShown = false;
let rowsUp = 0;
let lastTarget: string | null = null;
const listeners = new Set<() => void>();
export function setTextFormattingShown(next: boolean) {
  if (wordsShown === next) return;
  wordsShown = next;
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function useTextFormattingShown() {
  return useSyncExternalStore(subscribe, () => wordsShown, () => false);
}

function useTextRow(target: string | undefined) {
  useLayoutEffect(() => {
    rowsUp += 1;
    return () => {
      rowsUp -= 1;
      // The next row mounts in this same turn when text stays in the bar.
      queueMicrotask(() => {
        if (rowsUp > 0) return;
        lastTarget = null;
        setTextFormattingShown(false);
      });
    };
  }, []);
  useLayoutEffect(() => {
    if (!target || target === lastTarget) return;
    if (lastTarget !== null) setTextFormattingShown(false);
    lastTarget = target;
  }, [target]);
}

function Divider() {
  return <span className="chrome-divider" aria-hidden="true" />;
}

function FormatToggle({
  label,
  on,
  onClick,
  children,
}: {
  label: string;
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="chrome-text-toggle"
      aria-label={label}
      aria-pressed={on}
      data-tip={label}
      data-tip-side="below"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function AlignGlyph({ d, size }: { d: string; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d={d} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const cellTip = (label: string, side: string) => ({ "data-tip": label, "data-tip-side": side });

type TextToolSettingsProps = {
  kind: "text" | "callout";
  /** The words' own paint. */
  color: string;
  opacity: number;
  fontSizePx: number;
  format: TextFormat | undefined;
  /** The picked boxes don't agree on where their words sit. */
  alignMixed?: boolean;
  /** False when a picked box is no taller than its words. */
  canMoveUpDown?: boolean;
  onInk: (patch: { color?: string; opacity?: number }, meta?: ColourChangeMeta) => void;
  onFontSize: (fontSizePx: number) => void;
  onFormat: (patch: TextFormatPatch, meta?: ColourChangeMeta) => void;
  /** The box's own pills, for a pick of several boxes (which may differ). */
  box?: ReactNode;
  /** The picked box: picking another one shows its own pills again. */
  target?: string;
  /** A picked box: showing the words' settings also opens it for typing. */
  onEditText?: () => void;
};

/**
 * A text box's or callout's settings, as Survey's row: the box's paint, line
 * and head, then "Aa", which swaps them for the words' colour, font and
 * alignment. The armed tool and a picked box share it.
 */
export function TextToolSettings(props: TextToolSettingsProps) {
  const shown = useTextFormattingShown();
  useTextRow(props.target);
  return (
    <>
      {shown ? <WordSettings {...props} /> : props.box ?? <BoxSettings {...props} />}
      <Divider />
      <button
        type="button"
        className="chrome-text-toggle chrome-text-toggle--aa"
        aria-label="Edit text"
        aria-pressed={shown}
        data-tip={shown ? "Hide text formatting" : "Text formatting"}
        data-tip-side="below"
        onClick={() => {
          setTextFormattingShown(!shown);
          if (!shown) props.onEditText?.();
        }}
      >
        Aa
      </button>
    </>
  );
}

function BoxSettings({ kind, color, format, onFormat }: TextToolSettingsProps) {
  const frame = textBoxFrame(kind, color, format);
  const lineStyle = format?.lineStyle ?? "solid";
  const head = (format?.arrowheadStyle as ArrowheadStyle | undefined) ?? "solidTriangle";
  // A head from an imported PDF joins the list while it is the one in use.
  const heads = CALLOUT_HEADS.some((option) => option.value === head)
    ? CALLOUT_HEADS
    : [{ value: head, label: ENDING_NAMES[head] }, ...CALLOUT_HEADS];
  return (
    <>
      <ColourCluster
        tool={kind}
        swatch
        hasFill
        color={frame.border?.color ?? format?.borderColor ?? color}
        opacity={frame.border?.opacity ?? 0}
        fillColor={frame.fill?.color ?? "none"}
        fillOpacity={frame.fill?.opacity ?? 0}
        minOpacity={0}
        lineStyle={lineStyle}
        widthPx={format?.borderWidth ?? frame.linePx}
        onChange={(change, meta) => {
          const patch: TextFormatPatch = {};
          if (change.color) patch.borderColor = change.color.toLowerCase();
          if (change.opacity !== undefined) patch.borderOpacity = change.opacity;
          if (change.fillColor !== undefined) {
            patch.fillColor = change.fillColor === "none" ? "transparent" : change.fillColor.toLowerCase();
          }
          if (change.fillOpacity !== undefined) patch.fillOpacity = change.fillOpacity;
          onFormat(patch, meta);
        }}
      />
      <Divider />
      <WidthPill
        value={format?.borderWidth ?? 1}
        onChange={(borderWidth) =>
          // A width on a box with no border asks for one.
          onFormat({ borderWidth, ...(frame.border ? {} : { borderColor: format?.borderColor ?? color }) })
        }
      />
      <LineStylePill
        value={lineStyle}
        styles={kind === "callout" ? CALLOUT_LINE_STYLES : undefined}
        allowCloud
        onChange={(next) =>
          onFormat({
            lineStyle: next,
            ...(next === "cloud" && !format?.cloudIntensity ? { cloudIntensity: DEFAULT_CLOUD_INTENSITY } : {}),
          })
        }
      />
      {lineStyle === "cloud" ? (
        <CloudBumpControl
          value={format?.cloudIntensity ?? DEFAULT_CLOUD_INTENSITY}
          onChange={(cloudIntensity) => onFormat({ cloudIntensity })}
        />
      ) : null}
      {kind === "callout" ? (
        <PillMenu
          label="Arrowhead"
          value={heads.find((option) => option.value === head)!.label}
          preview={<StrokeSample width={22} height={14} pad={1} strokePx={1.5} endHead={head} headScale={0.8} />}
          width="var(--chrome-field-w-arrowhead)"
          menuClassName="chrome-menu--lines"
          testId="callout-arrowhead-pill"
        >
          {(close) =>
            heads.map((option) => (
              <MenuOption
                key={option.value}
                active={option.value === head}
                sample={<StrokeSample width={28} height={14} pad={1} strokePx={1.5} endHead={option.value} headScale={0.85} />}
                onPick={() => {
                  onFormat({ arrowheadStyle: option.value });
                  close();
                }}
              >
                {option.label}
              </MenuOption>
            ))
          }
        </PillMenu>
      ) : null}
    </>
  );
}

function WordSettings({ kind, color, opacity, fontSizePx, format, alignMixed, canMoveUpDown, onInk, onFontSize, onFormat }: TextToolSettingsProps) {
  const typedRoom = useTypedBoxRoom();
  const font = textFont(format);
  const size = pagePxToPt(fontSizePx);
  const sizes: readonly number[] = (FONT_SIZES as readonly number[]).includes(size) ? FONT_SIZES : [size, ...FONT_SIZES];
  return (
    <div className="contents" role="group" aria-label="Text format">
      <span className="chrome-text-caption">
        <span className="chrome-label" aria-hidden="true">Text</span>
        <ColourCluster
          tool={kind}
          color={color}
          opacity={opacity}
          firstPreset="none"
          onChange={(change, meta) =>
            onInk({
              ...(change.color ? { color: change.color.toLowerCase() } : {}),
              ...(change.opacity !== undefined ? { opacity: change.opacity } : {}),
            }, meta)
          }
        />
      </span>
      <Divider />
      <PillMenu
        label="Font"
        value={<span style={{ fontFamily: font.css }}>{font.label}</span>}
        width="var(--chrome-field-w-font)"
        testId="markup-font-pill"
      >
        {(close) =>
          TEXT_FONTS.map((option) => (
            <MenuOption
              key={option.value}
              label={option.label}
              active={option.value === font.value}
              onPick={() => {
                onFormat({ fontFamily: option.value });
                close();
              }}
            >
              <span style={{ fontFamily: option.css }}>{option.label}</span>
            </MenuOption>
          ))
        }
      </PillMenu>
      <PillMenu label="Font size" value={`${size} pt`} width="var(--chrome-field-w-fontsize)" testId="markup-font-size-pill">
        {(close) =>
          sizes.map((option) => (
            <MenuOption
              key={option}
              active={option === size}
              onPick={() => {
                onFontSize(ptToPagePx(option));
                close();
              }}
            >
              {`${option} pt`}
            </MenuOption>
          ))
        }
      </PillMenu>
      <Divider />
      {FLAGS.map((flag) => (
        <FormatToggle
          key={flag.key}
          label={flag.label}
          on={Boolean(format?.[flag.key])}
          onClick={() => onFormat({ [flag.key]: !format?.[flag.key] })}
        >
          <MaskedToolIcon src={`/survey-icons/tools/${flag.icon}.svg`} className="h-[13px] w-[13px]" />
        </FormatToggle>
      ))}
      <Divider />
      <PillMenu
        card
        label="Text alignment"
        spoken={textAlignButtonLabel(format?.textAlign, format?.verticalAlign, alignMixed)}
        value=""
        preview={<TextAlignGlyph textAlign={format?.textAlign} verticalAlign={format?.verticalAlign} mixed={alignMixed} />}
        width="45px"
        menuWidth="0px"
        menuClassName="chrome-menu--align"
        testId="markup-text-align-pill"
      >
        {(close) => (
          <TextAlignGrid
            textAlign={format?.textAlign}
            verticalAlign={format?.verticalAlign}
            mixed={alignMixed}
            canMoveUpDown={typedRoom ?? canMoveUpDown}
            tip={cellTip}
            onPick={(align) => {
              onFormat(align);
              close();
            }}
          />
        )}
      </PillMenu>
    </div>
  );
}
