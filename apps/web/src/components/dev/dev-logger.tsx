"use client";

import { useEffect, useRef, useState } from "react";
import { getViewerPerfSnapshot } from "../viewer/viewer-perf-telemetry";
import { MOTION_MS } from "@/lib/motion";
import { useExitPresence } from "../viewer/use-exit-presence";

// Plan 02-08 FIX 2 — Ctrl+Shift+L log capture.
//
// All patching of `console`, `window.fetch`, `XMLHttpRequest.prototype.send`,
// and the keydown listener happens INSIDE useEffect. Doing any of this at
// module top-level would (a) break SSR (`window` undefined) and (b) trigger
// the same React 19 hydration class of bug we fixed in Plan 02-07 FIX 1
// (server vs first-client paint disagreeing on the patched globals).

// Plan 02-09 FIX 2 — widen ConsoleEntry to tolerate the extra fields produced
// by `window.onerror` and `unhandledrejection` capture. Existing console-patch
// path still pushes `{ ts, level, args }`; new paths push richer records that
// share the same `ts` + `level` shape but carry source-specific extras.
type ConsoleEntry = {
  ts: string;
  level: "log" | "info" | "warn" | "error";
  args?: string[];
  source?: "console" | "window.onerror" | "unhandledrejection";
  message?: string;
  filename?: string;
  lineno?: number;
  colno?: number;
  stack?: string | null;
  reason?: { message: string; stack?: string } | string;
};

type NetworkEntry = {
  ts: string;
  method: string;
  url: string;
  status: number;
  statusText: string;
  duration_ms: number;
};

const CONSOLE_BUF_MAX = 500;
const NETWORK_BUF_MAX = 200;

type DevDiagnosticsWindow = Window & {
  __walkthroughEmbedPdfPerf?: unknown;
};

function safeStringify(value: unknown): string {
  try {
    if (typeof value === "string") return value;
    const seen = new WeakSet<object>();
    return JSON.stringify(value, (_key, val) => {
      if (typeof val === "object" && val !== null) {
        if (seen.has(val as object)) return "[Circular]";
        seen.add(val as object);
      }
      if (typeof val === "bigint") return val.toString();
      if (val instanceof Error) {
        return { name: val.name, message: val.message, stack: val.stack };
      }
      return val;
    });
  } catch {
    try {
      return String(value);
    } catch {
      return "[Unserializable]";
    }
  }
}

function pushBounded<T>(buf: T[], entry: T, max: number) {
  buf.push(entry);
  if (buf.length > max) buf.shift();
}

function collectDiagnostics() {
  return {
    embedPdfPerf: (window as DevDiagnosticsWindow).__walkthroughEmbedPdfPerf ?? null,
    viewerPerf: getViewerPerfSnapshot(),
  };
}

function downloadLogs(payload: unknown): string {
  const slug = new Date()
    .toISOString()
    .replace(/[:.]/g, "-")
    .replace(/Z$/, "");
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `walkthrough-logs-${slug}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  return anchor.download;
}

export default function DevLogger() {
  const consoleBuf = useRef<ConsoleEntry[]>([]);
  const networkBuf = useRef<NetworkEntry[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastDialogRef = useRef<HTMLDialogElement>(null);
  const lastLogSaveAt = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // ----- Patch console.* ----------------------------------------------
    const origConsole = {
      log: console.log,
      info: console.info,
      warn: console.warn,
      error: console.error,
    };

    const wrap = (level: ConsoleEntry["level"], original: (...args: unknown[]) => void) =>
      ((...args: unknown[]) => {
        try {
          pushBounded(
            consoleBuf.current,
            {
              ts: new Date().toISOString(),
              level,
              args: args.map(safeStringify),
            },
            CONSOLE_BUF_MAX,
          );
        } catch {
          // never let logging crash the app
        }
        original.apply(console, args);
      }) as typeof console.log;

    console.log = wrap("log", origConsole.log);
    console.info = wrap("info", origConsole.info);
    console.warn = wrap("warn", origConsole.warn);
    console.error = wrap("error", origConsole.error);

    // ----- Patch window.fetch -------------------------------------------
    const origFetch = window.fetch.bind(window);
    window.fetch = async (...args: Parameters<typeof fetch>) => {
      const start = performance.now();
      const ts = new Date().toISOString();
      const input = args[0];
      const init = args[1];
      let url = "";
      let method = "GET";
      try {
        if (typeof input === "string") {
          url = input;
        } else if (input instanceof URL) {
          url = input.toString();
        } else if (input instanceof Request) {
          url = input.url;
          method = input.method;
        }
        if (init?.method) method = init.method;
      } catch {
        // ignore
      }

      try {
        const res = await origFetch(...args);
        try {
          pushBounded(
            networkBuf.current,
            {
              ts,
              method,
              url,
              status: res.status,
              statusText: res.statusText,
              duration_ms: Math.round(performance.now() - start),
            },
            NETWORK_BUF_MAX,
          );
        } catch {
          // ignore
        }
        return res;
      } catch (err) {
        try {
          pushBounded(
            networkBuf.current,
            {
              ts,
              method,
              url,
              status: 0,
              statusText: err instanceof Error ? err.message : String(err),
              duration_ms: Math.round(performance.now() - start),
            },
            NETWORK_BUF_MAX,
          );
        } catch {
          // ignore
        }
        throw err;
      }
    };

    // ----- Patch XMLHttpRequest.open + send -----------------------------
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;

    type XhrMeta = { method: string; url: string; start: number; ts: string };
    const xhrMeta = new WeakMap<XMLHttpRequest, XhrMeta>();

    XMLHttpRequest.prototype.open = function patchedOpen(
      this: XMLHttpRequest,
      method: string,
      url: string | URL,
      ...rest: unknown[]
    ) {
      try {
        xhrMeta.set(this, {
          method: method ?? "GET",
          url: typeof url === "string" ? url : url.toString(),
          start: 0,
          ts: "",
        });
      } catch {
        // ignore
      }
      // @ts-expect-error — forwarding the original variadic open signature
      return origOpen.call(this, method, url, ...rest);
    };

    XMLHttpRequest.prototype.send = function patchedSend(
      this: XMLHttpRequest,
      body?: Document | XMLHttpRequestBodyInit | null,
    ) {
      const meta = xhrMeta.get(this);
      if (meta) {
        meta.start = performance.now();
        meta.ts = new Date().toISOString();
      }
      const onLoadEnd = () => {
        try {
          const m = xhrMeta.get(this);
          if (!m) return;
          pushBounded(
            networkBuf.current,
            {
              ts: m.ts,
              method: m.method,
              url: m.url,
              status: this.status,
              statusText: this.statusText,
              duration_ms: Math.round(performance.now() - m.start),
            },
            NETWORK_BUF_MAX,
          );
        } catch {
          // ignore
        }
      };
      this.addEventListener("loadend", onLoadEnd);
      return origSend.call(this, body ?? null);
    };

    // ----- Capture window.onerror + unhandledrejection ------------------
    // Plan 02-09 FIX 2 — Next 16's dev overlay surfaces "Error Type / Error
    // Message / Code Frame" via window.onerror + unhandledrejection (NOT via
    // console.error directly), so the existing console-patch never sees them.
    // Push our own structured records onto the same buffer so Ctrl+Shift+L
    // captures the full picture.
    const onErrorHandler = (event: ErrorEvent) => {
      try {
        pushBounded(
          consoleBuf.current,
          {
            ts: new Date().toISOString(),
            level: "error",
            source: "window.onerror",
            message: event.message,
            filename: event.filename,
            lineno: event.lineno,
            colno: event.colno,
            stack: event.error?.stack ?? null,
          },
          CONSOLE_BUF_MAX,
        );
      } catch {
        // never let logging crash the app
      }
    };
    const onRejectionHandler = (event: PromiseRejectionEvent) => {
      try {
        pushBounded(
          consoleBuf.current,
          {
            ts: new Date().toISOString(),
            level: "error",
            source: "unhandledrejection",
            reason:
              event.reason instanceof Error
                ? { message: event.reason.message, stack: event.reason.stack }
                : String(event.reason),
          },
          CONSOLE_BUF_MAX,
        );
      } catch {
        // never let logging crash the app
      }
    };
    window.addEventListener("error", onErrorHandler);
    window.addEventListener("unhandledrejection", onRejectionHandler);

    // ----- Keydown listener: Ctrl/Cmd+Shift+L ---------------------------
    const onLogHotkey = (e: KeyboardEvent) => {
      const isLogHotkey =
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        (e.key.toLowerCase() === "l" || e.code === "KeyL");
      if (!isLogHotkey) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const now = performance.now();
      if (now - lastLogSaveAt.current < 1000) return;
      lastLogSaveAt.current = now;
      void (async () => {
        try {
          const payload = {
            console: consoleBuf.current,
            network: networkBuf.current,
            diagnostics: collectDiagnostics(),
            userAgent: navigator.userAgent,
            href: location.href,
            capturedAt: new Date().toISOString(),
          };
          const res = await origFetch("/api/dev/save-logs", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-walkthrough-dev-route": "1",
            },
            body: JSON.stringify(payload),
          });
          if (!res.ok) {
            const body = await res.text().catch(() => "");
            origConsole.error.call(
              console,
              "[DevLogger] save failed",
              { status: res.status, body },
            );
            const file = downloadLogs(payload);
            setToast(`Logs downloaded -> ${file}`);
            if (toastTimer.current) clearTimeout(toastTimer.current);
            toastTimer.current = setTimeout(() => setToast(null), 2500);
            return;
          }
          const json = (await res.json().catch(() => null)) as
            | { ok: true; files: string[]; dir?: string }
            | null;
          if (json?.ok) {
            // Plan 02-09 FIX 3 — server now returns just the per-press slug
            // (e.g. "2026-04-27T15-22-09-417"), so prefix `/Logs/` here for
            // the user-facing toast. Old absolute-path responses still render
            // safely via the fallback.
            const slug = json.dir ?? "";
            const display = slug && !slug.includes("/")
              ? `/Logs/${slug}/`
              : (slug || "/Logs/");
            setToast(`Logs saved → ${display}`);
            if (toastTimer.current) clearTimeout(toastTimer.current);
            toastTimer.current = setTimeout(() => setToast(null), 2500);
          }
        } catch (err) {
          origConsole.error.call(console, "[DevLogger] save failed (throw)", err);
          try {
            const payload = {
              console: consoleBuf.current,
              network: networkBuf.current,
              diagnostics: collectDiagnostics(),
              userAgent: navigator.userAgent,
              href: location.href,
              capturedAt: new Date().toISOString(),
            };
            const file = downloadLogs(payload);
            setToast(`Logs downloaded -> ${file}`);
            if (toastTimer.current) clearTimeout(toastTimer.current);
            toastTimer.current = setTimeout(() => setToast(null), 2500);
          } catch (downloadErr) {
            origConsole.error.call(
              console,
              "[DevLogger] download failed",
              downloadErr,
            );
          }
        }
      })();
    };
    window.addEventListener("keydown", onLogHotkey, { capture: true });
    window.addEventListener("keyup", onLogHotkey, { capture: true });
    document.addEventListener("keydown", onLogHotkey, { capture: true });
    document.addEventListener("keyup", onLogHotkey, { capture: true });

    return () => {
      console.log = origConsole.log;
      console.info = origConsole.info;
      console.warn = origConsole.warn;
      console.error = origConsole.error;
      window.fetch = origFetch;
      XMLHttpRequest.prototype.open = origOpen;
      XMLHttpRequest.prototype.send = origSend;
      window.removeEventListener("keydown", onLogHotkey, { capture: true });
      window.removeEventListener("keyup", onLogHotkey, { capture: true });
      document.removeEventListener("keydown", onLogHotkey, { capture: true });
      document.removeEventListener("keyup", onLogHotkey, { capture: true });
      // Plan 02-09 FIX 2 — tear down the new global error listeners.
      window.removeEventListener("error", onErrorHandler);
      window.removeEventListener("unhandledrejection", onRejectionHandler);
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  // The toast rises in and, when its time is up, sinks and fades out on the
  // shared toast times before it closes (globals.css, [data-toast-motion]),
  // still showing its last words. Reduce motion makes both 0ms.
  const [toastShown, toastLeaving] = useExitPresence(toast !== null, MOTION_MS.toastExit);
  const lastToast = useRef<string | null>(null);
  if (toast !== null) lastToast.current = toast;
  useEffect(() => {
    const dialog = toastDialogRef.current;
    if (!dialog) return;
    if (toastShown) {
      if (!dialog.open) {
        try {
          dialog.show();
        } catch {
          // A normal fixed-position render still works if the browser refuses show().
        }
      }
      return;
    }
    if (dialog.open) dialog.close();
  }, [toastShown]);

  return (
    <dialog
      ref={toastDialogRef}
      data-testid="dev-logger-toast"
      data-toast-motion=""
      data-leaving={toastLeaving ? "" : undefined}
      aria-live="polite"
      style={{
        position: "fixed",
        right: 16,
        bottom: 16,
        left: "auto",
        top: "auto",
        margin: 0,
        zIndex: 99999,
        padding: "10px 14px",
        background: "rgba(17, 24, 39, 0.92)",
        color: "white",
        fontSize: 13,
        fontFamily:
          'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace',
        borderRadius: 6,
        border: "none",
        boxShadow: "0 6px 20px rgba(0,0,0,0.25)",
        pointerEvents: "none",
      }}
    >
      {toast ?? (toastLeaving ? lastToast.current : null)}
    </dialog>
  );
}
