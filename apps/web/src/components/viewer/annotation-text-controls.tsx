"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { AnnotationTextFormat } from "@/lib/annotation-text";
import AnnotationDropdown from "./survey/components/AnnotationDropdown";
import { SurveyIcon } from "./survey/SurveyIcon";
import { planTextRowStep, textRowLook } from "./survey/utils/responsiveToolbar";

const FONTS = [
  "Arial",
  "Helvetica",
  "Times New Roman",
  "Courier New",
  "Georgia",
  "Verdana",
];
const TOGGLES = [
  ["bold", "Bold", "bold"],
  ["italic", "Italic", "italic"],
  ["underline", "Underline", "underline"],
  ["strike", "Strikethrough", "strike"],
] as const;
const ALIGN = [
  ["left", "Align left", "alignLeft"],
  ["center", "Align center", "alignCenter"],
  ["right", "Align right", "alignRight"],
] as const;
const VERTICAL = [
  ["top", "Align top", "alignTop"],
  ["middle", "Align middle", "alignMiddle"],
  ["bottom", "Align bottom", "alignBottom"],
] as const;

export function AnnotationTextControls({
  format = {},
  onChange,
  fontSizeControl,
  callout = false,
}: {
  format?: AnnotationTextFormat;
  onChange: (format: AnnotationTextFormat) => void;
  fontSizeControl?: ReactNode;
  callout?: boolean;
}) {
  const [fontsOpen, setFontsOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [span, setSpan] = useState(1440);
  const host = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const target =
      host.current?.closest('[data-testid="viewer-tool-subrow-slot"]') ??
      host.current?.parentElement;
    if (!target) return;
    const measure = () =>
      setSpan(
        Math.min(window.innerWidth, target.clientWidth || window.innerWidth),
      );
    measure();
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(measure);
    observer?.observe(target);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  const look = textRowLook(
    planTextRowStep(span, { verticalAlign: !callout }).step,
  );
  const update = (patch: AnnotationTextFormat) =>
    onChange({ ...format, ...patch });
  const button = (
    label: string,
    icon: string,
    active: boolean,
    action: () => void,
  ) => (
    <button
      key={label}
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onPointerDown={(event) => event.preventDefault()}
      onClick={action}
      className="chrome-text-toggle flex h-5 w-[22px] shrink-0 items-center justify-center rounded text-[var(--text-2)] hover:bg-[var(--surface-3)]"
      style={
        active
          ? {
              color: "var(--text-1)",
              backgroundImage:
                "linear-gradient(var(--surface-3),var(--surface-3))",
            }
          : undefined
      }
    >
      <SurveyIcon name={icon} size={13} />
    </button>
  );
  const group = (
    folded: boolean,
    key: string,
    label: string,
    icon: string,
    closeOnPick: boolean,
    buttons: ReactNode,
  ) =>
    folded ? (
      <AnnotationDropdown
        open={openGroup === key}
        onOpenChange={(open) => setOpenGroup(open ? key : null)}
        label={label}
        preview={<SurveyIcon name={icon} size={14} />}
        compact
        contentWidth="0px"
        dataMarker="data-text-row-fold"
        preserveFocus
        outsideBoundarySelector="[contenteditable], [data-rich-text-toolbar]"
      >
        <div
          role="toolbar"
          aria-label={label}
          className="flex items-center gap-1"
          onClick={closeOnPick ? () => setOpenGroup(null) : undefined}
        >
          {buttons}
        </div>
      </AnnotationDropdown>
    ) : (
      <div className="flex items-center" role="group" aria-label={label}>
        {buttons}
      </div>
    );
  return (
    <div
      ref={host}
      className="flex min-w-0 items-center gap-2"
      data-text-row-step={look.step}
    >
      <AnnotationDropdown
        open={fontsOpen}
        onOpenChange={setFontsOpen}
        label="Font"
        value={format.fontFamily ?? "Arial"}
        options={(format.fontFamily && !FONTS.includes(format.fontFamily)
          ? [format.fontFamily, ...FONTS]
          : FONTS
        ).map((value) => ({
          value,
          label: value,
          style: { fontFamily: value },
        }))}
        onSelect={(fontFamily) => update({ fontFamily: String(fontFamily) })}
        preserveFocus
        width={look.shortFont ? "76px" : "var(--chrome-field-w-font, 104px)"}
        contentWidth="160px"
        dataMarker="data-font-family-menu"
      />
      {fontSizeControl}
      <div className="chrome-divider" />
      {group(
        look.foldStyle,
        "style",
        "Text style",
        "bold",
        false,
        TOGGLES.map(([key, label, icon]) =>
          button(label, icon, Boolean(format[key]), () =>
            update({ [key]: !format[key] }),
          ),
        ),
      )}
      <div className="chrome-divider" />
      {group(
        look.foldAlign,
        "align",
        "Text alignment",
        ALIGN.find(([value]) => value === (format.textAlign ?? "left"))?.[2] ??
          "alignLeft",
        true,
        ALIGN.map(([value, label, icon]) =>
          button(label, icon, (format.textAlign ?? "left") === value, () =>
            update({ textAlign: value }),
          ),
        ),
      )}
      {!callout ? (
        <>
          <div className="chrome-divider" />
          {group(
            look.foldVertical,
            "vertical",
            "Vertical alignment",
            VERTICAL.find(
              ([value]) => value === (format.verticalAlign ?? "top"),
            )?.[2] ?? "alignTop",
            true,
            VERTICAL.map(([value, label, icon]) =>
              button(
                label,
                icon,
                (format.verticalAlign ?? "top") === value,
                () => update({ verticalAlign: value }),
              ),
            ),
          )}
        </>
      ) : null}
    </div>
  );
}
