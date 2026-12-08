"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BUTTON, PAGE_COUNT, PAGE_TITLE } from "@/components/upload/home/home-control-classes";
import { SUITE_UUID } from "@/lib/suite/suite-transfer";

const inFlight = new Map<string, Promise<string>>();

function startImport(projectId: string, sourceId: string, userId: string, fromPlot: boolean) {
  const key = `walkthru-import:${userId}:${projectId}:${fromPlot ? "plot:" : ""}${sourceId}`;
  const copy = inFlight.get(key);
  if (copy) return copy;
  const run = async () => {
    // A transfer is immutable; a Plot job keeps the same id across new saves.
    if (!fromPlot) {
      try {
        const existing = sessionStorage.getItem(key);
        if (existing && SUITE_UUID.test(existing)) return existing;
      } catch { /* Optional cache. */ }
    }
    const { importSuiteWalkthrough, importPlotWalkthrough } = await import("@/lib/suite/import-walkthrough");
    if (fromPlot) return importPlotWalkthrough(projectId, sourceId, userId);
    const id = await importSuiteWalkthrough(projectId, sourceId, userId);
    try {
      sessionStorage.setItem(key, id);
    } catch { /* The import has already been saved. */ }
    return id;
  };
  const promise = run().finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}

export function ImportTransfer({ projectId, transferId, plotJobId = "", userId }: {
  projectId: string;
  transferId: string;
  plotJobId?: string;
  userId: string;
}) {
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const sourceId = transferId || plotJobId;
  const fromPlot = !transferId && Boolean(plotJobId);
  const valid = SUITE_UUID.test(projectId) && SUITE_UUID.test(sourceId);
  useEffect(() => {
    if (!valid) return;
    let active = true;
    startImport(projectId, sourceId, userId, fromPlot).then(
      (id) => { if (active) router.replace(`/walkthroughs/${id}`); },
      (failure) => { if (active) setError(failure instanceof Error ? failure.message : "Could not import the document."); },
    );
    return () => { active = false; };
  }, [attempt, fromPlot, projectId, router, sourceId, userId, valid]);

  return (
    <main className="mx-auto max-w-lg space-y-4 p-6">
      <h1 className={PAGE_TITLE}>Import document</h1>
      {!valid ? (
        // A bad link has nothing to retry: offer the way back (#965).
        <>
          <p role="alert">This import link is invalid.</p>
          <Link href="/" className={BUTTON} data-state-control>Go to Home</Link>
        </>
      ) : error ? (
        <>
          <p role="alert" className="text-[var(--danger-text)]">{error}</p>
          <button type="button" className={BUTTON} onClick={() => {
            setError("");
            setAttempt((value) => value + 1);
          }}>Try again</button>
        </>
      ) : <p role="status" className={PAGE_COUNT}>{fromPlot ? "Importing Plot background plans…" : "Importing sheets and nodes…"}</p>}
    </main>
  );
}
