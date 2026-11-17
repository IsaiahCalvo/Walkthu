"use client";

import { useEffect, useState } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import type { FloorDriveFailure, FloorDriveLink } from "@/app/actions/floor-drive-actions";
import { MicrosoftCodeBox } from "@/components/upload/microsoft-code-box";
import { timeAgo } from "@/lib/time-ago";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { usePdfExport, type BuiltPdf } from "./use-pdf-export";

type State =
  | { kind: "idle" }
  | { kind: "busy"; text: string; connecting?: boolean }
  | { kind: "done"; text: string }
  | { kind: "conflict"; text: string; pdf: BuiltPdf }
  | { kind: "error"; text: string; connect?: boolean; gone?: boolean };

const UNREACHABLE: FloorDriveFailure = { ok: false, reason: "Couldn't reach the server." };

/**
 * Save back to OneDrive (Nightly flag `onedrive`, KAL-730): a floor whose
 * plan was opened from OneDrive writes the marked-up PDF back over that
 * file, as Survey does. If someone changed the file there since, it asks
 * first: save over it, or save a copy in OneDrive › Walkthru instead.
 */
export function SaveBackToOneDrive({
  walkthroughId,
  floors,
  activeFloorId,
  title,
}: {
  walkthroughId: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  title: string;
}) {
  const on = useWebFeatureOn("onedrive");
  const pdf = usePdfExport({ walkthroughId, floors, activeFloorId, title });
  const [links, setLinks] = useState<FloorDriveLink[] | null>(null);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!on) return;
    let cancelled = false;
    void import("@/app/actions/floor-drive-actions")
      .then(({ floorDriveStatusAction }) => floorDriveStatusAction(walkthroughId))
      .then((status) => {
        if (!cancelled) setLinks(status.ready ? status.links : null);
      })
      .catch(() => {
        if (!cancelled) setLinks(null);
      });
    return () => {
      cancelled = true;
    };
  }, [on, walkthroughId]);

  const link = links?.find((candidate) => candidate.floorId === activeFloorId) ?? null;
  if (!on || !pdf.canExport || !link || !activeFloorId) return null;
  const floorId = activeFloorId;

  function keep(next: FloorDriveLink) {
    setLinks((current) => (current ?? []).map((candidate) => (candidate.floorId === next.floorId ? next : candidate)));
  }

  async function connectThen(retry: () => Promise<void>): Promise<void> {
    setState({ kind: "busy", text: "Say yes on the Microsoft page in the new tab. Walkthru finishes on its own.", connecting: true });
    const [{ createClient }, drive] = await Promise.all([import("@/utils/supabase/client"), import("@/lib/microsoft-drive")]);
    const connected = await drive.connectMicrosoft(createClient());
    if (!connected.ok) {
      setState({ kind: "error", text: connected.error, connect: true });
      return;
    }
    await retry();
  }

  async function upload(built: BuiltPdf, force: boolean): Promise<void> {
    setState({ kind: "busy", text: "Saving back to OneDrive…" });
    const actions = await import("@/app/actions/floor-drive-actions");
    const opened = await actions.openFloorSaveBackAction(walkthroughId, floorId, { force }).catch(() => UNREACHABLE);
    if (!opened.ok) {
      if (opened.code === "not_connected" || opened.code === "reconnect") return connectThen(() => upload(built, force));
      if (opened.code === "conflict") {
        setState({ kind: "conflict", text: opened.reason, pdf: built });
        return;
      }
      setState({ kind: "error", text: opened.reason, gone: opened.code === "gone" });
      return;
    }
    const drive = await import("@/lib/microsoft-drive");
    const item = await drive.uploadInPieces(opened.uploadUrl, new Uint8Array(await built.blob.arrayBuffer()));
    if (drive.isDriveError(item)) {
      setState({ kind: "error", text: item.error });
      return;
    }
    const noted = await actions
      .floorSavedBackAction(walkthroughId, floorId, { eTag: item.eTag, cTag: item.cTag, name: item.name, webUrl: item.webUrl })
      .catch(() => UNREACHABLE);
    if (!noted.ok) {
      setState({ kind: "error", text: noted.reason });
      return;
    }
    keep(noted.link);
    setNow(Date.now());
    setState({ kind: "done", text: `Saved back to ${noted.link.name}.` });
  }

  async function saveBack() {
    setState({ kind: "busy", text: "Making the PDF…" });
    const built = await pdf.exportActiveFloor("build");
    if (!built) {
      // The export shows its own error, or the page changed under it.
      setState({ kind: "idle" });
      return;
    }
    await upload(built, false);
  }

  async function saveCopy(built: BuiltPdf): Promise<void> {
    setState({ kind: "busy", text: "Saving a copy to OneDrive…" });
    const [{ createClient }, drive] = await Promise.all([import("@/utils/supabase/client"), import("@/lib/microsoft-drive")]);
    const saved = await drive.saveToOneDrive(createClient(), {
      name: built.fileName,
      bytes: new Uint8Array(await built.blob.arrayBuffer()),
    });
    if (drive.isDriveError(saved)) {
      if (saved.code === "not_connected" || saved.code === "reconnect") return connectThen(() => saveCopy(built));
      setState({ kind: "error", text: saved.error });
      return;
    }
    setState({ kind: "done", text: `Saved a copy in OneDrive › Walkthru as ${saved.name}. ${link?.name ?? "The file"} stays as it is.` });
  }

  async function stop() {
    setState({ kind: "busy", text: "Stopping…" });
    const { unlinkFloorDriveAction } = await import("@/app/actions/floor-drive-actions");
    const result = await unlinkFloorDriveAction(walkthroughId, floorId).catch(() => UNREACHABLE);
    if (!result.ok) {
      setState({ kind: "error", text: result.reason });
      return;
    }
    setLinks((current) => (current ?? []).filter((candidate) => candidate.floorId !== floorId));
    setState({ kind: "idle" });
  }

  const busy = state.kind === "busy";
  const exportError = state.kind === "idle" && pdf.status === "error" ? pdf.error : null;
  const small =
    "shrink-0 rounded px-1 text-[var(--text-secondary)] hover:bg-[var(--state-hover)] hover:text-[var(--text-primary)] active:bg-[var(--state-pressed)] disabled:cursor-not-allowed disabled:opacity-60";

  return (
    <div className="text-xs">
      <button
        type="button"
        role="menuitem"
        disabled={busy}
        aria-busy={busy}
        onClick={() => void saveBack()}
        className="flex h-9 w-full items-center gap-2 rounded px-2 text-left text-[var(--text-secondary)] hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)] disabled:cursor-progress disabled:opacity-60"
      >
        <SaveBackIcon className="h-4 w-4 shrink-0" />
        Save back to OneDrive
      </button>
      {/* Two lines, as for the live Excel list: the menu is narrow. */}
      <div className="grid gap-0.5 px-2 pb-1 text-[var(--text-muted)]">
        {link.webUrl ? (
          <a href={link.webUrl} target="_blank" rel="noreferrer" className="min-w-0 truncate underline">
            {link.name}
          </a>
        ) : (
          <span className="min-w-0 truncate">{link.name}</span>
        )}
        <div className="flex items-center gap-2">
          <span className="min-w-0 truncate">
            {link.lastSavedAt ? `Saved back ${timeAgo(link.lastSavedAt, now)}` : "Not saved back yet"}
          </span>
          <button type="button" disabled={busy} onClick={() => void stop()} className={`ml-auto ${small}`}>
            Stop saving back
          </button>
        </div>
      </div>
      {state.kind === "busy" ? <p className="px-2 pb-1 text-[var(--text-muted)]">{state.text}</p> : null}
      {state.kind === "error" || exportError ? (
        <p role="alert" className="px-2 pb-1 text-[var(--danger-text)]">
          {state.kind === "error" ? state.text : exportError}
          {state.kind === "error" && state.gone ? " Stop saving back, or save a new copy with Save PDF to OneDrive." : null}
        </p>
      ) : null}
      {state.kind === "conflict" ? (
        <div role="alert" className="grid gap-1 px-2 pb-1">
          <p className="text-[var(--warn)]">{state.text}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void upload(state.pdf, true)} className={small}>
              Save over it
            </button>
            <button type="button" onClick={() => void saveCopy(state.pdf)} className={small}>
              Save a copy
            </button>
            <button type="button" onClick={() => setState({ kind: "idle" })} className={small}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {/* While Connect waits it sees a typed code on its own; after it gave up, start again. */}
      {state.kind === "busy" && state.connecting ? <MicrosoftCodeBox onDone={() => undefined} /> : null}
      {state.kind === "error" && state.connect ? <MicrosoftCodeBox onDone={() => void saveBack()} /> : null}
      {state.kind === "done" ? <p className="px-2 pb-1 text-[var(--text-muted)]">{state.text}</p> : null}
    </div>
  );
}

function SaveBackIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.5a4.25 4.25 0 0 1-.5 8.5H7Z" />
      <path d="M12 16v-5M9.5 13.5 12 11l2.5 2.5" />
    </svg>
  );
}
