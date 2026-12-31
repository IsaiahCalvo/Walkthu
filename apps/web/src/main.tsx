// First of all: whoever listens for a key after this sees it as on a US keyboard.
import "./lib/agree-on-keys";
import React from "react";
import { createRoot } from "react-dom/client";
import "./app/globals.css";
import "./app/phone-fields.css";
import "./app/tablet-touch.css";
import "./app/project-page.css";
import { SpaApp } from "./SpaApp";
import { installAndroidCameraAsk } from "./lib/android-camera-ask";
import { hearBack } from "./lib/back-layer";
import { installMenuExits } from "./lib/exit-copy";
import { finishTypingOnLeave } from "./lib/finish-typing";
import { installInputKindTracker } from "./lib/input-kind";
import { restoreHomePage } from "./lib/last-home-page";
import { takeLockedStoresAway } from "./lib/locked-stores";
import { installLiftMove } from "./lib/lift-move";
import { keepTranslatedPageWhole } from "./vendor/survey-home/translatedPage.js";
import { installStrayFileDropGuard } from "./vendor/survey-viewer/src/utils/fileDrop.js";
import { endLostDrags } from "./vendor/survey-viewer/src/utils/lostRelease.js";
import { cleanEveryPaste } from "./vendor/survey-viewer/src/utils/pastedText.js";
import { installFirstFrames } from "./vendor/survey-viewer/src/utils/safariFirstFrames.js";
import { takeNoWebPageForAnAnswer } from "./lib/web-page-answer";
import { redirectLegacySpa } from "./lib/legacy-domain-redirect";
import { adoptNativeShellSession, inNativeShell, lateNativeShell } from "./lib/native-shell-session";
import { installNativeShellWindow } from "./lib/native-shell-window";

function render() {
  const rootEl = document.getElementById("root");
  if (rootEl) {
    createRoot(rootEl).render(
      <React.StrictMode>
        <SpaApp />
      </React.StrictMode>,
    );
  }
}

function renderInNativeShell() {
  installNativeShellWindow(window);
  installAndroidCameraAsk(window);
  // Inside Walkthru's phone app (KAL-966): take native's session before
  // the first data request, which reads the sign-in cookie.
  void import("./utils/supabase/client")
    .then(({ createClient }) => adoptNativeShellSession(createClient().auth))
    .catch((error) => console.warn("[native-shell] session hand-off failed", error))
    .finally(render);
}

if (!redirectLegacySpa(window)) {
  takeLockedStoresAway(window);
  keepTranslatedPageWhole(window);
  takeNoWebPageForAnAnswer(window);
  // Before anything that hears the mouse: a drag whose release the browser never heard ends where it was.
  endLostDrags();
  installLiftMove();
  finishTypingOnLeave();
  installInputKindTracker();
  installMenuExits();
  installFirstFrames(window);
  hearBack();
  installStrayFileDropGuard(window);
  cleanEveryPaste();
  restoreHomePage(window);

  const late = lateNativeShell(window);
  if (late) void late.then((shell) => (shell ? renderInNativeShell() : render()));
  else if (inNativeShell(window)) renderInNativeShell();
  else render();
}
