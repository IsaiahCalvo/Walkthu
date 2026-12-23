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
  contextBridge.exposeInMainWorld("kalvoeDesktop", { platform: process.platform });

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
