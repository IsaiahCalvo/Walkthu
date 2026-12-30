import { showToast } from "@/vendor/survey-viewer/src/utils/toast.js";
import { askThroughNativeShell } from "./native-shell-window";

// In the Android app a photo button opens the phone's camera only once Android
// has said yes to it. Until then the web view leaves the camera out of the
// choice, and "Take photo" does nothing at all. The page's own camera request
// is the one thing that makes the web view ask, so the first photo button of a
// visit asks that way, then goes on. An iPhone asks by itself.
//
// Expo Go never hands the web view Android's answer, so the page would wait for
// ever. A phone app that can ask itself (caps.asks) does the asking, for the
// photo button and for anything on the page that opens the camera or microphone.

const takesPhotos = (target: EventTarget | null): target is HTMLInputElement =>
  target instanceof HTMLInputElement && target.type === "file" && !target.disabled &&
  (target.hasAttribute("capture") || target.accept.includes("image/*"));

async function askForCamera(win: Window): Promise<boolean> {
  const asked = askThroughNativeShell("camera", win);
  if (asked) return asked;
  try {
    const stream = await win.navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } });
    // The camera app can't have it while the page does.
    for (const track of stream.getTracks()) track.stop();
    return true;
  } catch {
    return false;
  }
}

/** The page's own camera and microphone wait for the phone app's answer first. */
function askBeforeOpening(win: Window): () => void {
  const devices = win.navigator.mediaDevices;
  const open = devices.getUserMedia;
  devices.getUserMedia = async (wanted) => {
    for (const [media, needed] of [["camera", wanted?.video], ["microphone", wanted?.audio]] as const) {
      if (needed && (await askThroughNativeShell(media, win)) === false) {
        throw new DOMException("Permission denied", "NotAllowedError");
      }
    }
    return open.call(devices, wanted);
  };
  return () => { devices.getUserMedia = open; };
}

export function installAndroidCameraAsk(win: Window = window): () => void {
  if (!/\bAndroid\b/.test(win.navigator.userAgent) || !win.navigator.mediaDevices?.getUserMedia) return () => {};
  const stopAsking = askBeforeOpening(win);
  let allowed: boolean | null = null;
  let asking = false;
  const onClick = (event: MouseEvent) => {
    const input = event.target;
    if (!takesPhotos(input)) return;
    // Pressed again with no answer yet: Android may never give one, so the
    // button leads to the phone's photos rather than to nothing.
    if (allowed === null && !asking) {
      event.preventDefault();
      event.stopImmediatePropagation();
      asking = true;
      void askForCamera(win).then((yes) => {
        asking = false;
        allowed = yes;
        // Android opens nothing for a press that is more than a few seconds old.
        if (win.navigator.userActivation?.isActive !== false) input.click();
        else if (yes) showToast("The camera is ready. Tap again to take a photo.", "info");
        else showToast("Walkthru can’t use the camera. Tap again to choose a file.", "info");
      });
      return;
    }
    // With no camera, the button still leads to the phone's photos.
    if (!allowed) input.removeAttribute("capture");
  };
  win.document.addEventListener("click", onClick, true);
  return () => {
    stopAsking();
    win.document.removeEventListener("click", onClick, true);
  };
}
