"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { buttonClass } from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { HomeIcon } from "@/components/upload/home/home-icons";
import {
  MEASURE_PRESETS,
  MEASURE_UNITS,
  copyMeasureScale,
  scaleFromCalibration,
  scaleFromPreset,
  type MeasureDisplay,
  type MeasureScale,
  type MeasureUnit,
  type PaperUnit,
} from "@/lib/measure/measure-scale";
import { usePhoneLayout } from "@/lib/phone-layout";
import MeasureScaleSheet from "@/vendor/survey-viewer/src/mobile/MeasureScaleSheet.jsx";
import { readUnits } from "@/vendor/survey-viewer/src/utils/annotationPreferences.js";
import {
  CUSTOM_SCALE_TITLE_MAX,
  DECIMAL_PRECISIONS,
  FRACTION_PRECISIONS,
  MEASURE_DISPLAYS,
  PAPER_UNITS,
  customMeasureScale,
  customScaleInputs,
  displayFollowingUnit,
  displayForScaleUnit,
  isFractionalDisplay,
  normalizeMeasurePrecision,
  typedUnitForDisplay,
} from "@/vendor/survey-viewer/src/utils/measure/measureFormat";
import {
  customMeasureScaleIndex,
  forgetCustomMeasureScale,
  loadCustomMeasureScales,
  loadRecentMeasureScales,
  rememberCustomMeasureScale,
  rememberRecentMeasureScale,
} from "@/vendor/survey-viewer/src/utils/measure/measureScale";
import {
  lengthHint,
  paperLengthWords,
  parseRealLength,
} from "@/vendor/survey-viewer/src/utils/measure/realLength";
import { moveGroupFocus } from "@/vendor/survey-viewer/src/utils/radioGroupKeys";
import { MenuOption, PillMenu } from "../markup-style-controls";
import "./measure-scale-dialog.css";

const ARCHITECTURAL = MEASURE_PRESETS.filter((preset) => preset.unit === "ft");
const RATIO = MEASURE_PRESETS.filter((preset) => preset.unit !== "ft");

export type ApplyScaleOptions = {
  allPages: boolean;
  setDefault: boolean;
  /** Measurements on a scale of their own take this one too. */
  resetOwn: boolean;
};

/**
 * Survey's "Set page scale" (MeasureScaleDialog.jsx): with a drawn calibration
 * line it asks that line's real length; without one, a printed scale, a custom
 * one, or "Calibrate instead". From the Measurement card it adds or edits one
 * measurement's own scale: the custom row, Title, Units and Precision only.
 * A phone has Survey's drawer (MeasureScaleSheet.jsx) over the same values.
 */
export function MeasureScaleDialog({
  pageNumber,
  pageCount = 1,
  lengthPt = null,
  currentScale,
  onApply,
  onCalibrate,
  onCancel,
  markMode = null,
  editIndex = -1,
}: {
  pageNumber: number;
  pageCount?: number;
  /** The drawn calibration line's length in PDF points. */
  lengthPt?: number | null;
  currentScale: MeasureScale | null;
  onApply: (scale: MeasureScale, options: ApplyScaleOptions) => void;
  onCalibrate: () => void;
  onCancel: () => void;
  markMode?: "add" | "edit" | null;
  /** The custom scale an edit replaces in the list. */
  editIndex?: number;
}) {
  const phone = usePhoneLayout();
  const calibrating = lengthPt !== null && lengthPt > 0;
  const [real, setReal] = useState("");
  // With no scale yet, it starts from the Units picked in Settings > Annotations.
  const [metric] = useState(() => readUnits() === "metric");
  const startUnit = currentScale?.unit ?? (metric ? "m" : "ft");
  const [unit, setUnit] = useState<MeasureUnit>(startUnit);
  const [preset, setPreset] = useState<string>(
    () => MEASURE_PRESETS.find((each) => each.label === currentScale?.label)?.id ?? (metric ? "1:100" : "1/4"),
  );
  const [recent] = useState(() => loadRecentMeasureScales());
  const [recentPick, setRecentPick] = useState<number | null>(null);
  const [allPages, setAllPages] = useState(false);
  const [setDefault, setSetDefault] = useState(false);
  const [resetOwn, setResetOwn] = useState(false);
  const [custom, setCustom] = useState(
    () =>
      Boolean(markMode) ||
      (!calibrating &&
        Boolean(currentScale?.display) &&
        !MEASURE_PRESETS.some((each) => each.label === currentScale?.label)),
  );
  const [display, setDisplay] = useState<MeasureDisplay>(
    () => currentScale?.display ?? displayForScaleUnit(startUnit),
  );
  const [precision, setPrecision] = useState(() => normalizeMeasurePrecision(display, currentScale?.precision));
  const [typed] = useState(() => (custom ? customScaleInputs(currentScale) : null));
  const [paper, setPaper] = useState(typed?.paper || "1");
  const [paperUnit, setPaperUnit] = useState<PaperUnit>(typed?.paperUnit ?? "in");
  const [customReal, setCustomReal] = useState(typed?.real ?? "");
  const [title, setTitle] = useState(typed?.title ?? "");
  const [customs, setCustoms] = useState(() => loadCustomMeasureScales());

  const pickCustom = (saved: MeasureScale) => {
    const inputs = customScaleInputs(saved);
    if (!inputs || !saved.display) return;
    setCustom(true);
    setPaper(inputs.paper);
    setPaperUnit(inputs.paperUnit);
    setCustomReal(inputs.real);
    setTitle(inputs.title);
    setDisplay(saved.display);
    setPrecision(normalizeMeasurePrecision(saved.display, saved.precision));
  };
  const pickDisplay = (next: MeasureDisplay) => {
    setDisplay(next);
    if (isFractionalDisplay(next) !== isFractionalDisplay(display)) {
      setPrecision(normalizeMeasurePrecision(next, null));
    }
  };

  const customUnit = typedUnitForDisplay(display);
  const base = calibrating
    ? scaleFromCalibration(lengthPt, parseRealLength(real, unit) ?? 0, unit)
    : recentPick !== null
      ? recent[recentPick]!
      : scaleFromPreset(preset);
  // The units follow the scale picked: 1:100 or 12.5 m reads in metric, 1/4" in
  // feet and inches. Units chosen by hand stay.
  const unitsPicked = useRef(false);
  const followUnit = (nextUnit: MeasureUnit) => {
    const next = unitsPicked.current ? null : displayFollowingUnit(display, base?.unit ?? unit, nextUnit);
    if (next) pickDisplay(next);
  };
  const scale =
    custom && !calibrating
      ? customMeasureScale({ paper, paperUnit, realText: customReal, display, precision, title })
      : base && { ...base, display, precision };
  // Why Apply is off, when something typed can't be read.
  const hint = scale
    ? null
    : calibrating
      ? lengthHint(real, unit)
      : custom
        ? lengthHint(paper, paperUnit) || lengthHint(customReal, customUnit)
        : null;
  const hintLine = (
    <div id="measure-scale-hint" role="status" className="measure-scale__hint">
      {hint}
    </div>
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!scale) return;
    if (markMode === "edit" && editIndex >= 0) forgetCustomMeasureScale(editIndex);
    if (scale.custom) rememberCustomMeasureScale(scale);
    if (!markMode) rememberRecentMeasureScale(scale);
    onApply(copyMeasureScale(scale), { allPages: allPages && pageCount > 1, setDefault, resetOwn });
  };

  if (phone) {
    const pickScale = (nextUnit: MeasureUnit, take: () => void) => {
      setCustom(false);
      take();
      followUnit(nextUnit);
    };
    return (
      <MeasureScaleSheet
        markMode={markMode}
        pageNumber={pageNumber}
        pageCount={pageCount}
        currentScale={currentScale}
        scale={scale}
        hint={hint}
        plusOn
        line={
          calibrating
            ? {
                unit,
                real,
                setReal,
                setUnit: (next: MeasureUnit) => {
                  setUnit(next);
                  followUnit(next);
                },
                paper: paperLengthWords(lengthPt, ["m", "cm", "mm"].includes(unit)),
              }
            : null
        }
        preset={{
          id: preset,
          recent,
          recentPick,
          pick: (id: string) =>
            pickScale(MEASURE_PRESETS.find((each) => each.id === id)!.unit, () => {
              setPreset(id);
              setRecentPick(null);
            }),
          pickRecent: (index: number) => pickScale(recent[index]!.unit, () => setRecentPick(index)),
        }}
        custom={{
          on: custom,
          turnOn: () => setCustom(true),
          turnOff: () => setCustom(false),
          paper,
          setPaper,
          paperUnit,
          setPaperUnit,
          real: customReal,
          setReal: setCustomReal,
          realUnit: customUnit,
          fractional: isFractionalDisplay(display),
          title,
          setTitle,
          titleHint: customMeasureScale({ paper, paperUnit, realText: customReal, display, precision })?.label,
          saved: customs,
          savedIndex: custom ? customMeasureScaleIndex(customs, scale) : -1,
          pickSaved: pickCustom,
          removeSaved: (index: number) => setCustoms(forgetCustomMeasureScale(index)),
        }}
        units={{
          display,
          setDisplay: (next: MeasureDisplay) => {
            unitsPicked.current = true;
            pickDisplay(next);
          },
          precision,
          setPrecision,
        }}
        reach={{ allPages, setAllPages, resetOwn, setResetOwn, setDefault, setSetDefault }}
        onCalibrate={onCalibrate}
        onSubmit={submit}
        onCancel={onCancel}
      />
    );
  }

  const chip = (key: string, label: ReactNode, active: boolean, onPick: () => void) => (
    <button
      key={key}
      type="button"
      role="radio"
      aria-checked={active}
      data-plain-states
      className={`measure-scale__chip${active ? " is-active" : ""}`}
      onClick={onPick}
    >
      {label}
    </button>
  );
  const chips = (label: string, children: ReactNode, kind = "") => (
    <div
      role="radiogroup"
      aria-label={label}
      className={`measure-scale__chips${kind ? ` measure-scale__chips--${kind}` : ""}`}
      onKeyDown={moveGroupFocus}
    >
      {children}
    </div>
  );
  const presetChips = (presets: ReadonlyArray<(typeof MEASURE_PRESETS)[number]>) =>
    presets.map((each) =>
      chip(each.id, each.label, recentPick === null && preset === each.id, () => {
        setPreset(each.id);
        setRecentPick(null);
        followUnit(each.unit);
      }),
    );

  const name = markMode === "edit" ? "Edit scale" : markMode ? "Add scale" : "Set page scale";
  return createPortal(
    <DialogScrim
      onClose={onCancel}
      className="z-[1000] py-4"
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={name}
        data-measure-scale-dialog=""
        className="measure-scale__card"
        onSubmit={submit}
      >
        <div className="measure-scale__head">
          <div className="min-w-0">
            <div className="measure-scale__title">{name}</div>
            <div className="measure-scale__sub">
              {markMode
                ? "For this measurement; kept under Custom scales"
                : `Page ${pageNumber}${currentScale ? ` · now ${currentScale.label}` : " · no scale yet"}`}
            </div>
          </div>
          <DialogCloseButton onClick={onCancel} touchTarget />
        </div>
        <div className="measure-scale__body">
          {calibrating ? (
            <>
              <label className="measure-scale__label" htmlFor="measure-real-length">
                Real length of the line you drew{" "}
                <span className="font-normal">({paperLengthWords(lengthPt, ["m", "cm", "mm"].includes(unit))})</span>
              </label>
              <input
                id="measure-real-length"
                autoFocus
                autoComplete="off"
                className="measure-scale__field"
                aria-invalid={Boolean(hint)}
                aria-describedby="measure-scale-hint"
                placeholder={unit === "ft" ? `e.g. 20' 6"` : "0"}
                value={real}
                onChange={(event) => setReal(event.target.value)}
              />
              {hintLine}
              <div className="measure-scale__label">Measured in</div>
              {chips(
                "Unit",
                (Object.keys(MEASURE_UNITS) as MeasureUnit[]).map((each) =>
                  chip(each, MEASURE_UNITS[each].label, unit === each, () => {
                    setUnit(each);
                    followUnit(each);
                  }),
                ),
                "units",
              )}
            </>
          ) : (
            <>
              {markMode ? null : (
                <>
                  <div className="measure-scale__label">Scale</div>
                  {chips(
                    "Scale kind",
                    <>
                      {chip("preset", "Preset", !custom, () => setCustom(false))}
                      {chip("custom", "Custom", custom, () => setCustom(true))}
                    </>,
                    "pair",
                  )}
                </>
              )}
              {!markMode && customs.length > 0 ? (
                <>
                  <div className="measure-scale__label">Custom scales</div>
                  {chips(
                    "Custom scale",
                    customs.map((saved, index) => (
                      <span key={`${saved.label}-${index}`} className="measure-scale__custom-chip">
                        {chip(
                          `custom-${index}`,
                          saved.label,
                          custom && customMeasureScaleIndex(customs, scale) === index,
                          () => pickCustom(saved),
                        )}
                        <button
                          type="button"
                          className="measure-scale__custom-remove"
                          aria-label={`Remove ${saved.label}`}
                          data-tip="Remove"
                          data-plain-states
                          onClick={() => setCustoms(forgetCustomMeasureScale(index))}
                        >
                          <HomeIcon name="close" size={10} style={{ width: 10, height: 10 }} />
                        </button>
                      </span>
                    )),
                    "custom",
                  )}
                </>
              ) : null}
              {custom ? (
                <>
                  <div className="measure-scale__custom">
                    <input
                      className="measure-scale__field measure-scale__field--paper"
                      aria-label="Drawing measurement"
                      aria-describedby="measure-scale-hint"
                      inputMode="decimal"
                      value={paper}
                      onChange={(event) => setPaper(event.target.value)}
                    />
                    <span className="measure-scale__select measure-scale__select--paper">
                      <PillMenu label="Drawing unit" value={paperUnit} width="72px" menuClassName="measure-scale__menu">
                        {(close) =>
                          PAPER_UNITS.map((each) => (
                            <MenuOption
                              key={each}
                              active={paperUnit === each}
                              onPick={() => {
                                setPaperUnit(each);
                                close();
                              }}
                            >
                              {each}
                            </MenuOption>
                          ))
                        }
                      </PillMenu>
                    </span>
                    <span aria-hidden="true">=</span>
                    <input
                      className="measure-scale__field measure-scale__field--real"
                      aria-label="Real distance"
                      aria-describedby="measure-scale-hint"
                      inputMode={isFractionalDisplay(display) ? "text" : "decimal"}
                      placeholder={isFractionalDisplay(display) ? `8' 6"` : "10"}
                      value={customReal}
                      onChange={(event) => setCustomReal(event.target.value)}
                    />
                    <span className="measure-scale__unit">{customUnit}</span>
                  </div>
                  {hintLine}
                  <label className="measure-scale__label" htmlFor="measure-custom-title">
                    Title
                  </label>
                  <input
                    id="measure-custom-title"
                    className="measure-scale__field"
                    autoComplete="off"
                    maxLength={CUSTOM_SCALE_TITLE_MAX}
                    placeholder={
                      customMeasureScale({ paper, paperUnit, realText: customReal, display, precision })?.label ??
                      "Scale name"
                    }
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                </>
              ) : (
                <>
                  {recent.length > 0 ? (
                    <>
                      <div className="measure-scale__label">Recent</div>
                      {chips(
                        "Recent scale",
                        recent.map((each, index) =>
                          chip(`recent-${index}`, each.label, recentPick === index, () => {
                            setRecentPick(index);
                            followUnit(each.unit);
                          }),
                        ),
                      )}
                    </>
                  ) : null}
                  <div className="measure-scale__label">Architectural</div>
                  {chips("Architectural scale", presetChips(ARCHITECTURAL))}
                  <div className="measure-scale__label">Ratio</div>
                  {chips("Ratio scale", presetChips(RATIO))}
                </>
              )}
              {markMode ? null : <button type="button" data-plain-states className="measure-scale__calibrate" onClick={onCalibrate}>
                <span className="measure-scale__calibrate-glyph" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 20 20 4" />
                    <path d="M4 15v5h5M20 9V4h-5" />
                  </svg>
                </span>
                <span>
                  <span className="measure-scale__calibrate-title">Calibrate instead</span>
                  <span className="measure-scale__calibrate-sub">Draw a line over a known distance</span>
                </span>
              </button>}
            </>
          )}
          <div className="measure-scale__formats">
            <div className="measure-scale__select measure-scale__format-units">
              <span className="measure-scale__label" aria-hidden="true">Units</span>
              <PillMenu
                label="Units"
                value={MEASURE_DISPLAYS.find((each) => each.id === display)!.label}
                width="100%"
                menuClassName="measure-scale__menu"
                menuAsWide
              >
                {(close) =>
                  MEASURE_DISPLAYS.map((each) => (
                    <MenuOption
                      key={each.id}
                      active={display === each.id}
                      onPick={() => {
                        unitsPicked.current = true;
                        pickDisplay(each.id);
                        close();
                      }}
                    >
                      {each.label}
                    </MenuOption>
                  ))
                }
              </PillMenu>
            </div>
            <div className="measure-scale__select measure-scale__format-precision">
              <span className="measure-scale__label" aria-hidden="true">Precision</span>
              <PillMenu
                label="Precision"
                value={
                  (isFractionalDisplay(display) ? FRACTION_PRECISIONS : DECIMAL_PRECISIONS).find(
                    (each) => each.value === precision,
                  )!.label
                }
                width="100%"
                menuClassName="measure-scale__menu"
                menuAsWide
              >
                {(close) =>
                  (isFractionalDisplay(display) ? FRACTION_PRECISIONS : DECIMAL_PRECISIONS).map((each) => (
                    <MenuOption
                      key={each.value}
                      active={precision === each.value}
                      onPick={() => {
                        setPrecision(each.value);
                        close();
                      }}
                    >
                      {each.label}
                    </MenuOption>
                  ))
                }
              </PillMenu>
            </div>
          </div>
          {markMode ? null : (
            <>
              <label className="measure-scale__check">
                <input type="checkbox" checked={resetOwn} onChange={(event) => setResetOwn(event.target.checked)} />
                Apply to existing measurements (ones on their own scale too)
              </label>
              <label className="measure-scale__check">
                <input type="checkbox" checked={setDefault} onChange={(event) => setSetDefault(event.target.checked)} />
                Set as default (new drawings start at this scale)
              </label>
            </>
          )}
          {pageCount > 1 && !markMode ? (
            <>
              <div className="measure-scale__label">Apply to</div>
              {chips(
                "Apply to",
                <>
                  {chip("this-page", "This page", !allPages, () => setAllPages(false))}
                  {chip("all-pages", `All ${pageCount} pages`, allPages, () => setAllPages(true))}
                </>,
                "pair",
              )}
            </>
          ) : null}
        </div>
        <div className="measure-scale__foot">
          <button type="button" className={`${buttonClass("ghost")} measure-scale__btn`} onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className={`${buttonClass("primary")} measure-scale__btn`} disabled={!scale}>
            {markMode === "edit" ? "Save" : markMode ? "Add" : "Apply"}
          </button>
        </div>
      </form>
    </DialogScrim>,
    document.body,
  );
}
