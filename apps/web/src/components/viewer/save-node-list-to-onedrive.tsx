"use client";

import { safeHttpsUrl } from "@/lib/safe-https-url";
import { useState } from "react";
import { sendWorkFirst } from "@/lib/send-work-first";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import { fileNameFrom } from "./export-download";
import { XLSX_CONTENT_TYPE } from "@/lib/xlsx-content-type";
import dynamic from "next/dynamic";
import { useCloudFilesOn } from "@/lib/use-cloud-files";

// Loaded on first use: it brings the Microsoft and database clients.
const OneDriveSaveDialog = dynamic(() => import("@/components/upload/onedrive-save-dialog").then((m) => m.OneDriveSaveDialog), { ssr: false });

type State =
  | { kind: "idle" }
  | { kind: "busy"; text: string }
  | { kind: "picking"; bytes: Uint8Array; name: string }
  | { kind: "done"; name: string; webUrl: string | null; place: string }
  | { kind: "error"; text: string };

export function SaveNodeListToOneDrive({ walkthroughId }: { walkthroughId: string }) {
  const on = useCloudFilesOn();
  const [state, setState] = useState<State>({ kind: "idle" });
  if (!on) return null;

  async function save() {
    setState({ kind: "busy", text: "Making the node list…" });
    try {
      const notSent = await sendWorkFirst(walkthroughId);
      const response = await fetch(`/api/walkthroughs/${encodeURIComponent(walkthroughId)}/node-list?format=xlsx`);
      if (!response.ok || !response.headers.get("Content-Type")?.startsWith(XLSX_CONTENT_TYPE)) {
        throw new Error("Excel export failed");
      }
      const name = fileNameFrom(response.headers.get("Content-Disposition")) ?? "Node list.xlsx";
      if (notSent) showToast(notSent, "warn");
      setState({ kind: "picking", bytes: new Uint8Array(await response.arrayBuffer()), name });
    } catch {
      setState({ kind: "error", text: "Could not make the Excel file. Try again." });
    }
  }

  const savedUrl = state.kind === "done" ? safeHttpsUrl(state.webUrl) : null;

  return (
    <div className="text-xs">
      <button
        type="button"
        role="menuitem"
        disabled={state.kind === "busy" || state.kind === "picking"}
        onClick={() => void save()}
        className="menu-row flex h-[var(--menu-item-h)] w-full items-center rounded-[4px] text-left text-[var(--ink)] disabled:cursor-progress disabled:opacity-60"
      >
        <CloudIcon className="h-4 w-4 shrink-0" />
        Save Excel to OneDrive / SharePoint
      </button>
      {state.kind === "busy" ? <p className="px-2.5 pb-1 text-[var(--text-muted)]">{state.text}</p> : null}
      {state.kind === "error" ? (
        <p role="alert" className="px-2.5 pb-1 text-[var(--danger-text)]">
          {state.text}
        </p>
      ) : null}
      {state.kind === "picking" ? (
        <OneDriveSaveDialog
          heading="Save Excel to OneDrive / SharePoint"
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
            <a href={savedUrl} target="_blank" rel="noreferrer" className="underline">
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
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.5a4.25 4.25 0 0 1-.5 8.5H7Z" />
    </svg>
  );
}
