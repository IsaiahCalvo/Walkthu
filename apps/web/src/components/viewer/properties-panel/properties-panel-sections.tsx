"use client";

import { useMemo, useRef, useState } from "react";
import { counterPinColor } from "@/lib/counter-marks";
import { HATCH_PATTERNS } from "@/lib/markup-geometry/hatch";
import { OFFERED_PEN_TYPES, PEN_TYPES } from "@/lib/markup-geometry/pen-types";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { dispatchWalkthroughEvent, type WalkthroughStrokeStylePatch } from "@/lib/walkthrough-events";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { FILL_QUICK_COLOURS, FILL_QUICK_COLOUR_NAMES } from "@/vendor/survey-viewer/src/utils/quickStylePresets";
import { useGroupPaint, type OnStyle } from "../group-style-row";
import { HatchIcon } from "../hatch-icon";
import { ColourCluster, EndingsCard, LINE_STYLE_LABELS, PillLineSample, type LineStyleOption } from "../markup-style-controls";
import { ColourDots } from "../colour-pick";
import { pagePxToPt, ptToPagePx } from "../markup-units";
import type { GroupStyle } from "../selection/group-style";
import { recolourPatch } from "../selection/mark-colours";
import {
  clampPickMove,
  editPickedPdfMarks,
  holdPickedPdfMarks,
  type PickedMarkFacts,
  type PickEdit,
} from "../selection/pick-move";
import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import { shiftMark } from "../stroke-layer/mark-clipboard";
import type { PageSizePt } from "../stroke-layer/measure-tool";
import { editedOwnMark } from "./own-mark-facts";
import { NoteBox, NumberBox, PanelSection, SliderRow, SubjectBox } from "./properties-panel-fields";
import {
  formatPt,
  MIN_TYPED_SIZE,
  readPanelTransform,
  selectedColours,
  sharedWords,
  wrapDegrees,
  type PanelTransform,
  type PlannedChange,
} from "./properties-panel-model";
import { requestPropertiesApply } from "./properties-panel-store";

const THICKNESS_TICKS = [1, 2, 3, 6, 10, 50];
const OPACITY_TICKS = [25, 50, 75, 100];
const TEXT_SIZE_TICKS = [12, 24, 36, 48, 60, 72];
const LINE_STYLES: readonly LineStyleOption[] = ["solid", "dashed", "dotted", "longDash", "dashDot", "cloud"];
/** A callout's line has no long dash and no dash and dot (Survey). */
const CALLOUT_LINE_STYLES: readonly LineStyleOption[] = ["solid", "dashed", "dotted", "cloud"];

const percent = (value: number) => Math.round(value * 100);
const pickOf = (marks: readonly PickedMarkFacts[]) => marks.map(({ id }) => id).join();

type SectionsProps = {
  walkthroughId: string;
  /** The picked marks drawn here. The PDF's own ones are reached through their layer. */
  picked: readonly AnnotationRecord[];
  hasPdfMarks: boolean;
  /** Every picked mark. */
  marks: readonly PickedMarkFacts[];
  /** The pick's paint; null when it holds no mark with a paint of its own. */
  group: GroupStyle | null;
  page: PageSizePt;
  /** The kind's name, shown in an empty Subject box. */
  kind: string;
};

/** What a mark on the desk can change, in Survey's sections and order (SelectionPropertiesPanel.jsx). */
export function PropertiesPanelSections({ walkthroughId, picked, hasPdfMarks, marks, group, page, kind }: SectionsProps) {
  const locked = marks.every((mark) => mark.locked);

  /** One change to every picked mark that takes it, as one Undo step. */
  const edit = (change: PickEdit) => {
    const changes = picked.flatMap(({ id, stroke }) => {
      const next = editedOwnMark(stroke as CanonicalAnnotationStroke, change, page);
      return next ? [{ annotationId: id, stroke: next }] : [];
    });
    const groupId = hasPdfMarks ? crypto.randomUUID() : undefined;
    if (changes.length > 0) requestPropertiesApply({ walkthroughId, changes, groupId });
    if (groupId) editPickedPdfMarks(walkthroughId, change, groupId);
  };
  const onStyle: OnStyle = (patch, meta) =>
    dispatchWalkthroughEvent("walkthrough.stroke.style.requested", { walkthroughId, patch, ...meta });
  const lone = picked.length === 1 && !hasPdfMarks ? picked[0]!.stroke : null;
  const pin = lone?.counter ? lone : null;

  return (
    <fieldset className="props-panel__body props-panel__fields" disabled={locked}>
      {locked ? (
        <div className="props-panel__locked">
          {marks.length === 1 ? "This mark is locked. Unlock it to change it." : "These marks are locked. Unlock them to change them."}
        </div>
      ) : null}
      {marks.every((mark) => mark.takesWords) ? (
        <>
          <PanelSection id="subject" title="Subject">
            <SubjectBox pick={pickOf(marks)} value={sharedWords(marks, "subject")} placeholder={kind} onCommit={(subject) => edit({ kind: "words", words: { subject } })} />
          </PanelSection>
          <PanelSection id="note" title="Note">
            <NoteBox pick={pickOf(marks)} value={sharedWords(marks, "note")} onCommit={(note) => edit({ kind: "words", words: { note } })} />
          </PanelSection>
        </>
      ) : null}
      <TransformSection walkthroughId={walkthroughId} picked={picked} hasPdfMarks={hasPdfMarks} marks={marks} page={page} onEdit={edit} />
      <SelectedColours
        marks={marks}
        onRecolour={(from, to) => {
          // A count has one look, so a pin's colour goes to every pin in it.
          const patch = pin && recolourPatch({ color: pin.color, fillColor: counterPinColor(pin) }, from, to);
          if (pin) onStyle(patch ?? {}, { several: "box" });
          else edit({ kind: "recolour", from, to });
        }}
      />
      {pin ? <CounterSections pin={pin} onStyle={onStyle} /> : null}
      {group ? <PaintSections group={group} marks={marks} onStyle={onStyle} /> : null}
    </fieldset>
  );
}

function TransformSection({
  walkthroughId,
  picked,
  hasPdfMarks,
  marks,
  page,
  onEdit,
}: Pick<SectionsProps, "walkthroughId" | "picked" | "hasPdfMarks" | "marks" | "page"> & { onEdit: (change: PickEdit) => void }) {
  const read = useMemo(() => readPanelTransform(marks, page), [marks, page]);
  // Moves sent since `read`. Arrow steps and the blur after them all measure
  // from here, so a step the page has taken but the panel has not read back
  // yet is not sent again (Survey's sentMoveRef).
  const sent = useRef<{ read: PanelTransform | null; dx: number; dy: number }>({ read: null, dx: 0, dy: 0 });
  if (!read) return null;
  const pick = pickOf(marks);

  const move = (field: "x" | "y", value: number): boolean => {
    if (sent.current.read !== read) sent.current = { read, dx: 0, dy: 0 };
    const before = sent.current;
    const shiftedX = before.dx / page.width;
    const shiftedY = before.dy / page.height;
    const box = {
      left: read.box.left + shiftedX,
      right: read.box.right + shiftedX,
      top: read.box.top + shiftedY,
      bottom: read.box.bottom + shiftedY,
    };
    const { dx, dy } = clampPickMove(
      box,
      field === "x" ? value / page.width - box.left : 0,
      field === "y" ? value / page.height - box.top : 0,
    );
    if (Math.abs(dx * page.width) < 0.005 && Math.abs(dy * page.height) < 0.005) return false;
    before.dx += dx * page.width;
    before.dy += dy * page.height;
    const groupId = hasPdfMarks ? crypto.randomUUID() : undefined;
    const changes: PlannedChange[] = picked.flatMap(({ id, stroke }) => {
      if (stroke.locked || stroke.textMarkup) return [];
      const next = shiftMark(stroke as CanonicalAnnotationStroke, before.dx / page.width, before.dy / page.height);
      return next ? [{ annotationId: id, stroke: next }] : [];
    });
    if (changes.length > 0) requestPropertiesApply({ walkthroughId, changes, groupId });
    if (groupId) holdPickedPdfMarks(walkthroughId)?.drop(dx, dy, groupId);
    return true;
  };
  const size = (field: "w" | "h", value: number): boolean => {
    const next = Math.max(MIN_TYPED_SIZE, value);
    if (Math.abs(next - read[field]) < 0.005) return false;
    onEdit({ kind: "size", field, value: next / (field === "w" ? page.width : page.height) });
    return next === value;
  };
  const turn = (value: number): boolean => {
    const angle = wrapDegrees(value);
    if (angle === read.r) return false;
    onEdit({ kind: "turn", angle });
    return angle === value;
  };

  return (
    <PanelSection id="transform" title="Transform">
      <div className="props-panel__grid">
        <NumberBox pick={pick} label="X" unit="pt" value={formatPt(read.x)} disabled={!read.movable} onCommit={(value) => move("x", value)} />
        <NumberBox pick={pick} label="Y" unit="pt" value={formatPt(read.y)} disabled={!read.movable} onCommit={(value) => move("y", value)} />
        <NumberBox pick={pick} label="W" unit="pt" value={formatPt(read.w)} disabled={!read.sizable} onCommit={(value) => size("w", value)} />
        <NumberBox pick={pick} label="H" unit="pt" value={formatPt(read.h)} disabled={!read.sizable} onCommit={(value) => size("h", value)} />
        <NumberBox
          pick={pick}
          label="R"
          unit="°"
          value={read.r === null ? "" : formatPt(read.r)}
          placeholder={read.r === null ? "Mixed" : undefined}
          disabled={!read.turnable}
          onCommit={turn}
        />
      </div>
    </PanelSection>
  );
}

/** A swatch opens a row of colours; a pick there recolours every use of that colour in the pick. */
function SelectedColours({ marks, onRecolour }: { marks: readonly PickedMarkFacts[]; onRecolour: (from: string, to: string) => void }) {
  const [row, setRow] = useState<{ colour: string; pick: string } | null>(null);
  const colours = selectedColours(marks);
  // The row goes with its pick, and stays while the page takes a new color on.
  const pick = marks.map(({ id }) => id).join(" ");
  const from = row?.pick === pick ? row.colour : null;
  const open = (colour: string | null) => setRow(colour ? { colour, pick } : null);
  if (colours.length === 0) return null;
  return (
    <PanelSection id="colours" title="Selected colors">
      <div className="props-panel__colours">
        {colours.map((colour) => (
          <button
            key={colour}
            type="button"
            className={`props-panel__colour${from === colour ? " is-current" : ""}`}
            style={{ background: colour }}
            aria-label={`Recolor ${colour}`}
            aria-expanded={from === colour}
            data-tip="Change this color everywhere in the selection"
            data-tip-side="below"
            onClick={() => open(from === colour ? null : colour)}
          />
        ))}
      </div>
      {from ? (
        <div className="props-panel__row props-panel__recolour">
          <span className="props-panel__row-label">To</span>
          <ColourDots
            value={from}
            title="Recolor"
            onPick={(to) => {
              open(null);
              onRecolour(from, to.toLowerCase());
            }}
            // The row stays on the new color, so the picker is there for another try.
            onChange={(hex, phase) => {
              if (phase === "preview") return;
              const to = hex.toLowerCase();
              open(to);
              onRecolour(from, to);
            }}
          />
        </div>
      ) : null}
    </PanelSection>
  );
}

/** A Counter has a pin and the number on it, not a line and a fill (as Survey). */
function CounterSections({ pin, onStyle }: { pin: AnnotationRecord["stroke"]; onStyle: OnStyle }) {
  const pinOpacity = pin.shape?.fillOpacity ?? 1;
  const style = (patch: WalkthroughStrokeStylePatch, phase?: "preview" | "commit") => onStyle(patch, { phase, several: "box" });
  return (
    <>
      <PanelSection id="pin" title="Pin">
        <div className="props-panel__row">
          <span className="props-panel__row-label">Color</span>
          <ColourCluster
            tool="counter"
            color={counterPinColor(pin)}
            opacity={pinOpacity}
            preview={false}
            onChange={(change, meta) => style({ fillColor: change.color?.toLowerCase(), fillOpacity: change.opacity }, meta?.phase)}
          />
        </div>
        <SliderRow
          label="Opacity"
          value={percent(pinOpacity)}
          ticks={OPACITY_TICKS}
          min={0}
          max={100}
          unit="%"
          onPreview={(value) => style({ fillOpacity: value / 100 }, "preview")}
          onCommit={(value) => style({ fillOpacity: value / 100 })}
        />
      </PanelSection>
      <PanelSection id="number" title="Number">
        <div className="props-panel__row">
          <span className="props-panel__row-label">Color</span>
          <ColourDots
            value={pin.color}
            title="Number color"
            colours={FILL_QUICK_COLOURS}
            names={FILL_QUICK_COLOUR_NAMES}
            onPick={(hex) => style({ color: hex.toLowerCase() })}
            onChange={(hex, phase) => style({ color: hex.toLowerCase() }, phase)}
          />
        </div>
      </PanelSection>
    </>
  );
}

function PaintSections({ group, marks, onStyle }: { group: GroupStyle; marks: readonly PickedMarkFacts[]; onStyle: OnStyle }) {
  const hatchOn = useWebFeatureOn("hatch-fill");
  const paint = useGroupPaint(group.look, onStyle);
  const { look, penType, ends, words } = group;
  const { mixed } = look;
  const box = (patch: WalkthroughStrokeStylePatch, phase?: "preview") => onStyle(patch, { phase, several: "box" });
  const text = (patch: WalkthroughStrokeStylePatch, phase?: "preview") => onStyle(patch, { phase, several: "words" });
  const onlyInk = marks.every(({ kind }) => kind === "Pen" || kind === "Highlighter");
  const widthPt = formatPt(pagePxToPt(look.widthPx));
  const lineStyles = (look.tool === "callout" ? CALLOUT_LINE_STYLES : LINE_STYLES).filter((style) => style !== "cloud" || group.cloud);
  const lineStyle = look.lineStyle === "cloud" && !group.cloud ? "solid" : look.lineStyle ?? "solid";
  const fillOpacity = !look.fillColor || look.fillColor === "none" ? 0 : look.fillOpacity ?? 1;
  const fillsDiffer = Boolean(group.fillOpacity?.mixed);
  const noFill = !fillsDiffer && !mixed?.fill && fillOpacity <= 0;
  // Raised from no fill, the shape needs a colour to show. The drag's own
  // previews already show one, so the drag remembers that the mark has none.
  const fromNoFill = useRef(false);
  const fillTo = (value: number): WalkthroughStrokeStylePatch => {
    if (value > 0 && noFill && (!look.fillColor || look.fillColor === "none")) fromNoFill.current = true;
    return fromNoFill.current ? { fillColor: "#ffffff", fillOpacity: value } : { fillOpacity: value };
  };

  return (
    <>
      <PanelSection id="stroke" title="Stroke">
        <div className="props-panel__row">
          <span className="props-panel__row-label">Color</span>
          <ColourCluster
            tool={look.tool}
            color={look.color}
            opacity={look.opacity}
            minOpacity={look.minOpacity}
            mixed={mixed?.color}
            lineStyle={look.lineStyle}
            widthPx={look.widthPx}
            onChange={paint}
          />
        </div>
        <SliderRow
          label="Opacity"
          value={percent(look.opacity)}
          mixed={mixed?.opacity}
          ticks={OPACITY_TICKS}
          min={percent(look.minOpacity ?? 0.05)}
          max={100}
          unit="%"
          onPreview={(value) => box({ opacity: value / 100 }, "preview")}
          onCommit={(value) => box({ opacity: value / 100 })}
        />
        {penType ? (
          <div className="props-panel__row" role="radiogroup" aria-label="Pen type">
            <span className="props-panel__row-label">Type</span>
            <div className="props-panel__chips">
              {/* An old Calligraphy stroke still names its own type. */}
              {(penType.value === "calligraphy" ? PEN_TYPES : OFFERED_PEN_TYPES).map(({ id, label, sub }) => {
                const current = penType.value === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    className={`props-panel__chip${current ? " is-current" : ""}`}
                    aria-checked={current}
                    data-tip={`${label}: ${sub}`}
                    data-tip-side="below"
                    onClick={() => { if (!current) box({ penType: id }); }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
        {group.width && !onlyInk ? (
          <div className="props-panel__row" role="group" aria-label="Thickness">
            <span className="props-panel__row-label">Thickness</span>
            <div className="props-panel__chips">
              {THICKNESS_TICKS.map((width) => {
                const current = !mixed?.width && widthPt === String(width);
                return (
                  <button
                    key={width}
                    type="button"
                    className={`props-panel__chip${current ? " is-current" : ""}`}
                    aria-pressed={current}
                    aria-label={`Thickness ${width} pt`}
                    onClick={() => box({ widthPx: ptToPagePx(width) })}
                  >
                    {width}
                  </button>
                );
              })}
            </div>
            <span className="props-panel__value" data-props-value="Thickness">{mixed?.width ? "Mixed" : `${widthPt} pt`}</span>
          </div>
        ) : null}
      </PanelSection>
      {group.lineStyle || ends ? (
        <PanelSection id="border" title="Border styles">
          {group.lineStyle ? (
            <div className="props-panel__tiles" role="group" aria-label="Dash pattern">
              {lineStyles.map((style) => {
                const current = !mixed?.lineStyle && style === lineStyle;
                return (
                  <button
                    key={style}
                    type="button"
                    className={`props-panel__tile${current ? " is-current" : ""}`}
                    aria-pressed={current}
                    aria-label={LINE_STYLE_LABELS[style]}
                    data-tip={LINE_STYLE_LABELS[style]}
                    data-tip-side="below"
                    onClick={() => box({ lineStyle: style })}
                  >
                    <PillLineSample style={style} size={24} />
                  </button>
                );
              })}
            </div>
          ) : null}
          {ends ? (
            <EndingsCard
              start={ends.start}
              end={ends.end}
              onChange={(side, head) => box(side === "start" ? { startArrowhead: head } : { endArrowhead: head })}
            />
          ) : null}
        </PanelSection>
      ) : null}
      {look.fillable ? (
        <PanelSection id="fill" title="Fill">
          <div className="props-panel__row">
            <span className="props-panel__row-label">Color</span>
            <button
              type="button"
              className={`props-panel__none${noFill ? " is-current" : ""}`}
              aria-label="No fill"
              aria-pressed={noFill}
              data-tip="No fill"
              data-tip-side="below"
              // Only the opacity goes, so fills that differ keep their colours. One side stays in sight.
              onClick={() => box({ fillOpacity: 0, ...(look.opacity <= 0 ? { opacity: 1 } : {}) })}
            />
            <ColourDots
              value={noFill || mixed?.fill ? null : look.fillColor ?? null}
              title="Fill color"
              colours={FILL_QUICK_COLOURS}
              names={FILL_QUICK_COLOUR_NAMES}
              onPick={(hex) => box({ fillColor: hex.toLowerCase(), ...(noFill ? { fillOpacity: 1 } : {}) })}
            />
          </div>
          <SliderRow
            label="Fill opacity"
            word="Opacity"
            value={percent(fillOpacity)}
            mixed={fillsDiffer}
            ticks={OPACITY_TICKS}
            min={0}
            max={100}
            unit="%"
            onPreview={(value) => box(fillTo(value / 100), "preview")}
            onCommit={(value) => {
              box(fillTo(value / 100));
              fromNoFill.current = false;
            }}
          />
          {hatchOn && look.hatch !== undefined ? (
            <div className="props-panel__row props-panel__row--wrap">
              <span className="props-panel__row-label">Pattern</span>
              <button
                type="button"
                className={`props-panel__none${!mixed?.hatch && look.hatch === "none" ? " is-current" : ""}`}
                aria-label="No pattern"
                aria-pressed={!mixed?.hatch && look.hatch === "none"}
                data-tip="No pattern"
                data-tip-side="below"
                onClick={() => box({ hatch: "none" })}
              />
              {HATCH_PATTERNS.map(({ id, label }) => {
                const current = !mixed?.hatch && look.hatch === id;
                return (
                  <button
                    key={id}
                    type="button"
                    className={`props-panel__hatch${current ? " is-current" : ""}`}
                    aria-label={label}
                    aria-pressed={current}
                    data-tip={label}
                    data-tip-side="below"
                    onClick={() => box({ hatch: id })}
                  >
                    <HatchIcon pattern={id} />
                  </button>
                );
              })}
            </div>
          ) : null}
        </PanelSection>
      ) : null}
      {words ? (
        <PanelSection id="text" title="Text">
          <div className="props-panel__row">
            <span className="props-panel__row-label">Color</span>
            <ColourDots value={words.color} title="Text color" onPick={(hex) => text({ color: hex.toLowerCase() })} />
          </div>
          <SliderRow
            label="Text opacity"
            word="Opacity"
            value={percent(words.opacity)}
            ticks={OPACITY_TICKS}
            min={5}
            max={100}
            unit="%"
            onPreview={(value) => text({ opacity: value / 100 }, "preview")}
            onCommit={(value) => text({ opacity: value / 100 })}
          />
          <SliderRow
            label="Size"
            value={Math.round(pagePxToPt(words.fontSizePx))}
            ticks={TEXT_SIZE_TICKS}
            min={6}
            max={72}
            unit=" pt"
            onPreview={() => {}}
            onCommit={(value) => text({ fontSizePx: ptToPagePx(value) })}
          />
        </PanelSection>
      ) : null}
    </>
  );
}
