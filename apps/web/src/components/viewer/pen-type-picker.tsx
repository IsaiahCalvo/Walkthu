"use client";

/**
 * Survey's three-pen picker (ported 1:1 from Survey src/components/PenTypePicker.jsx):
 * Basic ("Fixed width"), Pro ("Variable width"), Calligraphy ("Dynamic width").
 * Each round disc draws a live sample stroke using the exact same width-factor math.
 */
import { useWebFeatureOn } from "@/lib/use-web-feature";
import {
  PEN_TYPES,
  variableWidthPreviewD,
  type PenType,
} from "@/lib/markup-geometry/pen-types";
import { penWidthFactors } from "@/lib/markup-geometry/pen-width";
import { PillMenu } from "./markup-style-controls";

const SAMPLE = (() => {
  const pts: Array<{ x: number; y: number; t: number }> = [];
  let t = 0;
  for (let i = 0; i <= 40; i += 1) {
    const u = i / 40;
    const x = 6 + u * 36;
    const y = 18 + Math.sin(u * Math.PI * 2) * 7;
    const speed = 0.2 + 1.4 * Math.sin(u * Math.PI);
    const prev = pts[pts.length - 1];
    if (prev) t += Math.hypot(x - prev.x, y - prev.y) / speed;
    pts.push({ x, y, t });
  }
  return pts;
})();

export function PenTypeSample({
  type,
  width = 3,
  color = "currentColor",
}: {
  type: PenType;
  width?: number;
  color?: string;
}) {
  const factors = penWidthFactors(SAMPLE, type, width) ?? SAMPLE.map(() => 1);
  const d = variableWidthPreviewD(
    SAMPLE,
    factors.map((f) => Math.max(0.25, (width * f) / 2)),
  );
  return (
    <svg width="48" height="36" viewBox="0 0 48 36" aria-hidden="true" focusable="false">
      <path d={d} fill={color} fillRule="nonzero" />
    </svg>
  );
}

export function PenTypeTiles({
  value,
  onPick,
  onPicked,
}: {
  value: PenType | null;
  onPick: (type: PenType) => void;
  onPicked?: (type: PenType) => void;
}) {
  return (
    <div className="pen-types" role="radiogroup" aria-label="Pen type" data-pen-types="true">
      {PEN_TYPES.map((type) => {
        const on = type.id === value;
        return (
          <button
            key={type.id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`${type.label}: ${type.sub}`}
            data-pen-type={type.id}
            data-tip={`${type.label}: ${type.sub}`}
            data-tip-side="below"
            className={`pen-types__tile${on ? " is-current" : ""}`}
            onClick={() => {
              if (!on) onPick(type.id);
              onPicked?.(type.id);
            }}
          >
            <span className="pen-types__disc">
              <PenTypeSample type={type.id} />
            </span>
            <span className="pen-types__name">{type.label}</span>
            <span className="pen-types__sub">{type.sub}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Survey's Pen type pill: names the active pen and opens the three round tiles. */
export function PenTypeMenu({
  value,
  onPick,
}: {
  value: PenType | null;
  onPick: (type: PenType) => void;
}) {
  const suiteMatch = useWebFeatureOn("suite-match");
  const label =
    value === null
      ? "Mixed"
      : (PEN_TYPES.find((type) => type.id === value)?.label ?? "Basic");
  return (
    <PillMenu
      label="Pen type"
      value={label}
      preview={
        <span className="pen-types__pill-sample">
          <PenTypeSample type={value ?? "basic"} width={2.4} />
        </span>
      }
      width={suiteMatch ? "var(--chrome-field-w-pen)" : "var(--chrome-field-w-arrowhead)"}
      menuWidth="auto"
      testId="markup-pen-type-pill"
    >
      {(close) => (
        <div
          className={suiteMatch ? "pen-types-popover pen-types-popover--suite" : "pen-types-popover"}
          data-pen-type-menu="true"
        >
          <PenTypeTiles
            value={value}
            onPick={onPick}
            onPicked={() => close()}
          />
        </div>
      )}
    </PillMenu>
  );
}
