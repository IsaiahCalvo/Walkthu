import type { NotesEngineState } from "./types";

function sameValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  const a = left as Record<string, unknown>, b = right as Record<string, unknown>;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && sameValue(a[key], b[key]));
}

/** Publish settled controls once per frame, without React work for unchanged state. */
export function createNotesStatePublisher(options: {
  request: (callback: FrameRequestCallback) => number;
  cancel: (frame: number) => void;
  ready: () => boolean;
  read: () => NotesEngineState;
  publish: (state: NotesEngineState) => void;
}) {
  let frame: number | undefined, disposed = false;
  let previous: NotesEngineState | undefined;
  const request = () => {
    if (disposed || frame !== undefined) return;
    frame = options.request(() => {
      frame = undefined;
      if (disposed) return;
      // Native text ranges advance before Lit finishes drawing their new text.
      // Reading command support in that gap falsely offers object editing.
      if (!options.ready()) { request(); return; }
      const next = options.read();
      if (sameValue(previous, next)) return;
      previous = next;
      options.publish(next);
    });
  };
  return {
    request,
    dispose: () => {
      disposed = true;
      if (frame !== undefined) options.cancel(frame);
      frame = undefined;
    },
  };
}
