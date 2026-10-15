"use client";

import { createContext, useContext, type ReactNode } from "react";

type RecordingUrlResult = { ok: true; signedReadUrl: string } | { ok: false; reason: string };
export type DevelopmentRecordingUrlAdapter = (recordingId: string) => Promise<RecordingUrlResult>;
const Context = createContext<DevelopmentRecordingUrlAdapter | null>(null);

export function DevelopmentRecordingUrlProvider({ resolve, children }: {
  resolve: DevelopmentRecordingUrlAdapter; children: ReactNode;
}) {
  return <Context.Provider value={process.env.NODE_ENV === "production" ? null : resolve}>{children}</Context.Provider>;
}

export function useDevelopmentRecordingUrlAdapter() {
  const adapter = useContext(Context);
  return process.env.NODE_ENV === "production" ? null : adapter;
}
