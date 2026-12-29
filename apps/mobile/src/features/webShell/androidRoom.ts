// Android draws the app under the clock and the bottom bar. From version 140
// its web engine tells the page how much room those take, as an iPhone does
// (env(safe-area-inset-*)); an older one says 0, and does not tell the page
// about the keyboard either. On those phones this screen leaves the room.

const FIRST_ENGINE_THAT_TELLS = 140;
const PREFIX = "walkthru-engine:";

/** Runs before the page's own code: sends the web engine's name to the shell. */
export const engineReportScript = `window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(${JSON.stringify(PREFIX)}+navigator.userAgent);`;

/** The engine's version from that message; null for any other message. */
export function engineVersionFrom(data: string): number | null {
  if (!data.startsWith(PREFIX)) return null;
  const version = /\bChrome\/(\d+)/.exec(data)?.[1];
  return version ? Number(version) : null;
}

type Room = { top: number; right: number; bottom: number; left: number };

/**
 * What the shell leaves free round the page: nothing where the page knows, and
 * nothing at the top under a bar that has left the clock's room itself.
 */
export function roomRoundPage(engine: number | null, insets: Room, keyboard: number, underBar = false) {
  if (engine === null || engine >= FIRST_ENGINE_THAT_TELLS) return null;
  return {
    paddingTop: underBar ? 0 : insets.top,
    paddingRight: insets.right,
    // The keyboard's height comes without the bottom bar it stands on.
    paddingBottom: insets.bottom + keyboard,
    paddingLeft: insets.left,
  };
}
