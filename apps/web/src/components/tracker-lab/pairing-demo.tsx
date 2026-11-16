"use client";

// Pairing and start/stop with a simulated tracker. The same TrackerPairing / TrackerSession code
// runs in the phone app with real Bluetooth; iPad Safari has no Web Bluetooth.
import { useEffect, useMemo, useState } from "react";
import { SimulatedTrackerTransport, TrackerPairing, TrackerSession, detectMotion, type PairingState } from "@walkthrough/shared";

function Bars({ rssi }: { rssi: number }) {
  const n = rssi > -55 ? 4 : rssi > -65 ? 3 : rssi > -75 ? 2 : 1;
  return (
    <span aria-label={`signal ${n} of 4`} className="inline-flex items-end gap-0.5">
      {[1, 2, 3, 4].map((i) => (
        <span key={i} className={`w-1 rounded-sm ${i <= n ? "bg-[var(--text-primary)]" : "bg-[var(--border-2)]"}`} style={{ height: 3 + i * 3 }} />
      ))}
    </span>
  );
}

export function PairingDemo() {
  const transport = useMemo(() => new SimulatedTrackerTransport(), []);
  const pairing = useMemo(() => new TrackerPairing(transport), [transport]);
  const [state, setState] = useState<PairingState>(pairing.state);
  const [session, setSession] = useState<TrackerSession | null>(null);
  const [snap, setSnap] = useState<{ state: string; samples: number; steps: number; battery: number | null }>({
    state: "connecting",
    samples: 0,
    steps: 0,
    battery: null,
  });
  useEffect(() => {
    const off = pairing.subscribe(setState);
    return () => {
      off();
      void pairing.cancel();
    };
  }, [pairing]);
  const pairedId = state.step === "paired" ? state.tracker.id : null;
  useEffect(() => {
    const conn = pairing.connection;
    if (!pairedId || !conn) return;
    const s = new TrackerSession(transport, pairedId);
    let live = true;
    const off = s.onChange(() =>
      setSnap({
        state: s.state,
        samples: s.log.imu.length,
        steps: detectMotion(s.log.imu).steps.length,
        battery: s.status?.batteryPct ?? null,
      }),
    );
    void s.connect(conn).then(() => {
      if (live) setSession(s);
    });
    return () => {
      live = false;
      off();
    };
  }, [pairedId, pairing, transport]);
  const card = "rounded-lg bg-[var(--bg-elev-2)] p-3";
  return (
    <section className="rounded-xl border border-[var(--border-2)] bg-[var(--bg-elev-1)] p-4" data-testid="pairing-demo">
      <h2 className="text-base font-semibold">Pair a tracker</h2>
      <p className="mt-1 text-xs text-[var(--text-muted)]">Simulated tracker. On the phone app the same steps use real Bluetooth.</p>
      <div className="mt-3 space-y-3">
        {state.step === "idle" ? (
          <div className={card}>
            <p className="text-sm">Switch the tracker on and hold it near this device.</p>
            <button type="button" className="mt-2 rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm text-white" onClick={() => pairing.startScan()}>
              Find my tracker
            </button>
          </div>
        ) : null}
        {state.step === "scanning" ? (
          <div className={card}>
            <p className="text-sm">Looking for trackers… the closest one is on top.</p>
            <ul className="mt-2 space-y-1.5">
              {state.found.map((t, i) => (
                <li key={t.id} className="flex items-center gap-3 rounded-md bg-[var(--bg-elev-1)] px-3 py-2">
                  <Bars rssi={t.rssi} />
                  <span className="text-sm font-medium">{t.name}</span>
                  <span className="text-xs text-[var(--text-muted)]">{t.batteryPct}% battery{i === 0 && t.rssi > -60 ? " · in your hand" : ""}</span>
                  <button type="button" className="ml-auto rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs text-white" onClick={() => void pairing.identify(t)}>
                    Use this one
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {state.step === "identifying" ? (
          <div className={card}>
            <p className="text-sm">
              Are the lights on <b>{state.tracker.name}</b> blinking?
            </p>
            <div className="mt-2 flex gap-2">
              <button type="button" className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm text-white" onClick={() => void pairing.confirm()}>
                Yes, pair it
              </button>
              <button type="button" className="rounded-md bg-[var(--bg-elev-1)] px-3 py-1.5 text-sm" onClick={() => void pairing.cancel().then(() => pairing.startScan())}>
                No, pick another
              </button>
            </div>
          </div>
        ) : null}
        {state.step === "pairing" ? <div className={card}>Pairing… your device may ask you to confirm.</div> : null}
        {state.step === "failed" ? (
          <div className={card}>
            <p className="text-sm">Couldn&apos;t pair: {state.reason}</p>
            <button type="button" className="mt-2 rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm text-white" onClick={() => pairing.startScan()}>
              Try again
            </button>
          </div>
        ) : null}
        {state.step === "paired" ? (
          <div className={card} data-testid="paired">
            <p className="text-sm">
              <b>{state.tracker.name}</b> is paired · battery {snap.battery ?? state.status?.batteryPct ?? "?"}%
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {snap.state === "tracking"
                ? `Tracking · ${snap.samples} motion samples · ${snap.steps} steps`
                : snap.state === "stopped"
                  ? `Stopped · ${snap.samples} motion samples saved with the walk`
                  : "Ready. It starts with the walk recording, or hold its button for 1.5 seconds."}
            </p>
            <div className="mt-2 flex gap-2">
              {session && snap.state === "tracking" ? (
                <button type="button" className="rounded-md bg-[var(--destructive)] px-3 py-1.5 text-sm text-white" onClick={() => void session.stop()}>
                  Stop tracking
                </button>
              ) : (
                <button type="button" className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm text-white" disabled={!session} onClick={() => void session?.start()}>
                  Start tracking
                </button>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
