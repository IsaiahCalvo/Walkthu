// Android draws the app under the clock and the bottom bar. From version 140
// its web engine tells the page how much room those take, as an iPhone does
// (env(safe-area-inset-*)); an older one says 0. On those phones this screen
// leaves the room. It never leaves room for the keyboard, which slides over
// the page: the page hears its height ("keyboard") and moves only the field.
// Android may still cut the app's own window short above the keys, so the web
// view keeps the height it had while a field is in use (createKeyboardHold).

const FIRST_ENGINE_THAT_TELLS = 140;
const PREFIX = "walkthru-engine:";
const TYPING = "walkthru-typing:";

/** Runs before the page's own code: sends the web engine's name to the shell. */
export const engineReportScript = `window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(${JSON.stringify(PREFIX)}+navigator.userAgent);`;

/**
 * Tells the shell as a field in the page takes or loses the focus: the keyboard
 * comes after it, and by then the web view must hold its height.
 */
export const typingReportScript = `(function(){
if(window.__walkthruTyping||!window.ReactNativeWebView)return;window.__walkthruTyping=true;
var no=/^(button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/;
function field(e){return !!e&&(e.isContentEditable===true||e.tagName==="TEXTAREA"||(e.tagName==="INPUT"&&!no.test(e.type)))}
function tell(on){window.ReactNativeWebView.postMessage(${JSON.stringify(TYPING)}+(on?1:0))}
document.addEventListener("focusin",function(e){if(field(e.target))tell(true)},true);
document.addEventListener("focusout",function(e){if(field(e.target)&&!field(e.relatedTarget))tell(false)},true);
})();`;

/** Whether a field is in use, from that message; null for any other message. */
export function typingFrom(data: string): boolean | null {
  return data.startsWith(TYPING) ? data.slice(TYPING.length) === "1" : null;
}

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
export function roomRoundPage(engine: number | null, insets: Room, underBar = false) {
  if (engine === null || engine >= FIRST_ENGINE_THAT_TELLS) return null;
  return {
    paddingTop: underBar ? 0 : insets.top,
    paddingRight: insets.right,
    paddingBottom: insets.bottom,
    paddingLeft: insets.left,
  };
}

/** The keyboard has gone down by now, or it was never coming. */
export const KEYBOARD_SETTLE_MS = 700;

/**
 * The height the web view keeps while a field in it is in use, whatever Android
 * does to the window round it. Null: it fills the room it has.
 */
export function createKeyboardHold({ keyboardUp, onChange }: { keyboardUp: () => boolean; onChange: (height: number | null) => void }) {
  let area: { width: number; height: number } | null = null;
  let typing = false;
  let held: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const hold = (height: number | null) => {
    if (held === height) return;
    held = height;
    onChange(height);
  };
  const letGo = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (!typing && !keyboardUp()) hold(null);
    }, KEYBOARD_SETTLE_MS);
  };

  return {
    laidOut(width: number, height: number) {
      const turned = area !== null && area.width !== width;
      if (held === null || turned) area = { width, height };
      // A turned phone has a new height; under the keyboard it is not known yet.
      if (turned) hold(null);
      else if (held === null && typing && !keyboardUp()) hold(height);
    },
    typing(on: boolean) {
      typing = on;
      if (!on) letGo();
      else if (area && !keyboardUp()) hold(held ?? area.height);
    },
    keyboardHidden: letGo,
    dispose() {
      if (timer) clearTimeout(timer);
    },
  };
}
