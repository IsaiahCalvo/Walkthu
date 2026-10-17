// Survey's two-tone circular nib stays visible on both dark ink and white paper.
export function eraserCursor(radius: number): string {
  const size = Math.max(6, Math.min(128, Math.ceil(radius * 2 + 4)));
  const center = size / 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${center}" cy="${center}" r="${center - 2}" fill="rgba(255,255,255,.18)" stroke="white" stroke-width="3"/><circle cx="${center}" cy="${center}" r="${center - 2}" fill="none" stroke="#111827" stroke-width="1"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${Math.floor(center)} ${Math.floor(center)}, default`;
}
