"use client";

import { useEffect, useState } from "react";
import { clearCrashReports, crashKindLabel, formatCrashReports, onCrashRecorded, readCrashReports } from "@/lib/crash-log";
import { SETTINGS_BUTTON_SM } from "./settings-row-primitives";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function when(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/**
 * Survey's Settings > Crash reports (CrashReportsPanel.jsx): the last 20
 * crashes on this device, newest first, with Copy and Clear. Unlike Survey's
 * words, these say that a copy is sent, because Walkthru sends one.
 */
export function CrashReportsSection() {
  const [records, setRecords] = useState(readCrashReports);
  const [note, setNote] = useState("");

  useEffect(() => onCrashRecorded(() => setRecords(readCrashReports())), []);
  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(""), 2500);
    return () => window.clearTimeout(timer);
  }, [note]);

  return (
    <section aria-labelledby="settings-crash-heading">
      <h3 id="settings-crash-heading" className="mb-4 text-[15px] font-bold [line-height:normal] tracking-[-0.02em] text-[var(--ink)]">
        Crash reports
      </h3>
      <p className="-mt-2 mb-4 text-[12.5px] leading-[1.5] text-[var(--text-3)]">
        When Walkthru crashes on this device, a short note is kept here (the last 20). While Send usage
        statistics is on in Privacy, we get a copy with no names, emails, file names or drawings.
      </p>
      {/* The status line stays mounted, so "Cleared." is still read out. */}
      <div className={`flex items-center gap-2 ${records.length || note ? "mb-3" : ""}`}>
        {records.length ? (
          <>
            <button
              type="button"
              className={SETTINGS_BUTTON_SM}
              onClick={async () =>
                setNote((await copyText(formatCrashReports(records))) ? "Copied." : "Could not copy. Select the text below instead.")
              }
            >
              Copy
            </button>
            <button
              type="button"
              className={SETTINGS_BUTTON_SM}
              onClick={() => {
                clearCrashReports();
                setNote("Cleared.");
              }}
            >
              Clear
            </button>
          </>
        ) : null}
        <span role="status" className="text-[12.5px] text-[var(--text-3)]">{note}</span>
      </div>
      {records.length === 0 ? (
        <p className="text-[12.5px] text-[var(--text-3)]">No crashes recorded on this device.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {[...records].reverse().map((one) => (
            <li key={one.id}>
              <details className="rounded-[6px] border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-2">
                <summary className="grid cursor-pointer grid-cols-[auto_auto_minmax(0,1fr)] items-baseline gap-2 text-[12.5px] text-[var(--ink)] phone:grid-cols-[auto_minmax(0,1fr)]">
                  <span className="whitespace-nowrap text-[var(--text-3)]">{when(one.at)}</span>
                  <span className="whitespace-nowrap text-[var(--text-3)]">
                    {crashKindLabel(one.kind)}
                    {one.count > 1 ? ` x${one.count}` : ""}
                  </span>
                  <span className="min-w-0 truncate phone:col-span-full phone:whitespace-normal">{one.message}</span>
                </summary>
                <pre className="mt-2 select-text whitespace-pre-wrap break-words text-[11.5px] leading-[1.45] text-[var(--text-2)]">
                  {formatCrashReports([one]).replace(/^#1 /, "")}
                </pre>
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
