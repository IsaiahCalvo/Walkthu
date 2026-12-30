"use client";

import { unreachableReason } from "@/lib/server-reach";
import { useCallback, useEffect, useRef, useState } from "react";
import type { NodeSheetLink, NodeSheetSyncResult } from "@/app/actions/node-sheet-actions";
import { addWalkthroughEventListener, dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { openSignInTab } from "@/lib/sign-in-tab";
import { useCloudFilesOn } from "@/lib/use-cloud-files";
import { useViewerActiveState } from "./viewer-active-state";

// The live Excel node list (flag `onedrive`). KAL-644 syncs it on a
// press. KAL-756 keeps it in step on its own while the walk is open, as
// Survey's Live sync does: a change to a Node syncs a little after the last
// one, and a change made in Excel is found by a light check about once a
// minute (the file's tag only; nothing is downloaded unless it changed).

export type NodeSheetState =
  | { kind: "idle" }
  | { kind: "busy"; text: string; connecting?: boolean }
  | { kind: "done"; lines: string[] }
  | { kind: "error"; text: string; connect?: boolean };

const unreachable = (): NodeSheetSyncResult => ({ ok: false, reason: unreachableReason() });
const TICK_MS = 5_000;
/** A Node change syncs once changes have stopped this long. */
export const PUSH_AFTER_MS = 20_000;
/** How often the workbook is checked for changes made in Excel. */
export const CHECK_EVERY_MS = 60_000;
/** After a timed sync fails for a reason that may pass, wait this long. */
const RETRY_AFTER_MS = 60_000;
// A failure only the person can fix: the timer stops and the menu says so.
const NEEDS_PERSON = new Set(["not_connected", "reconnect", "gone", "read_only", "unlinked"]);

const liveKey = (walkthroughId: string) => `walkthru:node-sheet-live:${walkthroughId}`;
function readLive(walkthroughId: string): boolean {
  try {
    return window.localStorage.getItem(liveKey(walkthroughId)) !== "off";
  } catch {
    return true;
  }
}
function keepLive(walkthroughId: string, live: boolean): void {
  try {
    if (live) window.localStorage.removeItem(liveKey(walkthroughId));
    else window.localStorage.setItem(liveKey(walkthroughId), "off");
  } catch {
    // A private window: this session still knows.
  }
}

export function syncSummaryLines(result: Extract<NodeSheetSyncResult, { ok: true }>, made: boolean): string[] {
  if (made) return ["Workbook linked. Edits to Node, Category, Location and Notes sync back to Walkthru."];
  const lines = [
    result.broughtIn === 0
      ? "Synced. Nothing new came in from Excel."
      : `Synced. ${result.broughtIn} ${result.broughtIn === 1 ? "change" : "changes"} came in from Excel.`,
  ];
  if (result.idColumnMissing) lines.push("The hidden Walkthru id column is gone from the workbook, so nothing came in. Walkthru wrote the list again and kept yours on the sheet Nodes (old).");
  for (const clash of result.clashes.slice(0, 5)) {
    lines.push(`${clash.node}: ${clash.field} changed in both. Walkthru's kept.`);
  }
  if (result.clashes.length > 5) lines.push(`${result.clashes.length - 5} more changed in both. Walkthru's kept.`);
  if (result.more) lines.push(`${result.more} more ${result.more === 1 ? "change is" : "changes are"} still in Excel. Sync again to bring ${result.more === 1 ? "it" : "them"} in.`);
  for (const no of result.refused.slice(0, 5)) lines.push(`${no.node}: ${no.field} not saved. ${no.reason}`);
  if (result.keptRows) {
    const one = result.keptRows === 1;
    lines.push(`${result.keptRows} ${one ? "row" : "rows"} typed in Excel ${one ? "has" : "have"} no node and ${one ? "stays" : "stay"} as typed.`);
  }
  return lines;
}

/** What a timed sync should do now: push Walkthru's changes, check Excel, or wait. */
export function nextNodeSheetStep({
  now,
  dirtyAt,
  lastCheckAt,
  retryAt = 0,
}: {
  now: number;
  dirtyAt: number;
  lastCheckAt: number;
  retryAt?: number;
}): "push" | "check" | null {
  if (now < retryAt) return null;
  if (dirtyAt && now - dirtyAt >= PUSH_AFTER_MS) return "push";
  if (!dirtyAt && now - lastCheckAt >= CHECK_EVERY_MS) return "check";
  return null;
}

export type NodeSheetSync = {
  /** undefined: the item is left out (flag off, or the database can't keep a link). */
  link: NodeSheetLink | null | undefined;
  state: NodeSheetState;
  live: boolean;
  /** A sync on its own stopped and wants the person: a dot on the menu button. */
  needsAttention: boolean;
  run: (make: boolean) => Promise<void>;
  /** The same sync once Microsoft is connected (a code was typed). */
  afterSignIn: (make: boolean) => Promise<void>;
  /** Stop waiting for the Microsoft page. */
  cancelSignIn: () => void;
  stop: () => Promise<void>;
  chooseDestination: (destination: { name: string; folder: string }) => Promise<{ name: string; webUrl: string | null } | { error: string; code?: string }>;
  setLive: (live: boolean) => void;
};

export function useNodeSheetSync({ walkthroughId, enabled }: { walkthroughId: string; enabled: boolean }): NodeSheetSync {
  const on = useCloudFilesOn() && enabled;
  const activeViewer = useViewerActiveState();
  const ownsViewer = activeViewer.isActive && activeViewer.walkthroughId === walkthroughId;
  const [link, setLink] = useState<NodeSheetLink | null | undefined>(undefined);
  const [state, setState] = useState<NodeSheetState>({ kind: "idle" });
  const [live, setLiveState] = useState(() => (typeof window === "undefined" ? true : readLive(walkthroughId)));
  const [auto, setAuto] = useState(false);
  const timing = useRef({ dirtyAt: 0, lastCheckAt: 0, retryAt: 0 });
  const running = useRef(false);
  const connectRound = useRef(0);

  useEffect(() => {
    if (!on) return;
    let cancelled = false;
    void import("@/app/actions/node-sheet-actions")
      .then(({ nodeSheetStatusAction }) => nodeSheetStatusAction(walkthroughId))
      .then((status) => {
        if (cancelled) return;
        setLink(status.ready ? status.link : undefined);
        // Sync once soon after opening, to catch what changed while it was shut.
        timing.current.lastCheckAt = 0;
      })
      .catch(() => {
        if (!cancelled) setLink(undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [on, walkthroughId]);

  const run = useCallback(
    async (make: boolean, timed = false, signIn = false): Promise<void> => {
      if (running.current) return;
      running.current = true;
      const startedAt = Date.now();
      // Pressed after "connect": the tab opens in this very click (Safari
      // blocks one opened later), and the sign-in comes before the sync.
      const tab = signIn ? openSignInTab("Microsoft") : undefined;
      try {
        const connect = async (): Promise<boolean> => {
          const mine = (connectRound.current += 1);
          setState({ kind: "busy", text: "Say yes on the Microsoft page in the new tab. Walkthru finishes on its own.", connecting: true });
          const [{ createClient }, drive] = await Promise.all([import("@/utils/supabase/client"), import("@/lib/microsoft-drive")]);
          const connected = await drive.connectMicrosoft(createClient(), { tab, cancelled: () => connectRound.current !== mine });
          if (connectRound.current !== mine) return false;
          if (!connected.ok) setState({ kind: "error", text: connected.error, connect: true });
          return connected.ok;
        };
        if (signIn && !(await connect())) return;
        if (!timed) setState({ kind: "busy", text: make ? "Making the workbook…" : "Syncing with Excel…" });
        const actions = await import("@/app/actions/node-sheet-actions");
        const sync = () => actions.syncNodeSheetAction(walkthroughId).catch(unreachable);
        const once = async (): Promise<NodeSheetSyncResult> => {
          if (make) return actions.linkNodeSheetAction(walkthroughId).catch(unreachable);
          let result = await sync();
          let broughtIn = 0;
          // Many Excel changes come in over several requests. One that saves
          // nothing ends it, so a change Walkthru can't save never loops.
          while (result.ok && result.more && result.broughtIn > 0) {
            broughtIn += result.broughtIn;
            result = await sync();
          }
          return result.ok ? { ...result, broughtIn: result.broughtIn + broughtIn } : result;
        };
        let result = await once();
        if (!result.ok && !timed && (result.code === "not_connected" || result.code === "reconnect") && !signIn) {
          if (!(await connect())) return;
          setState({ kind: "busy", text: make ? "Making the workbook…" : "Syncing with Excel…" });
          result = await once();
        }
        if (!result.ok) {
          if (timed && !NEEDS_PERSON.has(result.code ?? "")) {
            // No signal, Microsoft busy, or someone saved mid-sync: try again soon.
            timing.current.retryAt = Date.now() + RETRY_AFTER_MS;
            return;
          }
          setAuto(timed);
          const needsSignIn = result.code === "not_connected" || result.code === "reconnect";
          setState({ kind: "error", text: timed && needsSignIn ? "Connect Microsoft to keep the node list in step with Excel." : result.reason, connect: needsSignIn });
          return;
        }
        setLink(result.link);
        timing.current.lastCheckAt = Date.now();
        // A Node changed while this sync ran waits for the next one.
        if (timing.current.dirtyAt <= startedAt) timing.current.dirtyAt = 0;
        setAuto(false);
        // What came in from Excel shows in the open walk now, not on the next load.
        if (result.broughtIn > 0) dispatchWalkthroughEvent("walkthrough.content.reload", { walkthroughId });
        const lines = syncSummaryLines(result, make);
        const worthSaying = !timed || result.broughtIn > 0 || result.clashes.length > 0 || result.refused.length > 0 || result.idColumnMissing;
        if (worthSaying) setState({ kind: "done", lines });
        else setState((current) => (current.kind === "error" ? { kind: "idle" } : current));
      } finally {
        running.current = false;
      }
    },
    [walkthroughId],
  );

  // A change to a Node on this walk starts the push timer.
  useEffect(() => {
    if (!on || !link || !ownsViewer) return;
    const mark = ({ detail }: { detail?: { walkthroughId?: string } }) => {
      if (detail?.walkthroughId && detail.walkthroughId !== walkthroughId) return;
      timing.current.dirtyAt = Date.now();
    };
    const stops = [
      addWalkthroughEventListener("walkthrough.node.created", mark),
      addWalkthroughEventListener("walkthrough.node.placed", mark),
      addWalkthroughEventListener("walkthrough.node.updated", mark),
      addWalkthroughEventListener("walkthrough.node.deleted", mark),
      addWalkthroughEventListener("walkthrough.notes.saved", mark),
    ];
    return () => stops.forEach((stop) => stop());
  }, [link, on, ownsViewer, walkthroughId]);

  // The timer: only on the open walk, with the tab in view, and never over a
  // question already waiting for the person. It reads `run` from a ref, so a
  // new `run` does not restart it.
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  }, [run]);
  const waiting = state.kind === "busy" || (state.kind === "error" && auto);
  useEffect(() => {
    if (!on || !link || !live || !ownsViewer || waiting) return;
    const tick = async () => {
      if (running.current || document.visibilityState !== "visible") return;
      const step = nextNodeSheetStep({ now: Date.now(), ...timing.current });
      if (step === "push") return runRef.current(false, true);
      if (step !== "check") return;
      timing.current.lastCheckAt = Date.now();
      const { nodeSheetChangedAction } = await import("@/app/actions/node-sheet-actions");
      const checked = await nodeSheetChangedAction(walkthroughId).catch(() => null);
      if (checked?.ok && checked.changed) await runRef.current(false, true);
      else if (checked && !checked.ok && NEEDS_PERSON.has(checked.code ?? "")) await runRef.current(false, true);
    };
    const timer = window.setInterval(() => void tick(), TICK_MS);
    return () => window.clearInterval(timer);
  }, [link, live, on, ownsViewer, waiting, walkthroughId]);

  const stop = useCallback(async (): Promise<void> => {
    setState({ kind: "busy", text: "Stopping…" });
    const { unlinkNodeSheetAction } = await import("@/app/actions/node-sheet-actions");
    const result = await unlinkNodeSheetAction(walkthroughId).catch(unreachable);
    if (!result.ok) {
      setState({ kind: "error", text: result.reason });
      return;
    }
    setLink(null);
    setAuto(false);
    timing.current.dirtyAt = 0;
    setState({ kind: "done", lines: ["Stopped syncing. The workbook stays in OneDrive."] });
  }, [walkthroughId]);

  const setLive = useCallback(
    (next: boolean) => {
      keepLive(walkthroughId, next);
      setLiveState(next);
      setAuto(false);
      if (next) timing.current.lastCheckAt = 0;
    },
    [walkthroughId],
  );

  async function chooseDestination(destination: { name: string; folder: string }) {
    if (running.current) return { error: "Wait for Excel sync to finish." };
    running.current = true;
    try {
      const { linkNodeSheetAction } = await import("@/app/actions/node-sheet-actions");
      const result = await linkNodeSheetAction(walkthroughId, destination);
      if (!result.ok) return { error: result.reason, code: result.code };
      setLink(result.link);
      setState({ kind: "done", lines: syncSummaryLines(result, true) });
      return result.link;
    } catch {
      return { error: "Could not create the live workbook." };
    } finally {
      running.current = false;
    }
  }

  return { chooseDestination,
    link: on ? link : undefined,
    state,
    live,
    needsAttention: auto && state.kind === "error",
    run: (make: boolean) => run(make, false, state.kind === "error" && Boolean(state.connect)),
    afterSignIn: (make: boolean) => run(make),
    cancelSignIn: () => {
      connectRound.current += 1;
      setState({ kind: "idle" });
    },
    stop,
    setLive,
  };
}
