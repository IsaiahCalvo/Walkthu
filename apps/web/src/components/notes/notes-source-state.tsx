"use client";

import { createContext, useContext, type ReactNode } from "react";

const NotesSourceReadyContext = createContext(true);

/** Initial viewer metadata deliberately omits Notes bodies. */
export function NotesSourceReadyProvider({ ready, children }: { ready: boolean; children: ReactNode }) {
  return <NotesSourceReadyContext.Provider value={ready}>{children}</NotesSourceReadyContext.Provider>;
}

export function useNotesSourceReady() {
  return useContext(NotesSourceReadyContext);
}
