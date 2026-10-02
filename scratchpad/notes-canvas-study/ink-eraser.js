(() => {
  const ns = 'http://www.w3.org/2000/svg';
  const geometry = new WeakMap();
  const node = (tag, attrs) => {
    const el = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  };
  function distance(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  }
  function* samples(path, a, b, reach, step) {
    const d = path.getAttribute('d');
    let points = geometry.get(path);
    if (points?.d !== d) {
      const values = d.match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/gi).map(Number);
      points = {d, values}; geometry.set(path, points);
    }
    const v = points.values;
    // Notes ink consists of M/L segments. Clip the hit scan to the local erase sweep.
    for (let i = 2; i < v.length; i += 2) {
      const x = v[i - 2], y = v[i - 1], dx = v[i] - x, dy = v[i + 1] - y;
      let low = 0, high = 1;
      for (const [start, delta, min, max] of [[x, dx, Math.min(a.x, b.x) - reach, Math.max(a.x, b.x) + reach], [y, dy, Math.min(a.y, b.y) - reach, Math.max(a.y, b.y) + reach]]) {
        if (!delta) { if (start < min || start > max) { high = -1; break; } }
        else { const t0 = (min - start) / delta, t1 = (max - start) / delta; low = Math.max(low, Math.min(t0, t1)); high = Math.min(high, Math.max(t0, t1)); }
      }
      if (high < low) continue;
      const count = Math.max(1, Math.ceil(Math.hypot(dx, dy) * (high - low) / step));
      for (let j = 0; j <= count; j++) { const t = low + (high - low) * j / count; yield {x: x + dx * t, y: y + dy * t, dx, dy}; }
    }
  }
  function touches(path, a, b, radius, mask) {
    const width = Number(path.getAttribute('stroke-width') || 1);
    const cuts = mask ? [...mask.querySelectorAll('path')] : [];
    for (const p of samples(path, a, b, radius + width / 2, Math.min(2, Math.max(.25, radius / 2)))) {
      if (distance(p, a, b) > radius + width / 2) continue;
      if (!cuts.length) return true;
      const dx = p.dx, dy = p.dy, size = Math.hypot(dx, dy) || 1;
      const sx = b.x - a.x, sy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * sx + (p.y - a.y) * sy) / (sx * sx + sy * sy || 1)));
      const center = new DOMPoint(a.x + t * sx, a.y + t * sy);
      if (path.isPointInStroke(center) && !cuts.some(cut => cut.isPointInStroke(center))) return true;
      const across = Math.max(2, Math.ceil(width / Math.max(.25, radius)));
      for (let j = 0; j <= across; j++) {
        const offset = width * (j / across - .5) * .999;
        const q = new DOMPoint(p.x - dy / size * offset, p.y + dx / size * offset);
        if (distance(q, a, b) <= radius && !cuts.some(cut => cut.isPointInStroke(q))) return true;
      }
    }
    return false;
  }
  function erase(svg, from, to, radius, mode) {
    let changed = false;
    for (const path of [...svg.querySelectorAll(':scope > path')]) {
      const tx = Number(path.dataset.tx || 0), ty = Number(path.dataset.ty || 0);
      const a = {x: from.x - tx, y: from.y - ty}, b = {x: to.x - tx, y: to.y - ty};
      const box = path.getBBox(), pad = Number(path.getAttribute('stroke-width') || 1) / 2;
      if (Math.max(a.x, b.x) + radius < box.x - pad || Math.min(a.x, b.x) - radius > box.x + box.width + pad || Math.max(a.y, b.y) + radius < box.y - pad || Math.min(a.y, b.y) - radius > box.y + box.height + pad) continue;
      let mask = path.dataset.eraseMask && svg.querySelector('#' + path.dataset.eraseMask);
      if (!touches(path, a, b, radius, mask)) continue;
      if (mode === 'entire') { path.remove(); mask?.remove(); changed = true; continue; }
      if (!mask) {
        const id = 'ink-erase-' + crypto.randomUUID();
        let defs = svg.querySelector(':scope > defs');
        if (!defs) { defs = node('defs', {}); svg.prepend(defs); }
        mask = node('mask', {id, maskUnits: 'userSpaceOnUse', x: box.x - pad - 1, y: box.y - pad - 1, width: box.width + pad * 2 + 2, height: box.height + pad * 2 + 2, style: 'mask-type:luminance'});
        mask.append(node('rect', {x: box.x - pad - 1, y: box.y - pad - 1, width: box.width + pad * 2 + 2, height: box.height + pad * 2 + 2, fill: 'white'}));
        defs.append(mask); path.dataset.eraseMask = id; path.setAttribute('mask', 'url(#' + id + ')');
      }
      // A swept mask cuts the visible ink exactly, without rebuilding its untouched curves.
      mask.append(node('path', {d: `M ${a.x} ${a.y} L ${b.x} ${b.y}`, fill: 'none', stroke: 'black', 'stroke-width': radius * 2, 'stroke-linecap': 'round'}));
      changed = true;
    }
    return changed;
  }
  window.NotesInkEraser = {erase};
})();
