type RailPaint = { show(page: string): void; hide(): void };

const painter = () => (window as { railPaint?: RailPaint }).railPaint;

/** The rails as they last looked, until the walk's own are up (public/rail-paint.js). */
export const paintWalkRails = () => painter()?.show("walk");

/** No walk is coming: it failed to open, or the user went back to Home. */
export const takePaintedRailsDown = () => painter()?.hide();
