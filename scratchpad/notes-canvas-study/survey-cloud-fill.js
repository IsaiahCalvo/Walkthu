// Fill contour from Survey src/utils/pdfAnnotationAppearance.js. The adapter consumes the same engine runs as the border.
(() => {
const cubicAt=(p0,p1,p2,p3,t)=>(1-t)**3*p0+3*(1-t)**2*t*p1+3*(1-t)*t*t*p2+t**3*p3;
const splitCloudSubpaths = (commands) => {
  const subpaths = [];
  let current = null;
  for (const command of commands) {
    if (command[0] === 'M') {
      current = [{ x: command[1], y: command[2] }];
      subpaths.push(current);
    } else if (command[0] === 'C' && current) {
      current.push(
        { x: command[1], y: command[2] },
        { x: command[3], y: command[4] },
        { x: command[5], y: command[6] },
      );
    }
  }
  return subpaths.filter((subpath) => subpath.length >= 4);
};

const signedArea = (points) => {
  let sum = 0;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
};

// Sample a cubic chain so its enclosed (chord-closed) signed area is honest.
const sampleCubicChain = (chain) => {
  const samples = [chain[0]];
  for (let index = 1; index + 2 < chain.length; index += 3) {
    const start = samples[samples.length - 1];
    const [c1, c2, end] = [chain[index], chain[index + 1], chain[index + 2]];
    for (let step = 1; step <= 4; step += 1) {
      const t = step / 4;
      samples.push({
        x: cubicAt(start.x, c1.x, c2.x, end.x, t),
        y: cubicAt(start.y, c1.y, c2.y, end.y, t),
      });
    }
  }
  return samples;
};

const chainToCommands = (chain, close) => {
  const commands = [['M', chain[0].x, chain[0].y]];
  for (let index = 1; index + 2 < chain.length; index += 3) {
    commands.push(['C',
      chain[index].x, chain[index].y,
      chain[index + 1].x, chain[index + 1].y,
      chain[index + 2].x, chain[index + 2].y,
    ]);
  }
  if (close) commands.push(['Z']);
  return commands;
};

/**
 * UX 2026-09-09: professional revision clouds (Drawboard, Bluebeam) fill the
 * whole region bounded by the scalloped OUTLINE, humps included — never just
 * the inner rectangle/ellipse/polygon with hollow crowns. The fill is one
 * nonzero-winding path: the shape body plus every painted crown closed on its
 * chord, all wound the same way so overlaps add up instead of punching holes.
 * Painting it as ONE path is what keeps a translucent fill uniform where body
 * and crowns overlap. Open polylines have no interior and return null.
 */
const cubicPointAt = (cubic, t) => ({
  x: cubicAt(cubic[0].x, cubic[1].x, cubic[2].x, cubic[3].x, t),
  y: cubicAt(cubic[0].y, cubic[1].y, cubic[2].y, cubic[3].y, t),
});

const mixPoint = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

// de Casteljau: the part of `cubic` from 0 to t.
const cubicPrefix = (cubic, t) => {
  const a = mixPoint(cubic[0], cubic[1], t);
  const b = mixPoint(cubic[1], cubic[2], t);
  const c = mixPoint(cubic[2], cubic[3], t);
  const d = mixPoint(a, b, t);
  const e = mixPoint(b, c, t);
  return [cubic[0], a, d, mixPoint(d, e, t)];
};

const chainCubics = (chain) => {
  const cubics = [];
  for (let index = 1; index + 2 < chain.length; index += 3) {
    cubics.push([chain[index - 1], chain[index], chain[index + 1], chain[index + 2]]);
  }
  return cubics;
};

// Closest point on a cubic chain to `target`: coarse samples, then a ternary
// refinement on the winning cubic. The engine starts every painted crown ON
// the previous crown (at their crossing, or at its very end), so the distance
// is ~0 in the normal case and the parameter is where that crown gets cut.
const closestOnChain = (cubics, target) => {
  let best = { index: 0, t: 0, distance: Infinity };
  cubics.forEach((cubic, index) => {
    for (let step = 0; step <= 24; step += 1) {
      const t = step / 24;
      const point = cubicPointAt(cubic, t);
      const distance = Math.hypot(point.x - target.x, point.y - target.y);
      if (distance < best.distance) best = { index, t, distance };
    }
  });
  if (!Number.isFinite(best.distance)) return best;
  const cubic = cubics[best.index];
  let lo = Math.max(0, best.t - 1 / 24);
  let hi = Math.min(1, best.t + 1 / 24);
  const at = (t) => {
    const point = cubicPointAt(cubic, t);
    return Math.hypot(point.x - target.x, point.y - target.y);
  };
  for (let iteration = 0; iteration < 40; iteration += 1) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (at(m1) < at(m2)) hi = m2; else lo = m1;
  }
  const t = (lo + hi) / 2;
  return { index: best.index, t, distance: at(t) };
};

const nearlySame = (a, b) => Math.abs(a.x - b.x) < 1e-7 && Math.abs(a.y - b.y) < 1e-7;

/**
 * UX 2026-09-09: professional revision clouds (Drawboard, Bluebeam) fill the
 * whole region bounded by the scalloped OUTLINE, humps included — never just
 * the inner rectangle/ellipse/polygon with hollow crowns. The fill is ONE
 * nonzero-winding path so a translucent colour stays uniform where its pieces
 * overlap:
 *   1. the closed outer contour — every painted crown, in outline order, cut
 *      exactly where the next painted crown starts on it (the engine's own
 *      crossing points), so the fill edge IS the stroked scallop;
 *   2. every raw crown arc closed on its chord, and
 *   3. the source polygon (rectangles/polygons)
 * as safety pieces wound the same way, so a tight-spacing kink in the contour
 * can never leave a pin-hole. Open polylines have no interior and return null.
 */
const buildCloudFillFromRuns = (built) => {
  if (!built || built.engineKind === 'polyline') return null;
  const { engineKind, shape, runs, subpaths } = built;
  if (subpaths.length === 0) return null;
  const tolerance = Math.max(1e-3, 0.01 * shape.size);

  // 1. Outer contour.
  const contour = [];
  const pushChain = (chain) => {
    if (chain.length === 0) return;
    if (contour.length === 0) {
      contour.push(['M', chain[0].x, chain[0].y]);
    } else if (!nearlySame(contour.__end, chain[0])) {
      contour.push(['L', chain[0].x, chain[0].y]);
    }
    for (const cubic of chainCubics(chain)) {
      contour.push(['C', cubic[1].x, cubic[1].y, cubic[2].x, cubic[2].y, cubic[3].x, cubic[3].y]);
    }
    contour.__end = chain[chain.length - 1];
  };
  for (let index = 0; index < subpaths.length; index += 1) {
    const piece = subpaths[index];
    const next = subpaths[(index + 1) % subpaths.length][0];
    const cubics = chainCubics(piece);
    const hit = closestOnChain(cubics, next);
    if (hit.distance > tolerance) {
      // Not chained (a bridged gap): keep the whole painted piece and let the
      // contour jump straight to the next crown.
      pushChain(piece);
      continue;
    }
    if (hit.index === 0 && hit.t < 1e-6) continue; // next crown starts where this one does
    const kept = [piece[0]];
    for (let cubicIndex = 0; cubicIndex < hit.index; cubicIndex += 1) {
      kept.push(cubics[cubicIndex][1], cubics[cubicIndex][2], cubics[cubicIndex][3]);
    }
    const cut = cubicPrefix(cubics[hit.index], hit.t);
    kept.push(cut[1], cut[2], cut[3]);
    pushChain(kept);
  }
  if (contour.length < 2) return null;
  delete contour.__end;
  contour.push(['Z']);
  const contourPoints = [];
  let cursor = null;
  for (const command of contour) {
    if (command[0] === 'M' || command[0] === 'L') {
      cursor = { x: command[1], y: command[2] };
      contourPoints.push(cursor);
    } else if (command[0] === 'C') {
      const cubic = [cursor, { x: command[1], y: command[2] }, { x: command[3], y: command[4] }, { x: command[5], y: command[6] }];
      for (let step = 1; step <= 4; step += 1) contourPoints.push(cubicPointAt(cubic, step / 4));
      cursor = cubic[3];
    }
  }
  const sign = signedArea(contourPoints) < 0 ? -1 : 1;
  const commands = [...contour];

  // 2. + 3. Safety pieces, wound like the contour.
  const pieces = [];
  for (const run of runs) {
    for (const lobe of run?.lobes || []) {
      if (!lobe?.start || !Array.isArray(lobe.controls) || lobe.controls.length < 6) continue;
      pieces.push([lobe.start, ...lobe.controls.slice(0, 6)]);
    }
  }
  for (const piece of pieces) {
    const area = signedArea(sampleCubicChain(piece));
    if (Math.abs(area) < 0.25) continue;
    const oriented = (area < 0 ? -1 : 1) === sign ? piece : piece.slice().reverse();
    commands.push(...chainToCommands(oriented, true));
  }
  if (engineKind !== 'ellipse' && shape.points.length >= 3) {
    const body = signedArea(shape.points) < 0 === (sign < 0)
      ? shape.points
      : shape.points.slice().reverse();
    commands.push(['M', body[0].x, body[0].y]);
    for (let index = 1; index < body.length; index += 1) commands.push(['L', body[index].x, body[index].y]);
    commands.push(['Z']);
  }
  return commands;
};

window.SurveyCloudFill=(shape,runs)=>{
  const commands=runs.flatMap(run=>{const tokens=run.d.match(/[MC]|-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi)||[],out=[];for(let i=0;i<tokens.length;){const op=tokens[i++],count=op==='M'?2:6;out.push([op,...tokens.slice(i,i+count).map(Number)]);i+=count;}return out;});
  const fill=buildCloudFillFromRuns({engineKind:shape.kind,shape,runs,subpaths:splitCloudSubpaths(commands)});return (fill||[]).map(c=>c[0]+' '+c.slice(1).join(' ')).join(' ');
};
})();
