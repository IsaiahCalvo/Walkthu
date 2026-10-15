"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { registerBrowserTools } from "@/lib/agents/browser";

export function AgentToolsBridge({ authenticated }: { authenticated: boolean }) {
  const router = useRouter();
  useEffect(() => {
    // No polyfill or external script: unsupported browsers retain the ordinary UI.
    if (!authenticated || !document.modelContext) return;
    const controller = new AbortController();
    void registerBrowserTools(document.modelContext, controller.signal, (path) => router.push(path))
      .catch(() => controller.abort());
    return () => controller.abort();
  }, [authenticated, router]);
  return null;
}
