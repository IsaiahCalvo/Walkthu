# Survey's viewer motion (pan, pinch, zoom)

Copied as-is from the Survey repo (`src/utils/`, commit 033270b, Dec 17 2026)
so Walkthru's viewer pans, flicks, pinches and zooms with Survey's own
numbers (KAL-953). Each file starts with a three-line header naming its
Survey source; the rest is Survey's file unchanged.

| File | Survey file | What Walkthru uses |
| --- | --- | --- |
| `panMomentum.js` | `src/utils/panMomentum.js` | the flick tracker and glide (one finger, Pan tool) |
| `elasticEdges.js` | `src/utils/elasticEdges.js` | rubber band past the zoom limits and the page edges, the springs home, the notch bounce |
| `pdfZoomMath.js` | `src/utils/pdfZoomMath.js` | wheel and trackpad zoom rates, zoom-out floor (a quarter of fit width) |
| `zoomGlide.js` | `src/utils/zoomGlide.js` | the mouse-wheel notch chase |
| `mobilePinchGesture.js` | `src/utils/mobilePinchGesture.js` | what a lifted finger does to a pinch |
| `panAxisRules.js` | `src/utils/panAxisRules.js` | rails: a near-straight drag or touchpad scroll runs straight |

The typed doors are the `.d.ts` files beside them. Walkthru's glue is
`src/components/viewer/viewer-zoom-limits.ts`,
`use-viewer-touch-navigation.ts` and `use-viewer-wheel-navigation.ts`.

To update: copy the same files from Survey again and keep the header. Don't
edit them here.
