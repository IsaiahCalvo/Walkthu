"use client";

import { PairingDemo } from "./pairing-demo";
import { ReplayView } from "./replay-view";

export function TrackerLab() {
  return (
    <main className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-4 p-4">
        <header>
          <h1 className="text-lg font-semibold">Tracker lab</h1>
          <p className="text-sm text-[var(--text-muted)]">Nightly only. The worn tracker (WT-1) is not built yet; this runs on simulated walks.</p>
        </header>
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <ReplayView />
          <PairingDemo />
        </div>
      </div>
    </main>
  );
}
