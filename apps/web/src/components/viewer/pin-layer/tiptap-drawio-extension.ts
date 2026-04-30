"use client";

/**
 * Phase 03.5-08 (D-12) — gated dynamic-import wrapper for `@rcode-link/tiptap-drawio`.
 *
 * The extension defaults OFF. The custom drawing canvas (Plan 03.5-07,
 * `tiptap-drawing-node.tsx`) is the real shipping experience. This file is a
 * spike-and-bail path: when `NEXT_PUBLIC_ENABLE_DRAWIO=1` is set AND the user
 * has manually installed `@rcode-link/tiptap-drawio@1.0.21`, we attempt a
 * dynamic import. If the import or registration throws (peerDep mismatch with
 * TipTap 3.x — see RESEARCH §C / Pitfall 6 / A8), we fall back to the custom
 * canvas. Per RESEARCH guidance: don't allocate verification cost on the
 * flag-on path; the graceful fallback is the deliverable.
 *
 * **Diagnostic logs in this file are INTENTIONAL.** They survive Plan 03.5-10's
 * strip pass (Plan 10 excludes this file by name). The `[drawio:*]` prefix is
 * also outside Plan 10's grep alternation (`pin|popup|diag|notes|tiptap|
 * sidebar|draw|image-resize|toolbar|popup-icon`), so it would survive the
 * pattern strip too — belt and suspenders. DO NOT strip these logs at phase
 * close: they are the only runtime signal a user gets when flipping the flag,
 * telling them whether the loader actually fired.
 *
 * Note: `@rcode-link/tiptap-drawio` is NOT installed by default. Users must
 * `npm install --workspace @walkthrough/web @rcode-link/tiptap-drawio@1.0.21`
 * before flipping the flag. README documents this.
 */

import type { Extension } from "@tiptap/core";

/**
 * Dynamic loader for the drawio extension.
 *
 * Returns the registered Extension on flag-on + successful import,
 * `null` on flag-off (default) or any failure (package missing, peer-dep
 * incompatibility, registration throw). Callers must treat `null` as
 * "fall through to custom canvas (Plan 03.5-07)".
 *
 * NOTE: The shipping editor (`tiptap-editor.tsx`) uses a synchronous
 * `require()`-based gate at module scope rather than `await`-ing this loader,
 * because `useEditor` is synchronous and we don't want to remount the editor
 * after an async resolve. This async helper is preserved for future use
 * (e.g. a Suspense-based async editor factory) and as the canonical reference
 * for the dynamic-import shape RESEARCH §C documents.
 */
export async function loadDrawioExtension(): Promise<Extension | null> {
  if (process.env.NEXT_PUBLIC_ENABLE_DRAWIO !== "1") {
    return null;
  }
  try {
    const mod = (await import(
      /* webpackIgnore: true */
      "@rcode-link/tiptap-drawio" as string
    )) as { default: Extension };
    const ext = mod.default;
    // INTENTIONAL — survives Plan 10 strip (file-level exclusion + distinct
    // [drawio:*] prefix). Tells the user the flag-on path engaged.
    console.log("[drawio:loader] dynamic import succeeded — flag-on path engaged");
    return ext;
  } catch (e) {
    // INTENTIONAL — survives Plan 10 strip. Tells the user why the flag-on
    // path silently fell back to the custom canvas (most likely cause: package
    // not installed; secondary: peer-dep mismatch with TipTap 3.x).
    console.warn(
      "[drawio:loader] failed to load, falling back to custom canvas (Plan 07)",
      e,
    );
    return null;
  }
}
