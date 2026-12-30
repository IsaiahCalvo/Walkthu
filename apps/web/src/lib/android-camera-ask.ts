import { showToast } from "@/vendor/survey-viewer/src/utils/toast.js";

// In the Android app a photo button opens the phone's camera only once Android
// has said yes to it. Until then the web view leaves the camera out of the
// choice, and "Take photo" does nothing at all. The page's own camera request
// is the one thing that makes the web view ask, so the first photo button of a
// visit asks that way, then goes on. An iPhone asks by itself.

const takesPhotos = (target: EventTarget | null): target is HTMLInputElement =>
  target instanceof HTMLInputElement && target.type === "file" && !target.disabled &&
  (target.hasAttribute("capture") || target.accept.includes("image/*"));

async function askForCamera(win: Window): Promise<boolean> {
  try {
    const stream = await win.navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } });
    // The camera app can't have it while the page does.
    for (const track of stream.getTracks()) track.stop();
    return true;
  } catch {
    return false;
  }
}

export function installAndroidCameraAsk(win: Window = window): () => void {
  if (!/\bAndroid\b/.test(win.navigator.userAgent) || !win.navigator.mediaDevices?.getUserMedia) return () => {};
  let allowed: boolean | null = null;
  let asking = false;
  const onClick = (event: MouseEvent) => {
    const input = event.target;
    if (!takesPhotos(input)) return;
    if (allowed === null) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (asking) return;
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
  return () => win.document.removeEventListener("click", onClick, true);
}
