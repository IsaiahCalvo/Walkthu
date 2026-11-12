"use client";

import { useEffect } from "react";
import { installBrowserCrashReporter } from "@/lib/browser-crash-report";
import { lazyBrowserSupabase } from "@/lib/lazy-browser-supabase";

// Sends uncaught browser errors to client_errors (scrubbed, no personal data).
export function CrashReporter() {
  useEffect(() => {
    try {
      return installBrowserCrashReporter(lazyBrowserSupabase);
    } catch {
      return undefined;
    }
  }, []);
  return null;
}
