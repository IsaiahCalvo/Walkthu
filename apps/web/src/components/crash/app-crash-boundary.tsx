"use client";

import { Component, type ReactNode } from "react";
import { newCrashReportId } from "@walkthrough/shared";
import { buttonClass } from "@/components/dialog-look";
import { reportBrowserCrash } from "@/lib/browser-crash-report";
import { lazyBrowserSupabase } from "@/lib/lazy-browser-supabase";

type State = { code: string | null; copied: boolean };

/**
 * The screen for a crash that would otherwise leave a blank page (KAL-1003):
 * whose fault it is, what is safe, and the code the crash record carries, so
 * a person can send us the one thing that finds it. Same words as Survey's.
 */
export function CrashScreen({
  code,
  copied = false,
  onCopy,
  onReload,
}: {
  code: string | null;
  copied?: boolean;
  onCopy: () => void;
  onReload: () => void;
}) {
  return (
    <div className="grid h-full min-h-screen place-items-center overflow-auto bg-[var(--bg-canvas-deep)] p-4 text-[var(--text-primary)]">
      <div role="alert" className="flex w-full max-w-[380px] flex-col items-center gap-4 text-center">
        <h1 className="text-[18px] font-semibold leading-snug">Walkthru ran into a problem</h1>
        <p className="text-[13px] leading-normal text-[var(--text-secondary)]">
          This is our fault, not yours. Work you already saved is safe. Reload the page to carry on.
        </p>
        <button type="button" className={buttonClass("primary")} onClick={onReload}>
          Reload
        </button>
        {code ? (
          <div className="flex flex-wrap items-center justify-center gap-2 text-[12px] text-[var(--text-muted)]">
            <span>
              If it keeps happening, send us this code:{" "}
              <span data-crash-code="" className="select-all font-mono text-[var(--text-secondary)]">
                {code}
              </span>
            </span>
            <button type="button" className={`${buttonClass("ghost", "xs")} min-w-[84px]`} onClick={onCopy}>
              {copied ? "Copied" : "Copy code"}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export class AppCrashBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { code: null, copied: false };

  static getDerivedStateFromError(): State {
    return { code: newCrashReportId(), copied: false };
  }

  componentDidCatch(error: unknown) {
    try {
      reportBrowserCrash(lazyBrowserSupabase, "react", error, window, this.state.code ?? undefined);
    } catch {
      // Never let reporting break the fallback screen.
    }
  }

  copy = () => {
    void navigator.clipboard?.writeText(this.state.code ?? "").then(
      () => this.setState({ copied: true }),
      () => {
        // The code can still be picked by hand.
      },
    );
  };

  render() {
    if (!this.state.code) return this.props.children;
    return (
      <CrashScreen
        code={this.state.code}
        copied={this.state.copied}
        onCopy={this.copy}
        onReload={() => window.location.reload()}
      />
    );
  }
}
