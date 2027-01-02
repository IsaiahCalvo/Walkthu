"use client";

import { unreachableReason } from "@/lib/server-reach";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import type { FloorDriveFailure, FloorDriveLink } from "@/app/actions/floor-drive-actions";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { openSignInTab } from "@/lib/sign-in-tab";
import { useCloudFilesOn } from "@/lib/use-cloud-files";
import { usePdfExport, type BuiltPdf, type PdfExportStatus } from "./use-pdf-export";
import { useViewerActiveState } from "./viewer-active-state";

// Save back to OneDrive (flag `onedrive`). KAL-730 writes the marked-up
// PDF over the OneDrive file a floor came from when you press it. KAL-754 adds
// Survey's (and Drawboard's) timer: a change to the plan starts it, and when it
// runs out Walkthru saves back on its own. A change someone made in OneDrive
// since stops it and asks first, as a press does.

export type SaveBackState =
  | { kind: "idle" }
  | { kind: "busy"; text: string; connecting?: boolean }
  | { kind: "done"; text: string; webUrl?: string | null }
  | { kind: "conflict"; text: string; pdf: BuiltPdf; locked?: boolean }
  | { kind: "error"; text: string; connect?: boolean; gone?: boolean };

export const SAVE_BACK_MINUTE_CHOICES = [1, 5, 15, 30, 60] as const;

const unreachable = (): FloorDriveFailure => ({ ok: false, reason: unreachableReason() });
const CHECK_EVERY_MS = 15_000;
// After a timed save fails for a reason that may pass (no signal, Microsoft
// busy), wait this long before the timer tries again.
const RETRY_AFTER_MS = 60_000;

// A change not yet saved back survives a reload on this device, so it still
// saves back on the timer next time the walk is open.
const dirtyKey = (floorId: string) => `walkthru:save-back-dirty:${floorId}`;
function readDirty(floorId: string): number {
  try {
    const at = Number(window.localStorage.getItem(dirtyKey(floorId)));
    return Number.isFinite(at) && at > 0 ? at : 0;
  } catch {
    return 0;
  }
}
function keepDirty(floorId: string, at: number): void {
  try {
    if (at) window.localStorage.setItem(dirtyKey(floorId), String(at));
    else window.localStorage.removeItem(dirtyKey(floorId));
  } catch {
    // A private window: this session still knows.
  }
}

/** When the next timed save back is due, or null when none is. */
export function nextSaveBackAt({
  link,
  dirtySince,
  lastTryAt = 0,
  retryAt = 0,
}: {
  link: Pick<FloorDriveLink, "syncMinutes" | "syncOff"> | null;
  dirtySince: number;
  lastTryAt?: number;
  retryAt?: number;
}): number | null {
  if (!link || link.syncOff || !dirtySince) return null;
  const wait = Math.min(1440, Math.max(1, link.syncMinutes || 5)) * 60_000;
  return Math.max(dirtySince + wait, lastTryAt ? lastTryAt + wait : 0, retryAt);
}

export type FloorSaveBack = {
  /** The active floor's OneDrive file, or null (no file, flag off, not ready). */
  link: FloorDriveLink | null;
  state: SaveBackState;
  /** A change on this floor not saved back yet, since this time. */
  dirtySince: number;
  /** A timed save stopped and wants the person: shown as a dot on the menu button. */
  needsAttention: boolean;
  exportStatus: PdfExportStatus;
  exportError: string | null;
  saveBack: () => Promise<void>;
  /** Save back once Microsoft is connected (a code was typed). */
  afterSignIn: () => Promise<void>;
  saveOver: (pdf: BuiltPdf) => Promise<void>;
  saveCopy: (pdf: BuiltPdf) => Promise<void>;
  setMinutes: (minutes: number) => Promise<void>;
  setAutoOff: (off: boolean) => Promise<void>;
  unlink: () => Promise<void>;
  dismiss: () => void;
};

export function useFloorSaveBack({
  walkthroughId,
  floors,
  activeFloorId,
  title,
  enabled,
}: {
  walkthroughId: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  title: string;
  /** False for a PDF opened with no account. */
  enabled: boolean;
}): FloorSaveBack {
  const flagOn = useCloudFilesOn();
  const on = flagOn && enabled;
  const pdf = usePdfExport({ walkthroughId, floors, activeFloorId, title, onePlan: true });
  const activeViewer = useViewerActiveState();
  const ownsViewer = activeViewer.isActive && activeViewer.walkthroughId === walkthroughId;
  const [links, setLinks] = useState<FloorDriveLink[] | null>(null);
  const [state, setState] = useState<SaveBackState>({ kind: "idle" });
  const [dirty, setDirty] = useState<Record<string, number>>({});
  const [auto, setAuto] = useState(false);
  const timing = useRef({ lastTryAt: 0, retryAt: 0 });
  const running = useRef(false);

  useEffect(() => {
    if (!on) return;
    let cancelled = false;
    void import("@/app/actions/floor-drive-actions")
      .then(({ floorDriveStatusAction }) => floorDriveStatusAction(walkthroughId))
      .then((status) => {
        if (cancelled) return;
        const ready = status.ready ? status.links : null;
        setLinks(ready);
        setDirty(Object.fromEntries((ready ?? []).map((link) => [link.floorId, readDirty(link.floorId)])));
      })
      .catch(() => {
        if (!cancelled) setLinks(null);
      });
    return () => {
      cancelled = true;
    };
  }, [on, walkthroughId]);

  const link = (on && links?.find((candidate) => candidate.floorId === activeFloorId)) || null;
  const floorId = link?.floorId ?? null;
  const dirtySince = floorId ? (dirty[floorId] ?? 0) : 0;

  const markDirty = useCallback((id: string, at: number) => {
    keepDirty(id, at);
    setDirty((current) => ({ ...current, [id]: at }));
  }, []);

  // A change the server confirmed on the open floor starts the timer.
  useEffect(() => {
    if (!floorId || !ownsViewer) return;
    return addWalkthroughEventListener("walkthrough.plan.edited", ({ detail }) => {
      if (detail.walkthroughId !== walkthroughId) return;
      setDirty((current) => {
        if (current[floorId]) return current;
        const at = Date.now();
        keepDirty(floorId, at);
        return { ...current, [floorId]: at };
      });
    });
  }, [floorId, ownsViewer, walkthroughId]);

  const keep = useCallback((next: FloorDriveLink) => {
    setLinks((current) => (current ?? []).map((candidate) => (candidate.floorId === next.floorId ? next : candidate)));
  }, []);

  useEffect(() => addWalkthroughEventListener("walkthrough.drive-link.changed", ({ detail }) => {
    if (detail.walkthroughId === walkthroughId) keep(detail.link);
  }), [keep, walkthroughId]);

  // `tab`: the sign-in tab, when the click that led here opened one.
  const connectRound = useRef(0);
  const connectThen = useCallback(async (retry: () => Promise<void>, tab?: Window | null): Promise<void> => {
    const mine = (connectRound.current += 1);
    setState({ kind: "busy", text: "Say yes on the Microsoft page in the new tab. Walkthru finishes on its own.", connecting: true });
    const [{ createClient }, drive] = await Promise.all([import("@/utils/supabase/client"), import("@/lib/microsoft-drive")]);
    const connected = await drive.connectMicrosoft(createClient(), { tab, cancelled: () => connectRound.current !== mine });
    if (connectRound.current !== mine) return;
    if (!connected.ok) {
      setState({ kind: "error", text: connected.error, connect: true });
      return;
    }
    await retry();
  }, []);

  // Connect retries the same step once Microsoft says yes; the step reads
  // itself from a ref, since a callback can't name itself while it is made.
  const uploadRef = useRef<(built: BuiltPdf, force: boolean, startedAt: number, timed: boolean) => Promise<void>>(async () => undefined);
  const saveCopyRef = useRef<(built: BuiltPdf) => Promise<void>>(async () => undefined);

  /** Sends a built PDF over the file. `timed`: the timer started it, so nothing opens a Microsoft tab. */
  const upload = useCallback(
    async (built: BuiltPdf, force: boolean, startedAt: number, timed: boolean): Promise<void> => {
      if (!floorId) return;
      setState({ kind: "busy", text: "Saving back to OneDrive…" });
      const actions = await import("@/app/actions/floor-drive-actions");
      const opened = await actions.openFloorSaveBackAction(walkthroughId, floorId, { force }).catch(unreachable);
      if (!opened.ok) {
        if (opened.code === "not_connected" || opened.code === "reconnect") {
          if (timed) {
            setAuto(true);
            setState({ kind: "error", text: "Connect Microsoft to keep saving back.", connect: true });
            return;
          }
          return connectThen(() => uploadRef.current(built, force, startedAt, false));
        }
        if (opened.code === "conflict" || opened.code === "locked") {
          setAuto(timed);
          setState({ kind: "conflict", text: opened.reason, pdf: built, locked: opened.code === "locked" });
          return;
        }
        if (timed && !opened.code) {
          // Most likely no signal: keep the change and try again shortly.
          timing.current.retryAt = Date.now() + RETRY_AFTER_MS;
          setState({ kind: "idle" });
          return;
        }
        setAuto(timed);
        setState({ kind: "error", text: opened.reason, gone: opened.code === "gone" });
        return;
      }
      const drive = await import("@/lib/microsoft-drive");
      const item = await drive.uploadInPieces(opened.uploadUrl, new Uint8Array(await built.blob.arrayBuffer()));
      if (drive.isDriveError(item)) {
        if (item.code === "conflict" || item.code === "locked") {
          setAuto(timed);
          setState({ kind: "conflict", text: item.error, pdf: built, locked: item.code === "locked" });
          return;
        }
        if (timed) {
          timing.current.retryAt = Date.now() + RETRY_AFTER_MS;
          setState({ kind: "idle" });
          return;
        }
        setState({ kind: "error", text: item.error });
        return;
      }
      const noted = await actions
        .floorSavedBackAction(walkthroughId, floorId, { eTag: item.eTag, cTag: item.cTag, name: item.name, webUrl: item.webUrl })
        .catch(unreachable);
      if (!noted.ok) {
        setState({ kind: "error", text: noted.reason });
        return;
      }
      keep(noted.link);
      // A change made while this one was being built waits for the next save.
      setDirty((current) => {
        const since = current[floorId] ?? 0;
        if (since && since > startedAt) return current;
        keepDirty(floorId, 0);
        return { ...current, [floorId]: 0 };
      });
      setAuto(false);
      setState(timed ? { kind: "idle" } : { kind: "done", text: `Saved back to ${noted.link.name}.`, webUrl: noted.link.webUrl });
    },
    [connectThen, floorId, keep, walkthroughId],
  );
  useEffect(() => {
    uploadRef.current = upload;
  }, [upload]);

  const run = useCallback(
    async (timed: boolean): Promise<void> => {
      if (running.current) return;
      running.current = true;
      try {
        const startedAt = Date.now();
        timing.current.lastTryAt = startedAt;
        setState({ kind: "busy", text: "Making the PDF…" });
        const built = await pdf.exportActiveFloor("build");
        if (!built) {
          // The export shows its own error, or the page changed under it.
          if (timed) timing.current.retryAt = Date.now() + RETRY_AFTER_MS;
          setState({ kind: "idle" });
          return;
        }
        await upload(built, false, startedAt, timed);
      } finally {
        running.current = false;
      }
    },
    [pdf, upload],
  );

  // The timer: only on the open walk, only for its open floor, and never over
  // a question already waiting for the person.
  // `run` changes on most renders (the export hook's object does), and a
  // timer reset on each render would never fire: the tick reads it from a ref.
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  }, [run]);
  const waiting = state.kind !== "idle" && state.kind !== "done";
  useEffect(() => {
    if (!link || !ownsViewer || !pdf.canExport || waiting) return;
    if (nextSaveBackAt({ link, dirtySince, ...timing.current }) === null) return;
    const tick = () => {
      const next = nextSaveBackAt({ link, dirtySince, ...timing.current });
      if (next !== null && Date.now() >= next) void runRef.current(true);
    };
    const timer = window.setInterval(tick, CHECK_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [dirtySince, link, ownsViewer, pdf.canExport, waiting]);

  const saveOver = useCallback((built: BuiltPdf) => upload(built, true, Date.now(), false), [upload]);

  const settings = useCallback(
    async (patch: { syncMinutes?: number; syncOff?: boolean }): Promise<void> => {
      if (!floorId) return;
      const { floorDriveSettingsAction } = await import("@/app/actions/floor-drive-actions");
      const result = await floorDriveSettingsAction(walkthroughId, floorId, patch).catch(unreachable);
      if (!result.ok) {
        setState({ kind: "error", text: result.reason });
        return;
      }
      keep(result.link);
    },
    [floorId, keep, walkthroughId],
  );

  const saveCopy = useCallback(
    async (built: BuiltPdf): Promise<void> => {
      setState({ kind: "busy", text: "Saving a copy to OneDrive…" });
      const [{ createClient }, drive] = await Promise.all([import("@/utils/supabase/client"), import("@/lib/microsoft-drive")]);
      const saved = await drive.saveToOneDrive(createClient(), {
        name: built.fileName,
        bytes: new Uint8Array(await built.blob.arrayBuffer()),
      });
      if (drive.isDriveError(saved)) {
        if (saved.code === "not_connected" || saved.code === "reconnect") return connectThen(() => saveCopyRef.current(built));
        setState({ kind: "error", text: saved.error });
        return;
      }
      setAuto(false);
      // Saving on its own would only meet the same question again, so it
      // stops; the file in OneDrive stays as the other person left it.
      if (link && !link.syncOff) await settings({ syncOff: true });
      setState({
        kind: "done",
        webUrl: saved.webUrl,
        text: `Saved a copy in OneDrive › Walkthru as ${saved.name}. ${link?.name ?? "The file"} stays as it is${link && !link.syncOff ? ", and Walkthru stops saving back to it on its own" : ""}.`,
      });
    },
    [connectThen, link, settings],
  );
  useEffect(() => {
    saveCopyRef.current = saveCopy;
  }, [saveCopy]);

  const setAutoOff = useCallback(
    async (off: boolean) => {
      await settings({ syncOff: off });
      // What a save said about saving on its own no longer holds.
      if (state.kind === "done" || (off && state.kind === "conflict")) setState({ kind: "idle" });
      setAuto(false);
    },
    [settings, state.kind],
  );

  const unlink = useCallback(async (): Promise<void> => {
    if (!floorId) return;
    setState({ kind: "busy", text: "Unlinking…" });
    const { unlinkFloorDriveAction } = await import("@/app/actions/floor-drive-actions");
    const result = await unlinkFloorDriveAction(walkthroughId, floorId).catch(unreachable);
    if (!result.ok) {
      setState({ kind: "error", text: result.reason });
      return;
    }
    markDirty(floorId, 0);
    setLinks((current) => (current ?? []).filter((candidate) => candidate.floorId !== floorId));
    setAuto(false);
    setState({ kind: "idle" });
  }, [floorId, markDirty, walkthroughId]);

  // Pressed after "Connect Microsoft…": sign in first, with the tab opened by
  // this very click (a tab opened later is blocked in Safari), then save.
  const saveBack = useCallback(async (): Promise<void> => {
    if (state.kind !== "error" || !state.connect) return run(false);
    if (running.current) return;
    await connectThen(() => run(false), openSignInTab("Microsoft"));
  }, [connectThen, run, state]);

  const dismiss = useCallback(() => {
    connectRound.current += 1;
    setAuto(false);
    setState({ kind: "idle" });
  }, []);

  return {
    link: link && pdf.canExport ? link : null,
    state,
    dirtySince,
    needsAttention: auto && (state.kind === "conflict" || state.kind === "error"),
    exportStatus: pdf.status,
    exportError: pdf.error,
    saveBack,
    afterSignIn: () => run(false),
    saveOver,
    saveCopy,
    setMinutes: (minutes: number) => settings({ syncMinutes: minutes }),
    setAutoOff,
    unlink,
    dismiss,
  };
}
