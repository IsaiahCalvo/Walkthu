import { describe, expect, it } from 'vitest';
import { markLines } from './markLines';
import type { MarkStroke } from './marks';

// KAL-1060: a head never takes more than 3/8 of its line, as on the web.
function headLength(points: { xPct: number; yPct: number }[]) {
  const stroke = {
    points, widthPx: 1, shape: { kind: 'arrow', arrowheadStyle: 'solidTriangle' },
  } as unknown as MarkStroke;
  const xs = markLines(stroke, 1000, 1000).heads.flatMap((head) => head.points.map((point) => point.xPct * 1000));
  return Math.max(...xs) - Math.min(...xs);
}
const line = (length: number) => [{ xPct: 0.1, yPct: 0.5 }, { xPct: 0.1 + length / 1000, yPct: 0.5 }];

describe('arrowheads on the phone', () => {
  it('grow with a short line, then hold', () => {
    expect(headLength(line(8))).toBeCloseTo(3);
    expect(headLength(line(16))).toBeCloseTo(6);
    expect(headLength(line(200))).toBeCloseTo(8);
    expect(headLength(line(400))).toBeCloseTo(8);
  });

  it('measure the whole run of a bent line', () => {
    const [from, to] = line(200) as [{ xPct: number; yPct: number }, { xPct: number; yPct: number }];
    expect(headLength([from, { xPct: to.xPct - 0.004, yPct: 0.5 }, to])).toBeCloseTo(8);
  });
});
