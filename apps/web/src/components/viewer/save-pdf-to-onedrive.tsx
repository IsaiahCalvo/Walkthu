"use client";

import { useState } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import { MicrosoftCodeBox } from "@/components/upload/microsoft-code-box";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { usePdfExport } from "./use-pdf-export";

type State =
  | { kind: "idle" }
  | { kind: "busy"; text: string; connecting?: boolean }
  | { kind: "done"; name: string; webUrl: string | null }
  | { kind: "error"; text: string; connect?: boolean };

/**
 * Save PDF to OneDrive (Nightly flag `onedrive`): the same marked-up PDF as
 * Download PDF, saved in OneDrive › Walkthru with the Microsoft sign-in
 * Survey already holds. Connects Microsoft first if needed.
 */
export function SavePdfToOneDrive({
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
  const [state, setState] = useState<State>({ kind: "idle" });
  if (!on || !pdf.canExport) return null;

  async function save() {
    setState({ kind: "busy", text: "Making the PDF…" });
    const built = await pdf.exportActiveFloor("build");
    if (!built) {
      // The export shows its own error, or the page changed under it.
      setState({ kind: "idle" });
      return;
    }
    const bytes = new Uint8Array(await built.blob.arrayBuffer());
    const [{ createClient }, drive] = await Promise.all([import("@/utils/supabase/client"), import("@/lib/microsoft-drive")]);
    const client = createClient();
    setState({ kind: "busy", text: "Saving to OneDrive…" });
    let saved = await drive.saveToOneDrive(client, { name: built.fileName, bytes });
    if (drive.isDriveError(saved) && (saved.code === "not_connected" || saved.code === "reconnect")) {
      setState({ kind: "busy", text: "Say yes on the Microsoft page in the new tab. Walkthru finishes on its own.", connecting: true });
      const connected = await drive.connectMicrosoft(client);
      if (!connected.ok) {
        setState({ kind: "error", text: connected.error, connect: true });
        return;
      }
      setState({ kind: "busy", text: "Saving to OneDrive…" });
      saved = await drive.saveToOneDrive(client, { name: built.fileName, bytes });
    }
    if (drive.isDriveError(saved)) setState({ kind: "error", text: saved.error });
    else setState({ kind: "done", name: saved.name, webUrl: saved.webUrl });
  }

  const busy = state.kind === "busy";
  const exportError = state.kind === "idle" && pdf.status === "error" ? pdf.error : null;

  return (
    <div className="text-xs">
      <button
        type="button"
        role="menuitem"
        disabled={busy}
        aria-busy={busy}
        onClick={() => void save()}
        className="flex h-9 w-full items-center gap-2 rounded px-2 text-left text-[var(--text-secondary)] hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)] disabled:cursor-progress disabled:opacity-60"
      >
        <CloudIcon className="h-4 w-4 shrink-0" />
        Save PDF to OneDrive
      </button>
      {state.kind === "busy" ? <p className="px-2 pb-1 text-[var(--text-muted)]">{state.text}</p> : null}
      {state.kind === "error" || exportError ? (
        <p role="alert" className="px-2 pb-1 text-[var(--danger-text)]">
          {state.kind === "error" ? state.text : exportError}
        </p>
      ) : null}
      {/* While Connect waits it sees a typed code on its own; after it gave up, save again. */}
      {state.kind === "busy" && state.connecting ? <MicrosoftCodeBox onDone={() => undefined} /> : null}
      {state.kind === "error" && state.connect ? <MicrosoftCodeBox onDone={() => void save()} /> : null}
      {state.kind === "done" ? (
        <p className="px-2 pb-1 text-[var(--text-muted)]">
          Saved in OneDrive › Walkthru as{" "}
          {state.webUrl ? (
            <a href={state.webUrl} target="_blank" rel="noreferrer" className="break-all underline">
              {state.name}
            </a>
          ) : (
            <span className="break-all">{state.name}</span>
          )}
        </p>
      ) : null}
    </div>
  );
}

function CloudIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.5a4.25 4.25 0 0 1-.5 8.5H7Z" />
    </svg>
  );
}
