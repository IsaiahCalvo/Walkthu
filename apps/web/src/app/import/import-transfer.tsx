"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BUTTON, PAGE_COUNT, PAGE_TITLE } from "@/components/upload/home/home-control-classes";
import { SUITE_UUID } from "@/lib/suite/suite-transfer";

const inFlight = new Map<string, Promise<string>>();

function startImport(projectId: string, transferId: string, userId: string) {
  const key = `walkthru-import:${userId}:${projectId}:${transferId}`;
  const copy = inFlight.get(key);
  if (copy) return copy;
  const run = async () => {
    let existing: string | null = null;
    try {
      existing = sessionStorage.getItem(key);
    } catch { /* Optional cache. */ }
    if (existing && SUITE_UUID.test(existing)) return existing;
    const { importSuiteWalkthrough } = await import("@/lib/suite/import-walkthrough");
    const id = await importSuiteWalkthrough(projectId, transferId, userId);
    try {
      sessionStorage.setItem(key, id);
    } catch { /* The import has already been saved. */ }
    return id;
  };
  const promise = run().finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}

export function ImportTransfer({ projectId, transferId, userId }: {
  projectId: string;
  transferId: string;
  userId: string;
}) {
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const valid = SUITE_UUID.test(projectId) && SUITE_UUID.test(transferId);
  useEffect(() => {
    if (!valid) return;
    let active = true;
    startImport(projectId, transferId, userId).then(
      (id) => { if (active) router.replace(`/walkthroughs/${id}`); },
      (failure) => { if (active) setError(failure instanceof Error ? failure.message : "Could not import the walkthrough."); },
    );
    return () => { active = false; };
  }, [attempt, projectId, router, transferId, userId, valid]);

  return (
    <main className="mx-auto max-w-lg space-y-4 p-6">
      <h1 className={PAGE_TITLE}>Import walkthrough</h1>
      {!valid ? <p role="alert">This transfer link is invalid.</p> : error ? (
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
