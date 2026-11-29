// Nightly "suite-match": where the Draw group's tools and the Ruler sit, so
// Walkthru's tool groups match Survey's (Survey: src/utils/suiteToolGroups.js).
//
// Survey's Draw group goes Pen, Highlighter, Eraser, Tape, Laser pointer, and
// its Ruler lives in the Measure group. Walkthru has no Tape. Its Laser
// pointer and Ruler are switches (Nightly "laser-pointer" and "ruler") that
// sat on the left rail; with the flag on they move into the tool bar: the
// Laser pointer into the Draw row after the Eraser, the Ruler last in the
// Measure row, as Survey has them.
//
// Only where a button sits changes. Every tool keeps its id, so its keyboard
// shortcut, its remembered settings and any pinned tool that names it work as
// before. Flag off: the lists come back exactly as they were given.

/** The Draw group's order with the flag on. Tools not named here keep their
 * place after these. "tape" is Survey's; Walkthru has none today. */
export const SUITE_DRAW_ORDER: readonly string[] = Object.freeze([
  "pen",
  "highlighter",
  "eraser",
  "tape",
  "laser",
]);

type HasId = { id: string };

/** Which group the Ruler's switch sits in: the rail as before (flag off),
 * else the Measure group. Walkthru's tool bar always has a Measure group. */
export function rulerGroup({ suiteMatch = false }: { suiteMatch?: boolean } = {}): "rail" | "measure" {
  return suiteMatch ? "measure" : "rail";
}

/**
 * The Draw row's entries in the flag-on order, with any Ruler taken out (it
 * lives in Measure). The same objects come back, in a new array. Flag off:
 * `tools` itself.
 */
export function arrangeDrawTools<T extends HasId>(
  tools: readonly T[],
  { suiteMatch = false }: { suiteMatch?: boolean } = {},
): readonly T[] {
  if (!suiteMatch) return tools;
  const rank = (tool: T) => {
    const at = SUITE_DRAW_ORDER.indexOf(tool.id);
    return at === -1 ? SUITE_DRAW_ORDER.length : at;
  };
  // Array#sort is stable, so tools outside SUITE_DRAW_ORDER keep their order.
  return tools
    .filter((tool) => tool.id !== "ruler")
    .map((tool, index) => ({ tool, index }))
    .sort((a, b) => rank(a.tool) - rank(b.tool) || a.index - b.index)
    .map(({ tool }) => tool);
}

/**
 * `tools` with `ruler` put right after the entry whose id is `afterId`, or at
 * the end when there is none. A list that already holds a Ruler, or no
 * ruler to place, comes back as it is.
 */
export function placeRuler<T extends HasId>(
  tools: readonly T[],
  ruler: T | null | undefined,
  afterId: string | null = null,
): readonly T[] {
  if (!ruler) return tools;
  if (tools.some((tool) => tool.id === "ruler")) return tools;
  const at = afterId ? tools.findIndex((tool) => tool.id === afterId) : -1;
  if (at === -1) return [...tools, ruler];
  return [...tools.slice(0, at + 1), ruler, ...tools.slice(at + 1)];
}
