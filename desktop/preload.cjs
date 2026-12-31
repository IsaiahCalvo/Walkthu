// Tells the site it runs in the desktop app, and starts the worker that keeps
// the app's files on this computer (desktop-sw.js, made with the site's build).
const { contextBridge, ipcRenderer } = require("electron");

/** Resolves once the worker has every file. `serviceWorker.ready` is not offered to a preload script. */
function started(registration) {
  if (registration.active) return Promise.resolve();
  const worker = registration.installing ?? registration.waiting;
  return new Promise((resolve, reject) => {
    const look = () => {
      if (worker.state === "activated") resolve();
      if (worker.state === "redundant") reject(new Error("a file did not arrive"));
    };
    worker.addEventListener("statechange", look);
    look();
  });
}

async function keepFiles() {
  try {
    const registration = await navigator.serviceWorker.register("/desktop-sw.js", { updateViaCache: "none" });
    const had = Boolean(registration.active);
    await started(registration);
    ipcRenderer.send("files-kept");
    if (had) await registration.update().catch(() => {});
  } catch (error) {
    console.warn("[desktop] the app's files are not kept on this computer yet:", error);
  }
}

if (process.isMainFrame) {
  contextBridge.exposeInMainWorld("kalvoeDesktop", {
    platform: process.platform,
    // KAL-1078: Google signs nobody in inside an app's window, so a sign-in opens in the person's browser.
    /** Before the page leaves for a sign-in: the address to give as its way back. The answer then opens `backPage`. */
    signInReturn: (backPage) => ipcRenderer.invoke("sign-in-return", String(backPage)),
    /** OneDrive and Google Drive: `start` gives the way back, `open` the answer ({ result, code }), or null when it was stopped. */
    drive: {
      start: () => ipcRenderer.invoke("drive-start"),
      open: (url) => ipcRenderer.invoke("drive-open", String(url)),
      cancel: () => ipcRenderer.send("drive-cancel"),
    },
  });

  const origin = process.argv.find((arg) => arg.startsWith("--app-origin="))?.slice("--app-origin=".length);
  if (origin === location.origin && navigator.serviceWorker) {
    window.addEventListener("load", () => {
      void keepFiles();
      // A computer that is left on still gets new versions, and a first try that was cut off runs again.
      setInterval(keepFiles, 60 * 60 * 1000);
      window.addEventListener("online", keepFiles);
    }, { once: true });
  }
}
