export type CounterPin = {
  id?: string;
  fill?: string;
  data: {
    type: "counter";
    seriesId: string;
    createdAt: number;
    seriesStart: number;
    displayNumber: number;
    seriesName?: string;
    seriesOrder?: number;
    numberColor?: string;
  };
};
export type CounterPages = Record<string, { objects: CounterPin[] }>;
export type CounterSeries = {
  seriesId: string;
  label: string;
  name: string;
  color: string;
  numberColor: string;
  start: number;
  count: number;
  order: number | null;
  firstCreatedAt: number;
};
/** Numbers every pin by the time it was dropped. Changes the map it is given. */
export function renumberCounters(pages: CounterPages): CounterPages;
export function getCounterSeriesList(pages: CounterPages): CounterSeries[];
export function buildCounterSeriesOrderUpdates(
  pages: CounterPages,
  orderedIds: readonly string[],
): { ok: boolean; reason?: string; updates: Array<{ pageKey: string; json: { objects: CounterPin[] } }> };
export function copiedCounterSeriesLabel(list: readonly { label: string }[], label: string): string;
export function pickNextSeriesColor(existingColors: readonly string[]): string;
