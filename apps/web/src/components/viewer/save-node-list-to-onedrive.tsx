"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useWebFeatureOn } from "@/lib/use-web-feature";

// Loaded on first use: it brings the Microsoft and database clients.
const OneDriveSaveDialog = dynamic(() => import("@/components/upload/onedrive-save-dialog").then((m) => m.OneDriveSaveDialog), { ssr: false });

type State =
  | { kind: "idle" }
  | { kind: "busy"; text: string }
  | { kind: "picking"; bytes: Uint8Array; name: string }
  | { kind: "done"; name: string; webUrl: string | null; place: string }
  | { kind: "error"; text: string };

/**
 * Save node list to OneDrive (Nightly flag `onedrive`): the same CSV as
 * Download node list, saved to a folder you pick in OneDrive, SharePoint or
 * Teams (KAL-759; OneDrive › Walkthru the first time) with the Microsoft
 * sign-in Survey already holds.
 */
export function SaveNodeListToOneDrive({ walkthroughId }: { walkthroughId: string }) {
  const on = useWebFeatureOn("onedrive");
  const [state, setState] = useState<State>({ kind: "idle" });
  if (!on) return null;

  async function save() {
    setState({ kind: "busy", text: "Making the node list…" });
    const response = await fetch(`/api/walkthroughs/${encodeURIComponent(walkthroughId)}/node-list`).catch(() => null);
    if (!response?.ok) {
      setState({ kind: "error", text: "Could not make the node list. Try again." });
      return;
    }
    const disposition = response.headers.get("Content-Disposition") || "";
    const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
    const name = (encoded ? decodeURIComponent(encoded) : "Node list.csv").replace(/[\\/:*?"<>|]/g, "-");
    setState({ kind: "picking", bytes: new Uint8Array(await response.arrayBuffer()), name });
  }

  return (
    <div className="text-xs">
      <button
        type="button"
        role="menuitem"
        disabled={state.kind === "busy" || state.kind === "picking"}
        onClick={() => void save()}
        className="flex h-9 w-full items-center gap-2 rounded px-2 text-left text-[var(--text-secondary)] hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)] disabled:cursor-progress disabled:opacity-60"
      >
        <CloudIcon className="h-4 w-4 shrink-0" />
        Save node list to OneDrive
      </button>
      {state.kind === "busy" ? <p className="px-2 pb-1 text-[var(--text-muted)]">{state.text}</p> : null}
      {state.kind === "error" ? (
        <p role="alert" className="px-2 pb-1 text-[var(--danger-text)]">
          {state.text}
        </p>
      ) : null}
      {state.kind === "picking" ? (
        <OneDriveSaveDialog
          heading="Save node list to OneDrive"
          defaultName={state.name}
          bytes={state.bytes}
          onSaved={(saved) => setState({ kind: "done", ...saved })}
          onClose={() => setState((current) => (current.kind === "picking" ? { kind: "idle" } : current))}
        />
      ) : null}
      {state.kind === "done" ? (
        <p className="px-2 pb-1 text-[var(--text-muted)]">
          Saved in {state.place} as{" "}
          {state.webUrl ? (
            <a href={state.webUrl} target="_blank" rel="noreferrer" className="underline">
              {state.name}
            </a>
          ) : (
            state.name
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
