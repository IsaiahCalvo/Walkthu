import type { NotesEngineFactory } from "@walkthrough/notes-engine";

let loading: Promise<NotesEngineFactory> | null = null;
let stylesheetReady = false;

/** Load the compiled editor only when Notes needs it, outside Next's SSR graph. */
export function loadNotesEngine(): Promise<NotesEngineFactory> {
  if (typeof window === "undefined") return Promise.reject(new Error("Notes requires a browser."));
  if (window.WalkthruNotesEngine && stylesheetReady) return Promise.resolve(window.WalkthruNotesEngine);
  if (loading) return loading;
  loading = new Promise<NotesEngineFactory>((resolve, reject) => {
    let completed = false;
    let styleReady = false;
    let scriptReady = Boolean(window.WalkthruNotesEngine);
    const style = document.createElement("link");
    style.rel = "stylesheet";
    style.href = "/notes-engine/notes-engine.css";
    style.dataset.notesRuntime = "styles";
    document.head.appendChild(style);
    const script = scriptReady ? null : document.createElement("script");
    if (script) {
      script.type = "module";
      script.src = "/notes-engine/notes-engine.js";
      script.dataset.notesRuntime = "script";
    }
    const timeout = window.setTimeout(() => fail(), 45_000);
    function fail() {
      if (completed) return;
      completed = true;
      window.clearTimeout(timeout);
      script?.remove();
      style.remove();
      loading = null;
      reject(new Error("Couldn't load the Notes editor. Your notes are unchanged. Try again."));
    }
    function ready() {
      if (completed || !styleReady || !scriptReady) return;
      if (!window.WalkthruNotesEngine) { fail(); return; }
      completed = true;
      stylesheetReady = true;
      window.clearTimeout(timeout);
      resolve(window.WalkthruNotesEngine);
    }
    style.onerror = fail;
    style.onload = () => { styleReady = true; ready(); };
    // Module evaluation is cached by the browser. A CSS retry reuses the
    // already registered factory and waits for a new stylesheet to load.
    if (script) {
      script.onerror = fail;
      script.onload = () => { scriptReady = true; ready(); };
      document.head.appendChild(script);
    }
  });
  return loading;
}
