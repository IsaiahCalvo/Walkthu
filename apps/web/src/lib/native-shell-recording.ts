// KAL-966 phase B (Nightly "phone-web-shell"): inside Walkthru's phone app
// the web screens' Start, Pause and End ask the phone to record, so a take keeps
// going with the screen off and is kept and uploaded by the phone's own
// pipeline (packages/shared phone-web-shell.ts). The phone tells the page
// what its recorder is doing by a window event.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  PHONE_WEB_SHELL_EVENT,
  PHONE_WEB_SHELL_GLOBAL,
  parseShellToWeb,
  readPhoneWebShellCaps,
  type NativeRecordingPhase,
  type RecordCommand,
  type WebToShellMessage,
} from "@walkthrough/shared";
import { inNativeShell } from "./native-shell-session";

type ShellWindow = Window & {
  ReactNativeWebView?: { postMessage(message: string): void };
  [PHONE_WEB_SHELL_GLOBAL]?: unknown;
};

/** True when the phone app records audio for this page. */
export function nativeShellRecords(win: Window | undefined = globalThis.window): boolean {
  if (!win || !inNativeShell(win)) return false;
  return readPhoneWebShellCaps((win as ShellWindow)[PHONE_WEB_SHELL_GLOBAL])?.recording === true;
}

function post(win: Window, message: WebToShellMessage) {
  (win as ShellWindow).ReactNativeWebView?.postMessage(JSON.stringify(message));
}

export type NativeShellRecording = {
  phase: NativeRecordingPhase;
  /** The walk the phone is recording, or null. */
  recordingWalkthroughId: string | null;
  startedAtMs: number | null;
  /** False on older builds of the phone app. */
  canPause: boolean;
  /** When the pause the take is in now began; null while it records. */
  pausedAtMs: number | null;
  /** How long its earlier pauses lasted, all together. */
  pausedMs: number;
  /** Words from the phone about the last press on this walk. */
  message: { text: string; tone: "danger" | "info" } | null;
  start(): void;
  stop(): void;
  pause(): void;
  resume(): void;
  /** Stops the take whatever walk it is on (the "End it" of another walk's take). */
  stopAny(): void;
  dismissMessage(): void;
};

const NO_PAUSE: Pick<NativeShellRecording, "canPause" | "pausedAtMs" | "pausedMs"> = {
  canPause: false,
  pausedAtMs: null,
  pausedMs: 0,
};

export function useNativeShellRecording(
  walkthroughId: string,
  win: Window = window,
  /** Called when the phone has kept a take on this walk (it uploads next). */
  onStopKept?: () => void,
): NativeShellRecording {
  const [phase, setPhase] = useState<NativeRecordingPhase>("idle");
  const [recordingWalkthroughId, setRecordingWalkthroughId] = useState<string | null>(null);
  const [startedAtMs, setStartedAtMs] = useState<number | null>(null);
  const [pausing, setPausing] = useState(NO_PAUSE);
  const [message, setMessage] = useState<NativeShellRecording["message"]>(null);
  const onStopKeptRef = useRef(onStopKept);
  onStopKeptRef.current = onStopKept;

  useEffect(() => {
    const onEvent = (event: Event) => {
      const m = parseShellToWeb((event as CustomEvent).detail);
      if (!m) return;
      if (m.type === "record-state") {
        setPhase(m.phase);
        setRecordingWalkthroughId(m.walkthroughId);
        setStartedAtMs(m.startedAtMs);
        setPausing({ canPause: m.canPause === true, pausedAtMs: m.pausedAtMs ?? null, pausedMs: m.pausedMs ?? 0 });
        return;
      }
      if (m.type !== "record-result" || m.walkthroughId !== walkthroughId) return;
      if (m.ok && m.action === "stop") onStopKeptRef.current?.();
      if (!m.ok) setMessage({ text: m.message ?? "The phone couldn't record.", tone: "danger" });
      else if (m.message) setMessage({ text: m.message, tone: "info" });
      else setMessage(null);
    };
    win.addEventListener(PHONE_WEB_SHELL_EVENT, onEvent);
    return () => win.removeEventListener(PHONE_WEB_SHELL_EVENT, onEvent);
  }, [walkthroughId, win]);

  // While this page shows a Stop for the live take (this walk's Stop, or
  // "End it" for another walk's), the phone hides its own "A recording is
  // still on" bar; on Home the page has no Stop, so the phone shows it.
  const live = phase === "recording" || phase === "stopping";
  const shownFor = live ? recordingWalkthroughId : null;
  useEffect(() => {
    if (!shownFor) return;
    post(win, { v: 1, type: "record", action: "show-stop", walkthroughId: shownFor });
    return () => post(win, { v: 1, type: "record", action: "hide-stop", walkthroughId: shownFor });
  }, [shownFor, win]);

  const send = useCallback(
    (action: RecordCommand, walk: string) => {
      setMessage(null);
      post(win, { v: 1, type: "record", action, walkthroughId: walk });
    },
    [win],
  );

  return {
    phase,
    recordingWalkthroughId,
    startedAtMs,
    ...pausing,
    message,
    start: () => send("start", walkthroughId),
    stop: () => send("stop", walkthroughId),
    pause: () => send("pause", walkthroughId),
    resume: () => send("resume", walkthroughId),
    stopAny: () => send("stop", recordingWalkthroughId ?? walkthroughId),
    dismissMessage: () => setMessage(null),
  };
}
