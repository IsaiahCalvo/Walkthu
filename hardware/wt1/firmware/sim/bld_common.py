"""Shared helpers for the extra test buildings."""

def wall_with_doors(x1, y1, x2, y2, doors, width=1.0):
    """horizontal or vertical wall split by door gaps (centres along the wall)"""
    segs = []; h = width / 2
    if y1 == y2:
        a = x1
        for c in sorted(doors):
            segs.append((a, y1, c - h, y1)); a = c + h
        segs.append((a, y1, x2, y2))
    else:
        a = y1
        for c in sorted(doors):
            segs.append((x1, a, x1, c - h)); a = c + h
        segs.append((x1, a, x2, y2))
    return [s for s in segs if abs(s[0] - s[2]) + abs(s[1] - s[3]) > 1e-6]

def make_page(W, H, px_per_m, margin=60):
    page_w = int(W * px_per_m + 2 * margin); page_h = int(H * px_per_m + 2 * margin)
    origin = (float(margin), float(margin))
    def to_pct(x, y):
        return (origin[0] + x * px_per_m) / page_w, (origin[1] + y * px_per_m) / page_h
    return page_w, page_h, origin, to_pct

def svg(walls, page_w, page_h, origin, s, title, labels=()):
    ox, oy = origin
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{page_w}" height="{page_h}" viewBox="0 0 {page_w} {page_h}">',
           f'<rect width="{page_w}" height="{page_h}" fill="#ffffff"/>']
    for (x1, y1, x2, y2) in walls:
        out.append(f'<line x1="{ox+x1*s:.1f}" y1="{oy+y1*s:.1f}" x2="{ox+x2*s:.1f}" y2="{oy+y2*s:.1f}" stroke="#0f172a" stroke-width="5" stroke-linecap="square"/>')
    for x, y, t in labels:
        out.append(f'<text x="{ox+x*s:.0f}" y="{oy+y*s:.0f}" text-anchor="middle" font-family="Arial" font-size="18" fill="#475569">{t}</text>')
    out.append(f'<text x="{ox}" y="{oy-16}" font-family="Arial" font-size="22" fill="#0f172a">{title}</text>')
    out.append('</svg>')
    return "\n".join(out)
