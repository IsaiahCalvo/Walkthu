"use client";

import { createContext, useContext } from "react";
import type { TranscriptionReady } from "@/lib/transcription-ready";

// Defaults to ready so a screen without the provider (tests, standalone
// pages) keeps Transcribe as it was; the server sends the real answer.
const TranscriptionReadyContext = createContext<TranscriptionReady>({
  cloud: true,
  local: true,
});

export const TranscriptionReadyProvider = TranscriptionReadyContext.Provider;

export function useTranscriptionReady(): TranscriptionReady {
  return useContext(TranscriptionReadyContext);
}
