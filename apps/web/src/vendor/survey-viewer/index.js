// Walkthru's door into Survey's page engine (KAL-953). Everything under src/
// is Survey's own code, copied byte for byte by scripts/sync-survey-viewer.mjs;
// this file, index.d.ts and walkthru-engine.css are Walkthru's.
import './src/styles/pageGrid.css';
import './src/styles/paperOverlays.css';
import './walkthru-engine.css';

export { default as PdfjsViewerContainer } from './src/components/PdfjsViewerContainer.jsx';
export { LIVE_ZOOM_EVENT, isLiveZoomEventForViewer } from './src/utils/liveZoomEvents.js';
export { pdfjsAssetOptions } from './src/utils/pdfjsAssets.js';
export { registerViewerSideOccluder } from './src/utils/viewerSideOverlay.js';
