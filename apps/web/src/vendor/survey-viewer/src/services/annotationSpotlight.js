// Walkthru shim for Survey's src/services/annotationSpotlight.js (KAL-953).
// Spotlight (follow another person's view) is Survey's; in Walkthru the
// engine's registration and hand-moved notices go nowhere. Walkthru's own
// file, never synced.
export function registerSpotlightViewer() {
  return () => {};
}

export function spotlightViewMovedByHand() {}
