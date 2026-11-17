"use client";

import { useState } from "react";
import { useWebFeatureOn } from "@/lib/use-web-feature";

type State = { kind: "idle" } | { kind: "busy" } | { kind: "error"; text: string };

/**
 * Send to Plot (KAL-616, Nightly flag `suite`): downloads the walk as a
 * `.kvjob` job file Plot opens. Each page goes as its own PDF; each node with
 * a Category goes as a device with its Tag, shared id and spot.
 */
export function SendToPlotMenuItem({ walkthroughId, title }: { walkthroughId: string; title: string }) {
  const on = useWebFeatureOn("suite");
  const [state, setState] = useState<State>({ kind: "idle" });
  if (!on) return null;

  async function send() {
    setState({ kind: "busy" });
    try {
      const response = await fetch(`/api/walkthroughs/${encodeURIComponent(walkthroughId)}/kvjob`, {
        cache: "no-store",
      });
      if (!response.ok) {
        const text = response.status === 401 ? "Sign in, then try again." : "We couldn't make the job file. Try again.";
        setState({ kind: "error", text });
        return;
      }
      const blob = await response.blob();
      saveBlob(blob, fileNameFrom(response.headers.get("content-disposition")) ?? `${title.trim() || "Walkthrough"}.kvjob`);
      setState({ kind: "idle" });
    } catch {
      setState({ kind: "error", text: "We couldn't reach Walkthru. Check your connection and try again." });
    }
  }

  const busy = state.kind === "busy";
  return (
    <div className="flex flex-col text-xs">
      <button
        type="button"
        role="menuitem"
        data-testid="send-to-plot"
        disabled={busy}
        aria-busy={busy}
        onClick={() => void send()}
        className="flex h-9 w-full items-center gap-2 rounded px-2 text-left text-[var(--text-secondary)] enabled:hover:bg-[var(--bg-elev-3)] enabled:hover:text-[var(--text-primary)] disabled:cursor-progress"
      >
        {busy ? <Spinner className="h-4 w-4 shrink-0" /> : <PlotIcon className="h-4 w-4 shrink-0" />}
        {busy ? "Making the job file…" : "Send to Plot (.kvjob)"}
      </button>
      {state.kind === "error" ? (
        <p role="alert" className="px-2 pb-1 text-[var(--danger-text)]">
          {state.text}
        </p>
      ) : null}
    </div>
  );
}

/** The name the server picked, from `filename*=UTF-8''…` or `filename="…"`. */
export function fileNameFrom(disposition: string | null): string | null {
  if (!disposition) return null;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded.trim());
    } catch {
      // Fall through to the plain name.
    }
  }
  return /filename="([^"]+)"/i.exec(disposition)?.[1] ?? null;
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // The browser has the file once the click has run.
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function PlotIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z" />
      <path d="M14 3v6h6" />
      <path d="M9 15h6M12 12v6" />
    </svg>
  );
}

function Spinner({ className }: { className?: string }) {
  return (
    <svg className={`${className ?? ""} animate-spin motion-reduce:animate-none`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
