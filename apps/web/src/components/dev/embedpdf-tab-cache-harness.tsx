"use client";

import { useState } from "react";
import {
  EmbedPdfPrototype,
  type EmbedPdfPrototypeProps,
} from "@/components/dev/embedpdf-prototype";

type Props = EmbedPdfPrototypeProps;

export function EmbedPdfTabCacheHarness(props: Props) {
  const [activeTab, setActiveTab] = useState<"viewer" | "notes">("viewer");

  return (
    <main className="flex h-screen min-h-0 flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="flex h-10 items-center gap-2 border-b border-[var(--border-1)] bg-[var(--bg-chrome)] px-3">
        <button
          data-testid="embedpdf-tab-viewer"
          className="h-7 rounded-[2px] border border-[var(--border-2)] px-3 text-xs"
          onClick={() => setActiveTab("viewer")}
        >
          PDF
        </button>
        <button
          data-testid="embedpdf-tab-notes"
          className="h-7 rounded-[2px] border border-[var(--border-2)] px-3 text-xs"
          onClick={() => setActiveTab("notes")}
        >
          Notes
        </button>
        <span data-testid="embedpdf-tab-active" className="text-xs text-[var(--text-muted)]">
          {activeTab}
        </span>
      </div>
      <section
        data-testid="embedpdf-tab-viewer-panel"
        className="min-h-0 flex-1"
        style={{ display: activeTab === "viewer" ? "block" : "none" }}
        aria-hidden={activeTab === "viewer" ? undefined : true}
      >
        <EmbedPdfPrototype {...props} />
      </section>
      <section
        data-testid="embedpdf-tab-notes-panel"
        className="min-h-0 flex-1 p-6 text-sm text-[var(--text-secondary)]"
        style={{ display: activeTab === "notes" ? "block" : "none" }}
        aria-hidden={activeTab === "notes" ? undefined : true}
      >
        Notes tab placeholder for cache preservation testing.
      </section>
    </main>
  );
}
