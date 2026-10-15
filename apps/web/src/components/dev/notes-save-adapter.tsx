"use client";

import { createContext, useContext, type ReactNode } from "react";

export type DevelopmentNotesSaveAdapter = (
  key: string,
  content: string,
) => Promise<{ ok: boolean; reason?: string }>;

const NotesSaveAdapterContext = createContext<DevelopmentNotesSaveAdapter | null>(null);

export function NotesSaveAdapterProvider({
  save,
  children,
}: {
  save: DevelopmentNotesSaveAdapter;
  children: ReactNode;
}) {
  return (
    <NotesSaveAdapterContext.Provider value={process.env.NODE_ENV === "production" ? null : save}>
      {children}
    </NotesSaveAdapterContext.Provider>
  );
}

export function useDevelopmentNotesSaveAdapter(): DevelopmentNotesSaveAdapter | null {
  const adapter = useContext(NotesSaveAdapterContext);
  return process.env.NODE_ENV === "production" ? null : adapter;
}
