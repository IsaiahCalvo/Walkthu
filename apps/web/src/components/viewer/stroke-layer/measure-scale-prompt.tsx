"use client";

import { useState, type FormEvent } from "react";
import {
  MEASURE_PRESETS,
  MEASURE_UNITS,
  isMeasureUnit,
  parseRealLength,
  scaleFromCalibration,
  scaleFromPreset,
  type MeasureScale,
  type MeasureUnit,
} from "@/lib/measure/measure-scale";
import { DIALOG_INPUT } from "@/components/dialog-look";
import { SELECT_FIELD } from "@/components/upload/home/home-control-classes";

/** Survey's two groups, by its names. */
const PRESET_GROUPS = [
  { label: "Architectural", presets: MEASURE_PRESETS.filter((preset) => preset.unit === "ft") },
  { label: "Ratio", presets: MEASURE_PRESETS.filter((preset) => preset.unit !== "ft") },
];

/** The dialog field look on a drop-down: 32px, 6px corners, an edge line. */
const SCALE_SELECT = `${SELECT_FIELD} h-8 pointer-coarse:min-h-11 rounded-[6px] bg-[var(--paper-deep)] px-1.5 text-[13px] text-[var(--ink)]`;

/**
 * Asks for the sheet's scale the first time something is measured on it, or
 * after Set scale. A drawn two-point line can calibrate ("this line is
 * 20' 6"") as in Survey; otherwise pick the drawing's printed scale.
 */
export function MeasureScalePrompt({
  calibrationLengthPt,
  current,
  onApply,
  onDrawCalibration,
  onCancel,
}: {
  /** The drawn line's length in PDF points, when it can calibrate. */
  calibrationLengthPt: number | null;
  current: MeasureScale | null;
  onApply: (scale: MeasureScale) => void;
  onDrawCalibration?: () => void;
  onCancel: () => void;
}) {
  const canCalibrate = calibrationLengthPt !== null && calibrationLengthPt > 0;
  const [mode, setMode] = useState<"calibrate" | "preset">(canCalibrate ? "calibrate" : "preset");
  const [presetId, setPresetId] = useState<string>(
    MEASURE_PRESETS.find((preset) => preset.label === current?.label)?.id ?? "1/4",
  );
  const [length, setLength] = useState("");
  const [unit, setUnit] = useState<MeasureUnit>(current?.unit ?? "ft");
  const [error, setError] = useState<string | null>(null);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (mode === "preset") {
      const scale = scaleFromPreset(presetId);
      if (scale) onApply(scale);
      return;
    }
    const real = parseRealLength(length, unit);
    const scale =
      real !== null && calibrationLengthPt ? scaleFromCalibration(calibrationLengthPt, real, unit) : null;
    if (!scale) {
      setError(`Type a length, like 20' 6" or 6 m.`);
      return;
    }
    onApply(scale);
  };

  return (
    <form
      data-testid="measure-scale-prompt"
      role="dialog"
      aria-label="Page scale"
      onSubmit={submit}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        // Keep the open path's Enter / Escape / Backspace keys out of the form.
        event.stopPropagation();
        if (event.key === "Escape") onCancel();
      }}
      className="flex w-[248px] flex-col gap-2 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] p-3 text-xs text-[var(--text-primary)] shadow-[var(--shadow-float)]"
    >
      <div className="text-[13px] font-medium">Set the page scale</div>
      {canCalibrate ? (
        <label className="flex items-center gap-2">
          <input
            type="radio"
            className="accent-[var(--accent)]"
            name="measure-scale-mode"
            checked={mode === "calibrate"}
            onChange={() => setMode("calibrate")}
          />
          This line is
        </label>
      ) : null}
      {canCalibrate && mode === "calibrate" ? (
        <div className="flex gap-2 pl-5">
          <input
            autoFocus
            aria-label="Real length of the line"
            value={length}
            placeholder={`20' 6"`}
            onChange={(event) => {
              setLength(event.target.value);
              setError(null);
            }}
            className={`${DIALOG_INPUT} flex-1`}
          />
          <select
            aria-label="Unit"
            value={unit}
            onChange={(event) => {
              if (isMeasureUnit(event.target.value)) setUnit(event.target.value);
            }}
            className={SCALE_SELECT}
          >
            {(Object.keys(MEASURE_UNITS) as MeasureUnit[]).map((key) => (
              <option key={key} value={key}>
                {MEASURE_UNITS[key].label}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <label className="flex items-center gap-2">
        {canCalibrate ? (
          <input
            type="radio"
            className="accent-[var(--accent)]"
            name="measure-scale-mode"
            checked={mode === "preset"}
            onChange={() => setMode("preset")}
          />
        ) : null}
        Drawing scale
      </label>
      {mode === "preset" ? (
        <select
          autoFocus={!canCalibrate}
          aria-label="Drawing scale"
          value={presetId}
          onChange={(event) => setPresetId(event.target.value)}
          className={`${SCALE_SELECT} ${canCalibrate ? "ml-5" : ""}`}
        >
          {PRESET_GROUPS.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.presets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      ) : null}
      {onDrawCalibration ? (
        <button type="button" className="self-start text-[var(--accent)]" onClick={onDrawCalibration}>
          Calibrate with a line
        </button>
      ) : null}
      {error ? (
        <div role="alert" className="text-[var(--danger-text)]">
          {error}
        </div>
      ) : null}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onCancel} className="h-8 rounded px-3 text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]">
          Cancel
        </button>
        <button type="submit" className="h-8 rounded bg-[var(--accent)] px-3 font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]">
          Save
        </button>
      </div>
    </form>
  );
}
