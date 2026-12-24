// Paper (a pattern laid over every page): Survey's own utils/paperOverlays.js,
// mirrored (KAL-966), with its card (components/PaperOverlayMenu.jsx).
// Change the papers in Survey. Walkthru's part is the CSS that lays them on
// the react-pdf pages (paper-overlays.css). Session only: a reload brings the
// plain page back.
export * from "@/vendor/survey-viewer/src/utils/paperOverlays.js";
export type { PaperGroup, PaperKind, PaperLayer } from "@/vendor/survey-viewer/src/utils/paperOverlays.js";
