# Probe 4 — pen, select, resize, rotate

7 Dec 2026 ~11:56 UTC. Local stacks for Walkthru and Survey. Plot from source only (no local Plot; do not sign in live).

## Live (390×844, simulated touch)

| | Survey `/mobile` | Walkthru Expo web | Plot (source) |
| --- | --- | --- | --- |
| Finger stroke | Inked (paths 132→138) | Inked (coral zigzag, paths 32→33) | — |
| Palm 80 px radius | **Rejected** (paths stayed 138) | **Inked** (second zigzag) | — |
| Pressure 0.9 | Survey Pro curve exists | Width stays **3 px** (`makeStroke`) | — |
| Rectangle | Tool exists (Rectangle / Ellipse / Polygon) | **No rectangle tool** | rectangle + cloud + line ends |
| Select after stroke | markup stays | Select: **no grabbers** | box / ends / rotate |
| Visual handle | ~**11×11** corner (`HANDLE_RADIUS` 5.5), edge pill ~32×11 | none on phone | **7 px** corner (`HANDLE_PX`), edge 24×6, rotate r 5.5 |
| Touch hit pad | **44×44** (`HANDLE_HIT_PAD_COARSE_PX`) | stroke hit **12 px** (`hitMark`) | rotate grab **11 px**; no 44 pad in `handles.ts` |
| Resize / rotate | code + overlay exist | missing | `handle-drag.ts` resize + `mtr` rotate |

Pictures: `survey-stroke.png`, `walkthru-stroke.png`, `walkthru-select.png` (two zigzags = palm inked), `survey-rect-mouse.png`.

## Already owned

- Walkthru no rectangle / no handles: `#786`
- Walkthru palm inks / pressure ignored: `#841`
- Plot vs Survey handle size: Plot `#739` (`HANDLE_PX` was 8, now **7**; still not 5.5 radius / 44 pad)
