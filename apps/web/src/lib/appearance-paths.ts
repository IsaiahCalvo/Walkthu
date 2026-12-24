/**
 * What a PDF mark's own picture (its appearance) paints: every line and fill,
 * with curves cut into short straight steps. The screen reads it from PDF.js's
 * list of operations; the export reads it from the file's own content.
 */
export type XY = { x: number; y: number };
export type Matrix = readonly [number, number, number, number, number, number];
export type PaintedRun = { points: XY[]; closed: boolean; curves: number };
export type PaintedPath = {
  runs: PaintedRun[];
  stroke: boolean;
  fill: boolean;
  /** In the units the start matrix maps to; 0 is a hairline. */
  width: number;
  strokeColor: string;
  fillColor: string;
  strokeOpacity: number;
  fillOpacity: number;
  dash: number[];
};

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const CURVE_STEPS = 8;
/** A picture with more points than this is artwork, not a pen mark or a line. */
const MAX_POINTS = 40_000;

export const isMatrix = (value: unknown): value is Matrix =>
  (Array.isArray(value) || ArrayBuffer.isView(value)) &&
  (value as ArrayLike<unknown>).length === 6 &&
  Array.from(value as ArrayLike<unknown>).every((entry) => Number.isFinite(entry));

/** The matrix that applies `inner` first, then `outer`. */
export function times(outer: Matrix, inner: Matrix): Matrix {
  const [a, b, c, d, e, f] = outer;
  const [g, h, i, j, k, l] = inner;
  return [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
}

type State = Omit<PaintedPath, "runs" | "stroke" | "fill"> & { matrix: Matrix };

export class PathTracer {
  readonly painted: PaintedPath[] = [];
  private state: State;
  private readonly saved: State[] = [];
  private runs: PaintedRun[] = [];
  private pen: XY = { x: 0, y: 0 };
  private count = 0;

  constructor(matrix: Matrix = IDENTITY) {
    this.state = {
      matrix, width: 1, strokeColor: "#000000", fillColor: "#000000",
      strokeOpacity: 1, fillOpacity: 1, dash: [],
    };
  }

  get tooLong() {
    return this.count > MAX_POINTS;
  }
  save() {
    this.saved.push({ ...this.state });
  }
  restore() {
    const last = this.saved.pop();
    if (last) this.state = last;
  }
  transform(matrix: Matrix) {
    this.state.matrix = times(this.state.matrix, matrix);
  }
  set(change: Partial<Omit<State, "matrix">>) {
    Object.assign(this.state, change);
  }

  private at(x: number, y: number): XY {
    const [a, b, c, d, e, f] = this.state.matrix;
    return { x: a * x + c * y + e, y: b * x + d * y + f };
  }
  private add(point: XY) {
    this.count += 1;
    if (!this.tooLong) this.runs.at(-1)?.points.push(point);
  }
  moveTo(x: number, y: number) {
    this.runs.push({ points: [], closed: false, curves: 0 });
    this.pen = { x, y };
    this.add(this.at(x, y));
  }
  lineTo(x: number, y: number) {
    if (this.runs.length === 0) return this.moveTo(x, y);
    this.reopen();
    this.pen = { x, y };
    this.add(this.at(x, y));
  }
  curveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number) {
    if (this.runs.length === 0) this.moveTo(x1, y1);
    this.reopen();
    const from = this.pen;
    for (let step = 1; step <= CURVE_STEPS; step += 1) {
      const t = step / CURVE_STEPS;
      const u = 1 - t;
      const mix = (a: number, b: number, c: number, d: number) =>
        u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d;
      this.add(this.at(mix(from.x, x1, x2, x), mix(from.y, y1, y2, y)));
    }
    this.runs.at(-1)!.curves += 1;
    this.pen = { x, y };
  }
  /** `v` in a PDF: the first handle is where the pen stands. */
  curveFromPen(x2: number, y2: number, x: number, y: number) {
    this.curveTo(this.pen.x, this.pen.y, x2, y2, x, y);
  }
  rect(x: number, y: number, w: number, h: number) {
    this.moveTo(x, y);
    this.lineTo(x + w, y);
    this.lineTo(x + w, y + h);
    this.lineTo(x, y + h);
    this.close();
  }
  close() {
    const run = this.runs.at(-1);
    if (run) run.closed = true;
  }
  /** Drawing on after a close starts a new run from the closed run's start. */
  private reopen() {
    const run = this.runs.at(-1)!;
    if (run.closed) this.runs.push({ points: [run.points[0]!], closed: false, curves: 0 });
  }
  paint(stroke: boolean, fill: boolean) {
    const runs = this.runs.filter((run) => run.points.length > 0);
    this.runs = [];
    if (runs.length === 0 || (!stroke && !fill)) return;
    const { matrix, ...look } = this.state;
    const scale = Math.sqrt(Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]));
    this.painted.push({
      ...look, runs, stroke, fill, width: look.width * scale, dash: look.dash.map((run) => run * scale),
    });
  }
}

const strokes = new Set([20, 21, 24, 25, 26, 27]);
const fills = new Set([22, 23, 24, 25, 26, 27]);

const numbers = (value: unknown): number[] =>
  Array.isArray(value) || ArrayBuffer.isView(value) ? Array.from(value as unknown as ArrayLike<number>) : [];

/**
 * One mark's painted paths, from PDF.js's operations between its begin and its
 * end, in the page's own points. Null when the picture is too long to trace.
 */
export function traceOperations(
  ops: { fnArray: ArrayLike<number>; argsArray: ArrayLike<unknown> },
  start: number,
  end: number,
): PaintedPath[] | null {
  const tracer = new PathTracer();
  const begin = ops.argsArray[start];
  if (Array.isArray(begin)) {
    for (const matrix of [begin[2], begin[3]]) if (isMatrix(matrix)) tracer.transform(matrix);
  }
  for (let index = start + 1; index < end; index += 1) {
    const args = ops.argsArray[index];
    if (tracer.tooLong) return null;
    switch (ops.fnArray[index]) {
      case 10: tracer.save(); break;
      case 11: tracer.restore(); break;
      case 12: {
        const matrix = numbers(args);
        if (isMatrix(matrix)) tracer.transform(matrix);
        break;
      }
      case 74: { // paintFormXObjectBegin
        tracer.save();
        const matrix = Array.isArray(args) ? args[0] : null;
        if (isMatrix(matrix)) tracer.transform(matrix);
        break;
      }
      case 75: tracer.restore(); break;
      case 2: if (Array.isArray(args) && Number.isFinite(args[0])) tracer.set({ width: args[0] }); break;
      case 6: if (Array.isArray(args)) tracer.set({ dash: numbers(args[0]) }); break;
      case 9:
        for (const setting of Array.isArray(args) && Array.isArray(args[0]) ? args[0] : []) {
          if (!Array.isArray(setting)) continue;
          const [name, value] = setting;
          if (name === "LW" && Number.isFinite(value)) tracer.set({ width: value });
          if (name === "CA" && Number.isFinite(value)) tracer.set({ strokeOpacity: value });
          if (name === "ca" && Number.isFinite(value)) tracer.set({ fillOpacity: value });
        }
        break;
      case 58: if (Array.isArray(args) && isHex(args[0])) tracer.set({ strokeColor: args[0] }); break;
      case 59: if (Array.isArray(args) && isHex(args[0])) tracer.set({ fillColor: args[0] }); break;
      case 91: { // constructPath: the paint operation, then the points
        if (!Array.isArray(args)) break;
        const data = numbers(Array.isArray(args[1]) ? args[1][0] : null);
        for (let i = 0; i < data.length;) {
          switch (data[i++]) {
            case 0: tracer.moveTo(data[i]!, data[i + 1]!); i += 2; break;
            case 1: tracer.lineTo(data[i]!, data[i + 1]!); i += 2; break;
            case 2: tracer.curveTo(data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!, data[i + 4]!, data[i + 5]!); i += 6; break;
            case 3: tracer.curveFromPen(data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!); i += 4; break;
            case 4: tracer.close(); break;
            default: return null;
          }
        }
        tracer.paint(strokes.has(args[0]), fills.has(args[0]));
        break;
      }
    }
  }
  return tracer.tooLong ? null : tracer.painted;
}

function isHex(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}
