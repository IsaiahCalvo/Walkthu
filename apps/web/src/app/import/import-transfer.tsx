"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BUTTON, PAGE_COUNT, PAGE_TITLE } from "@/components/upload/home/home-control-classes";
import { SUITE_UUID } from "@/lib/suite/suite-transfer";

/** `leftOut`: one sentence when part of the job couldn't come along. */
type Imported = { id: string; leftOut?: string };

const inFlight = new Map<string, Promise<Imported>>();

function startImport(projectId: string, sourceId: string, userId: string, fromPlot: boolean) {
  const key = `walkthru-import:${userId}:${projectId}:${fromPlot ? "plot:" : ""}${sourceId}`;
  const copy = inFlight.get(key);
  if (copy) return copy;
  const run = async (): Promise<Imported> => {
    // A transfer is immutable; a Plot job keeps the same id across new saves.
    if (!fromPlot) {
      try {
        const existing = sessionStorage.getItem(key);
        if (existing && SUITE_UUID.test(existing)) return { id: existing };
      } catch { /* Optional cache. */ }
    }
    const { importSuiteWalkthrough, importPlotWalkthrough } = await import("@/lib/suite/import-walkthrough");
    let leftOut: string | undefined;
    const hear = (sentence: string) => { leftOut = sentence; };
    if (fromPlot) {
      const id = await importPlotWalkthrough(projectId, sourceId, userId, hear);
      return { id, leftOut };
    }
    const id = await importSuiteWalkthrough(projectId, sourceId, userId, hear);
    try {
      sessionStorage.setItem(key, id);
    } catch { /* The import has already been saved. */ }
    return { id, leftOut };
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
  const [done, setDone] = useState<Imported | null>(null);
  const sourceId = transferId || plotJobId;
  const fromPlot = !transferId && Boolean(plotJobId);
  // A document sent on its own has no project in its link (KAL-1001).
  const valid = SUITE_UUID.test(sourceId) && (projectId ? SUITE_UUID.test(projectId) : !fromPlot);
  useEffect(() => {
    if (!valid) return;
    let active = true;
    startImport(projectId, sourceId, userId, fromPlot).then(
      (imported) => {
        if (!active) return;
        // The page moves on by itself, unless there is something to read first.
        if (imported.leftOut) setDone(imported);
        else router.replace(`/walkthroughs/${imported.id}`);
      },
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
      ) : done ? (
        <>
          <p role="status">{done.leftOut}</p>
          <Link href={`/walkthroughs/${done.id}`} className={BUTTON} data-state-control>Open document</Link>
        </>
      ) : error ? (
        <>
          <p role="alert" className="text-[var(--danger-text)]">{error}</p>
          <button type="button" className={BUTTON} onClick={() => {
            setError("");
            setAttempt((value) => value + 1);
          }}>Try again</button>
        </>
      ) : <p role="status" className={PAGE_COUNT}>Importing sheets and nodes…</p>}
    </main>
  );
}
