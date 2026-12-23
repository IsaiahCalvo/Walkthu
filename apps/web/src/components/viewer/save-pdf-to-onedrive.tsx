"use client";

import { safeHttpsUrl } from "@/lib/safe-https-url";
import { useState } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import dynamic from "next/dynamic";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { usePdfExport } from "./use-pdf-export";

// Loaded on first use: it brings the Microsoft and database clients.
const OneDriveSaveDialog = dynamic(() => import("@/components/upload/onedrive-save-dialog").then((m) => m.OneDriveSaveDialog), { ssr: false });

type State =
  | { kind: "idle" }
  | { kind: "failed" }
  | { kind: "busy"; text: string }
  | { kind: "picking"; bytes: Uint8Array; name: string }
  | { kind: "done"; name: string; webUrl: string | null; place: string };

/**
 * Save PDF to OneDrive (flag `onedrive`): the same marked-up PDF as
 * Download PDF, saved to a folder you pick in OneDrive, SharePoint or Teams
 * (KAL-759; OneDrive › Walkthru the first time) with the Microsoft sign-in
 * Survey already holds.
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
    try {
      const built = await pdf.exportActiveFloor("build");
      if (!built) {
        // The export shows its own error, or the page changed under it.
        setState({ kind: "idle" });
        return;
      }
      setState({ kind: "picking", bytes: new Uint8Array(await built.blob.arrayBuffer()), name: built.fileName });
    } catch {
      setState({ kind: "failed" });
    }
  }

  const busy = state.kind === "busy";
  const exportError = state.kind === "failed"
    ? "Could not prepare the PDF. Try saving it again."
    : state.kind === "idle" && pdf.status === "error" ? pdf.error : null;
  const picking = state.kind === "picking";

  const savedUrl = state.kind === "done" ? safeHttpsUrl(state.webUrl) : null;

  return (
    <div className="text-xs">
      <button
        type="button"
        role="menuitem"
        disabled={busy || picking}
        aria-busy={busy}
        onClick={() => void save()}
        className="menu-row flex h-[var(--menu-item-h)] w-full items-center rounded-[4px] text-left text-[var(--ink)] disabled:cursor-progress disabled:opacity-60"
      >
        <CloudIcon className="h-4 w-4 shrink-0" />
        Save PDF to OneDrive / SharePoint
      </button>
      {state.kind === "busy" ? <p className="px-2.5 pb-1 text-[var(--text-muted)]">{state.text}</p> : null}
      {exportError ? (
        <p role="alert" className="px-2.5 pb-1 text-[var(--danger-text)]">
          {exportError}
        </p>
      ) : null}
      {picking ? (
        <OneDriveSaveDialog
          heading="Save PDF to OneDrive / SharePoint"
          defaultName={state.name}
          bytes={state.bytes}
          onSaved={(saved) => setState({ kind: "done", ...saved })}
          onClose={() => setState((current) => (current.kind === "picking" ? { kind: "idle" } : current))}
        />
      ) : null}
      {state.kind === "done" ? (
        <p className="px-2.5 pb-1 text-[var(--text-muted)]">
          Saved in {state.place} as{" "}
          {savedUrl ? (
            <a href={savedUrl} target="_blank" rel="noreferrer" className="break-all underline">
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
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.5a4.25 4.25 0 0 1-.5 8.5H7Z" />
    </svg>
  );
}
