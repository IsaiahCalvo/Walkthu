// Align and space picked marks (Nightly, flag "align-marks"), ported from
// Survey's utils/alignMarks.js so both apps line marks up the same way.
// Pure part: boxes in, one move per box out.
//
// A box is { left, top, width, height } in page shares (0..1).

export type ArrangeBox = { left: number; top: number; width: number; height: number };
export type ArrangeMove = { dx: number; dy: number };

export const ALIGN_MODES = ["left", "center", "right", "top", "middle", "bottom"] as const;
export const DISTRIBUTE_MODES = ["horizontal", "vertical"] as const;
export type AlignMode = (typeof ALIGN_MODES)[number];
export type DistributeMode = (typeof DISTRIBUTE_MODES)[number];

/** The mark menu's rows, in Survey's words and order. */
export const ALIGN_MENU: ReadonlyArray<{ mode: AlignMode; label: string }> = [
  { mode: "left", label: "Align left" },
  { mode: "center", label: "Align centres" },
  { mode: "right", label: "Align right" },
  { mode: "top", label: "Align top" },
  { mode: "middle", label: "Align middles" },
  { mode: "bottom", label: "Align bottom" },
];
export const DISTRIBUTE_MENU: ReadonlyArray<{ mode: DistributeMode; label: string }> = [
  { mode: "horizontal", label: "Space evenly across" },
  { mode: "vertical", label: "Space evenly down" },
];

const finiteBox = (b: ArrangeBox | null | undefined): b is ArrangeBox =>
  Boolean(b) && [b!.left, b!.top, b!.width, b!.height].every(Number.isFinite);

/** The box around all the boxes, or null. */
export function unionBox(boxes: ReadonlyArray<ArrangeBox | null>): ArrangeBox | null {
  const list = boxes.filter(finiteBox);
  if (!list.length) return null;
  const left = Math.min(...list.map((b) => b.left));
  const top = Math.min(...list.map((b) => b.top));
  const right = Math.max(...list.map((b) => b.left + b.width));
  const bottom = Math.max(...list.map((b) => b.top + b.height));
  return { left, top, width: right - left, height: bottom - top };
}

/**
 * Line the boxes up on one edge or centre line of the box around them all.
 * One move per input box; needs two or more boxes.
 */
export function planAlign(
  boxes: ReadonlyArray<ArrangeBox | null>,
  mode: AlignMode,
): ArrangeMove[] {
  const zero = boxes.map(() => ({ dx: 0, dy: 0 }));
  if (!ALIGN_MODES.includes(mode)) return zero;
  const valid = boxes.filter(finiteBox);
  if (valid.length < 2) return zero;
  const u = unionBox(valid)!;
  return boxes.map((b) => {
    if (!finiteBox(b)) return { dx: 0, dy: 0 };
    switch (mode) {
      case "left":
        return { dx: u.left - b.left, dy: 0 };
      case "center":
        return { dx: u.left + u.width / 2 - (b.left + b.width / 2), dy: 0 };
      case "right":
        return { dx: u.left + u.width - (b.left + b.width), dy: 0 };
      case "top":
        return { dx: 0, dy: u.top - b.top };
      case "middle":
        return { dx: 0, dy: u.top + u.height / 2 - (b.top + b.height / 2) };
      case "bottom":
        return { dx: 0, dy: u.top + u.height - (b.top + b.height) };
    }
  });
}

/**
 * Even gaps between the boxes along one axis. The first and last box (by
 * position) stay put; the ones between move. Needs three or more boxes.
 */
export function planDistribute(
  boxes: ReadonlyArray<ArrangeBox | null>,
  mode: DistributeMode,
): ArrangeMove[] {
  const zero = boxes.map(() => ({ dx: 0, dy: 0 }));
  if (!DISTRIBUTE_MODES.includes(mode)) return zero;
  const horizontal = mode === "horizontal";
  const start = (b: ArrangeBox) => (horizontal ? b.left : b.top);
  const size = (b: ArrangeBox) => (horizontal ? b.width : b.height);
  const order = boxes
    .map((b, i) => ({ b, i }))
    .filter((entry): entry is { b: ArrangeBox; i: number } => finiteBox(entry.b))
    // Ties keep input order so the result is stable.
    .sort((a, c) => start(a.b) + size(a.b) / 2 - (start(c.b) + size(c.b) / 2) || a.i - c.i);
  if (order.length < 3) return zero;
  const first = order[0]!.b;
  const last = order[order.length - 1]!.b;
  const span = start(last) + size(last) - start(first);
  const total = order.reduce((n, { b }) => n + size(b), 0);
  const gap = (span - total) / (order.length - 1);
  const out = zero.slice();
  let cursor = start(first) + size(first) + gap;
  for (let k = 1; k < order.length - 1; k += 1) {
    const { b, i } = order[k]!;
    const d = cursor - start(b);
    out[i] = horizontal ? { dx: d, dy: 0 } : { dx: 0, dy: d };
    cursor += size(b) + gap;
  }
  return out;
}

/** True when every move is (close to) zero. */
export function isNoopPlan(moves: readonly ArrangeMove[], epsilon = 1e-6): boolean {
  return moves.every((m) => Math.abs(m.dx) < epsilon && Math.abs(m.dy) < epsilon);
}
