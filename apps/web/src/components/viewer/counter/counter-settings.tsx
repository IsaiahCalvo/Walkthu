"use client";

import { useMemo, type ComponentType } from "react";
import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { COUNTER_MIN_SIZE_PT, counterBody, counterPageSize, counterPages, counterPinColor } from "@/lib/counter-marks";
import CounterSeriesMenuJs from "@/vendor/survey-viewer/src/components/CounterSeriesMenu.jsx";
import {
  copiedCounterSeriesLabel,
  getCounterSeriesList,
  pickNextSeriesColor,
  type CounterSeries,
} from "@/vendor/survey-viewer/src/utils/counterNumbering";
import { useMarkupsSnapshot } from "../markups/markups-store";
import { ColourCluster, PillMenu, WidthPill, type ColourChange, type ColourChangeMeta } from "../markup-style-controls";
import { newSeriesId, requestCounterChange, setCounterTool, useCounterTool } from "./counter-store";

type Result = { ok: boolean; reason?: string };
type CounterSeriesApi = {
  counterSeriesList: CounterSeries[];
  activeCounterSeriesId: string | null;
  __ownerToken: string;
  setActiveTool: (tool: string) => void;
  onSwitchCounterSeries: (id: string) => void;
  /** A duplicated count's name, until its first pin holds it. */
  newCounterSeriesName: string | null;
  onNewCounterSeries: () => void;
  onDuplicateCounterSeries: (id: string) => void;
  onRenameCounterSeries: (id: string, name: string) => Result;
  onSetCounterSeriesStart: (id: string, start: number) => Result;
  onDeleteCounterSeries: (id: string) => Result;
  onRecolorCounterSeries: (id: string, paint: { fill?: string; numberColor?: string }) => Result;
  onReorderCounterSeries: (ids: string[]) => Result;
};
const CounterSeriesMenu = CounterSeriesMenuJs as unknown as ComponentType<{ onClose: () => void; api: CounterSeriesApi }>;

/** Survey's Counter sizes: points from the pin's middle to its edge. */
const SIZES = [5, 8, 12, 16, 24, 32, 48, 64] as const;
const LARGEST = 76;
const LAST_START = 99_999;

type CounterProps = {
  walkthroughId: string;
  /** The one pin that is picked. */
  picked: AnnotationRecord | null;
  armed: boolean;
  onArm: () => void;
};

/**
 * What the Counter can be set to, for the bar and the phone's drawer. Colours,
 * names and starts are the whole count's; a size is one pin's.
 */
export function useCounterSettings({ walkthroughId, picked, armed, onArm }: CounterProps) {
  const tool = useCounterTool();
  const { confirm, dialog } = useConfirmDialog();
  const { annotationsByPage, pageSizes } = useMarkupsSnapshot(walkthroughId);
  const pins = useMemo(
    () => Object.values(annotationsByPage).flat().filter((mark) => mark.stroke.counter),
    [annotationsByPage],
  );
  const counts = useMemo(() => getCounterSeriesList(counterPages(annotationsByPage)), [annotationsByPage]);
  const pinsOf = (seriesId: string | null) => pins.filter((pin) => pin.stroke.counter!.seriesId === seriesId);

  // With the tool on, the colours are the count new pins join.
  const pickedSeries = picked?.stroke.counter?.seriesId ?? null;
  const paintSeries = armed ? tool.seriesId : pickedSeries;
  const sample = pinsOf(paintSeries)[0]?.stroke;
  const pinColor = sample ? counterPinColor(sample) : tool.pinColor;
  const pinOpacity = sample?.shape?.fillOpacity ?? (sample ? 1 : tool.pinOpacity);
  const numberColor = sample?.color ?? tool.numberColor;

  function sizeOf(pin: (typeof pins)[number] | undefined): number | null {
    if (!pin) return null;
    const page = Object.keys(annotationsByPage).find((key) => annotationsByPage[key]!.some((mark) => mark.id === pin.id));
    const body = counterBody(pin.stroke.points, counterPageSize(pin.stroke.points, page ? pageSizes.get(page) : undefined));
    return body && Math.round(body.radius);
  }
  // The size is the picked pin's, unless the tool now adds to another count.
  const sized = picked && (!armed || pickedSeries === tool.seriesId) ? picked : null;
  const sizePt = sizeOf(sized ?? undefined) ?? tool.sizePt;
  const active = counts.find((count) => count.seriesId === tool.seriesId);
  const start = counts.find((count) => count.seriesId === pickedSeries)?.start ?? 1;

  function locked(seriesId: string): Result | null {
    const marks = pinsOf(seriesId);
    if (marks.length === 0) return { ok: false, reason: "not-found" };
    return marks.some((mark) => mark.stroke.locked) ? { ok: false, reason: "locked" } : null;
  }
  type Patch = Extract<Parameters<typeof requestCounterChange>[0], { kind: "patch" }>["patch"];
  function patchCount(seriesId: string, patch: Patch): Result {
    const refused = locked(seriesId);
    if (refused) return refused;
    requestCounterChange({ walkthroughId, kind: "patch", seriesId, patch });
    return { ok: true };
  }
  function recolour(change: ColourChange, meta?: ColourChangeMeta) {
    const patch: Patch = {
      ...(change.fillColor === undefined ? {} : { pinColor: change.fillColor.toLowerCase() }),
      ...(change.fillOpacity === undefined ? {} : { pinOpacity: change.fillOpacity }),
      ...(change.color === undefined ? {} : { numberColor: change.color.toLowerCase() }),
    };
    if (paintSeries && sample) {
      requestCounterChange({ walkthroughId, kind: "patch", seriesId: paintSeries, patch, phase: meta?.phase });
    } else {
      const { pinColor: pin, pinOpacity: opacity, numberColor: number } = patch;
      setCounterTool({
        ...(pin === undefined ? {} : { pinColor: pin }),
        ...(opacity === undefined ? {} : { pinOpacity: opacity }),
        ...(number === undefined ? {} : { numberColor: number }),
      });
    }
  }
  async function deleteCount(count: CounterSeries) {
    const yes = await confirm({
      title: `Delete ${count.label}?`,
      message: count.count === 1
        ? "This will delete the 1 pin in this count. This can be undone."
        : `This will delete all ${count.count} pins in this count across the document. This can be undone.`,
      confirmLabel: "Delete count",
      danger: true,
    });
    if (!yes) return;
    requestCounterChange({ walkthroughId, kind: "delete", seriesId: count.seriesId });
    if (tool.seriesId !== count.seriesId) return;
    const at = counts.findIndex((entry) => entry.seriesId === count.seriesId);
    const next = counts[at + 1] ?? counts[at - 1];
    setCounterTool(next
      ? { seriesId: next.seriesId, pinColor: next.color, numberColor: next.numberColor }
      : { seriesId: null });
  }

  const setSize = (next: number) => {
    if (armed) setCounterTool({ sizePt: next });
    if (sized) requestCounterChange({ walkthroughId, kind: "size", annotationId: sized.id, sizePt: next });
  };
  const switchTo = (id: string) => {
    const count = counts.find((entry) => entry.seriesId === id);
    if (!count) return null;
    // Each count keeps its own colors, and the size of its newest pin.
    const newest = pinsOf(id).reduce((last, pin) =>
      (pin.stroke.counter!.createdAt ?? 0) >= (last.stroke.counter!.createdAt ?? 0) ? pin : last);
    const size = sizeOf(newest);
    setCounterTool({ seriesId: id, pinColor: count.color, numberColor: count.numberColor, ...(size ? { sizePt: size } : {}) });
    return count;
  };
  const series: CounterSeriesApi = {
    counterSeriesList: counts,
    activeCounterSeriesId: tool.seriesId,
    __ownerToken: walkthroughId,
    setActiveTool: onArm,
    newCounterSeriesName: tool.copied?.seriesId === tool.seriesId ? tool.copied?.seriesName ?? null : null,
    onSwitchCounterSeries: switchTo,
    // A new count that starts out as the other one looks, with no pins: nothing is counted twice.
    onDuplicateCounterSeries: (id) => {
      const count = switchTo(id);
      if (!count) return;
      const seriesId = newSeriesId();
      setCounterTool({
        seriesId,
        pinOpacity: pinsOf(id)[0]?.stroke.shape?.fillOpacity ?? 1,
        copied: { seriesId, seriesName: copiedCounterSeriesLabel(counts, count.label), seriesStart: count.start || 1 },
      });
    },
    onNewCounterSeries: () =>
      setCounterTool({
        seriesId: newSeriesId(),
        pinColor: pickNextSeriesColor(counts.map((count) => count.color)),
        pinOpacity: 1,
        numberColor: "#ffffff",
      }),
    onRenameCounterSeries: (id, seriesName) => patchCount(id, { seriesName }),
    onSetCounterSeriesStart: (id, value) => patchCount(id, { seriesStart: startNumber(value) }),
    onDeleteCounterSeries: (id) => {
      const count = counts.find((entry) => entry.seriesId === id);
      const refused = locked(id);
      if (!count || refused) return refused ?? { ok: false, reason: "not-found" };
      void deleteCount(count);
      return { ok: true };
    },
    onRecolorCounterSeries: (id, { fill, numberColor: number }) =>
      patchCount(id, {
        ...(fill === undefined ? {} : { pinColor: fill }),
        ...(number === undefined ? {} : { numberColor: number }),
      }),
    onReorderCounterSeries: (seriesIds) => {
      const refused = seriesIds.map(locked).find(Boolean);
      if (refused) return refused;
      requestCounterChange({ walkthroughId, kind: "order", seriesIds });
      return { ok: true };
    },
  };
  return { pinColor, pinOpacity, numberColor, recolour, sizePt, setSize, series, active, counts, pickedSeries, start, patchCount, dialog };
}

/**
 * The Counter's settings on the toolbar's second row: the pin and number
 * colours, the list of counts, the size, and a picked pin's start number.
 */
export function CounterSettings({ phone = false, ...props }: CounterProps & {
  /** The phone's strip: the size is in its drawer, behind "…". */
  phone?: boolean;
}) {
  const {
    pinColor, pinOpacity, numberColor, recolour, sizePt, setSize, series, active, counts, pickedSeries, start, patchCount, dialog,
  } = useCounterSettings(props);

  return (
    <div className="flex items-center gap-1.5" data-testid="counter-settings">
      <ColourCluster
        tool="counter"
        color={numberColor}
        opacity={1}
        fillColor={pinColor}
        fillOpacity={pinOpacity}
        hasFill
        swatch
        onChange={recolour}
      />
      <span className="chrome-divider" aria-hidden="true" />
      <PillMenu
        label="Counter series"
        value={active?.label ?? series.newCounterSeriesName ?? `Count ${counts.length + 1}`}
        width="var(--chrome-field-w-series)"
        menuWidth="min(272px, calc(100vw - 24px))"
        testId="counter-series-pill"
      >
        {(close) => (
          <CounterSeriesMenu
            onClose={close}
            api={series}
          />
        )}
      </PillMenu>
      {phone ? null : (
        <WidthPill
          raw
          label="Size"
          unit="pt"
          shape="dot"
          presets={SIZES}
          min={COUNTER_MIN_SIZE_PT}
          max={LARGEST}
          value={sizePt}
          onChange={setSize}
        />
      )}
      {pickedSeries ? (
        <label
          className="inline-flex items-center gap-1 text-[11px] text-[var(--text-3)]"
          data-tip="Start number: the whole count renumbers from it"
          data-tip-side="below"
        >
          Start
          <input
            key={`${pickedSeries}:${start}`}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            defaultValue={start}
            aria-label="Counter start number"
            className="h-5 w-[42px] rounded-[5px] border border-transparent bg-[var(--bg-elev-3)] p-1 text-center text-[12px] text-[var(--text-2)]"
            onInput={(event) => {
              event.currentTarget.value = event.currentTarget.value.replace(/[^0-9]/g, "");
            }}
            onBlur={(event) => {
              const next = startNumber(Number(event.currentTarget.value));
              const result = next === start ? null : patchCount(pickedSeries, { seriesStart: next });
              event.currentTarget.value = String(result?.ok === false ? start : next);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
          />
        </label>
      ) : null}
      {dialog}
    </div>
  );
}

const startNumber = (value: number) => Math.min(LAST_START, Math.max(1, Math.floor(value) || 1));
