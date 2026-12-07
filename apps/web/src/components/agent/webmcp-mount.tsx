"use client";

import { useEffect } from "react";

export function WebMcpMount() {
  useEffect(() => {
    if (!("modelContext" in navigator) && !("modelContext" in document)) return;
    const mount = new AbortController();
    let unregister: (() => void) | undefined;
    void import("@/lib/agent/webmcp").then(({ registerWebMcp }) => {
      if (!mount.signal.aborted) unregister = registerWebMcp();
    }).catch(() => {
      // Agent tooling is optional on the signed-in application shell.
    });
    return () => {
      mount.abort();
      unregister?.();
    };
  }, []);
  return null;
}
