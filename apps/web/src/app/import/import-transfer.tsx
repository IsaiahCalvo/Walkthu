"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BUTTON, BUTTON_PRIMARY } from "@/components/upload/home/home-control-classes";
import { PLANS_HREF, isPlanLimit, planLimitWords, purchaseUiHidden } from "@/lib/purchase-ui";
import { BadJobFile } from "@/lib/suite/bad-job-file";
import { SUITE_UUID } from "@/lib/suite/suite-transfer";
import { failureReason } from "@/vendor/survey-home/failureWords.js";

/** `leftOut`: one sentence when part of the job couldn't come along. */
type Imported = { id: string; leftOut?: string };

const inFlight = new Map<string, Promise<Imported>>();

function startImport(projectId: string, sourceId: string, userId: string, fromPlot: boolean, onProgress: (words: string) => void) {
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
    const hear = (sentence: string) => { leftOut = leftOut ? `${leftOut} ${sentence}` : sentence; };
    if (fromPlot) {
      const id = await importPlotWalkthrough(projectId, sourceId, userId, hear, onProgress);
      return { id, leftOut };
    }
    const id = await importSuiteWalkthrough(projectId, sourceId, userId, hear, onProgress);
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
  const [plansOpen, setPlansOpen] = useState(false);
  const [failure, setFailure] = useState<{ words: string; hopeless: boolean } | null>(null);
  const [progress, setProgress] = useState("");
  const [done, setDone] = useState<Imported | null>(null);
  const sourceId = transferId || plotJobId;
  const fromPlot = !transferId && Boolean(plotJobId);
  // A document sent on its own has no project in its link (KAL-1001).
  const valid = SUITE_UUID.test(sourceId) && (projectId ? SUITE_UUID.test(projectId) : !fromPlot);
  useEffect(() => {
    if (!valid) return;
    let active = true;
    startImport(projectId, sourceId, userId, fromPlot, setProgress).then(
      (imported) => {
        if (!active) return;
        // The page moves on by itself, unless there is something to read first.
        if (imported.leftOut) setDone(imported);
        else router.replace(`/walkthroughs/${imported.id}`);
      },
      (error: unknown) => {
        if (active) setFailure({ words: planLimitWords(failureReason(error)), hopeless: error instanceof BadJobFile });
      },
    );
    return () => { active = false; };
  }, [attempt, fromPlot, projectId, router, sourceId, userId, valid]);

  const home = <Link href="/" className={BUTTON} data-state-control>Go to Home</Link>;
  if (!valid) {
    // A bad link has nothing to retry: offer the way back (#965).
    return <ImportPage title="This import link is invalid" words="Send the document again from the app it came from." alert>{home}</ImportPage>;
  }
  if (done) {
    return (
      <ImportPage title="Document imported" words={done.leftOut ?? ""}>
        <Link href={`/walkthroughs/${done.id}`} className={BUTTON_PRIMARY} data-state-control>Open document</Link>
      </ImportPage>
    );
  }
  if (failure) {
    const limit = isPlanLimit(failure.words);
    return (
      <ImportPage title="Could not import the document" words={limit && plansOpen ? "Nothing was added yet. Once you have a plan, press Try again." : failure.words} alert>
        {home}
        {/* At the plan's limit, trying again never helps: the plans do. They
            open in a new tab, so this job is still here to try once one is on. */}
        {limit && !plansOpen ? purchaseUiHidden() ? null : (
          <Link href={PLANS_HREF} target="_blank" className={BUTTON_PRIMARY} data-state-control
            onClick={() => setPlansOpen(true)}>See plans</Link>
        ) : failure.hopeless ? null : (
          <button type="button" className={BUTTON_PRIMARY} onClick={() => {
            setFailure(null);
            setPlansOpen(false);
            setAttempt((value) => value + 1);
          }}>Try again</button>
        )}
      </ImportPage>
    );
  }
  return <ImportPage title="Importing document" words={`${progress || "Bringing in its pages and Nodes."} Keep this tab open.`} busy />;
}

/** The same middle-of-the-window message as a walk that will not open. */
function ImportPage({ title, words, alert = false, busy = false, children }: {
  title: string;
  words: string;
  alert?: boolean;
  busy?: boolean;
  children?: ReactNode;
}) {
  return (
    <main className="flex h-dvh items-center justify-center bg-[var(--bg-canvas)] px-6">
      <div role={alert ? "alert" : "status"} className="max-w-md text-center">
        {busy ? <span className="app-spinner mx-auto mb-3 block" aria-hidden /> : null}
        <h1 className="text-lg font-semibold text-[var(--text-primary)]">{title}</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">{words}</p>
        {children ? <div className="mt-4 flex items-center justify-center gap-2">{children}</div> : null}
      </div>
    </main>
  );
}
