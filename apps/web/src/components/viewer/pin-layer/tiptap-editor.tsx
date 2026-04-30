"use client";

import { useEffect, useMemo, useRef, type Dispatch } from "react";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import type { Extension } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import Placeholder from "@tiptap/extension-placeholder";
import Highlight from "@tiptap/extension-highlight";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import { TableKit } from "@tiptap/extension-table";
import FileHandler from "@tiptap/extension-file-handler";
import Youtube from "@tiptap/extension-youtube";
import { TipTapToolbar } from "./tiptap-toolbar";
import { CustomBulletList, CustomOrderedList } from "./tiptap-list-styles";
import { CustomTableCell, CustomTableHeader } from "./tiptap-table-styles";
import { ResizableImage } from "./tiptap-image-node";
import { DrawingCanvas } from "./tiptap-drawing-node";
import type { PinLayerAction, ToolbarLoadout } from "./pin-state";
import {
  TIPTAP_EDITOR_PROSE_CLASS,
  TIPTAP_EDITOR_COMPACT_MIN_H,
  TIPTAP_EDITOR_FULL_MIN_H,
  TIPTAP_EDITOR_FOCUS_UNDERLINE_CLASS,
} from "./tiptap-editor-styles";

// ---------------------------------------------------------------------------
// Phase 03.5-08 (D-12) — drawio extension gated dynamic import (spike-and-bail).
//
// Default OFF. The custom drawing canvas (`tiptap-drawing-node.tsx`, Plan 07)
// is the real shipping experience. Flag-on path is opt-in only and unverified
// at runtime: `@rcode-link/tiptap-drawio@1.0.21` declares peerDeps
// `@tiptap/core ^2.0.0-beta.220` while we ship 3.22.5 (RESEARCH §C / Pitfall
// 6 / A8). On any failure we fall back silently to the custom canvas — that
// graceful fallback is the deliverable, not the drawio surface working.
//
// `useEditor` is synchronous, so we resolve the extension at module scope via
// a try/catch require() instead of `await`-ing `loadDrawioExtension` (the
// async helper in `./tiptap-drawio-extension.ts`). This keeps the editor
// factory synchronous and avoids remounting after an async resolve. The
// trade-off: users must hard-reload after flipping the flag (Next bakes
// `NEXT_PUBLIC_*` env vars at build time anyway, so this is consistent).
//
// The two console statements below are INTENTIONAL — they use the `[drawio:*]`
// prefix which is OUTSIDE Plan 03.5-10's strip alternation
// (`pin|popup|diag|notes|tiptap|sidebar|draw|image-resize|toolbar|popup-icon`).
// They are the only runtime signal a user gets when flipping the flag; do
// NOT strip them.
// ---------------------------------------------------------------------------
let DrawioExt: Extension | null = null;
if (
  typeof process !== "undefined" &&
  process.env.NEXT_PUBLIC_ENABLE_DRAWIO === "1"
) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("@rcode-link/tiptap-drawio") as { default: Extension };
    DrawioExt = mod.default;
    // INTENTIONAL — see header comment. Distinct [drawio:*] prefix.
    console.log("[drawio:editor] loaded at module scope — flag-on path engaged");
  } catch (e) {
    // INTENTIONAL — see header comment. Distinct [drawio:*] prefix.
    console.warn(
      "[drawio:editor] failed at module scope, falling back to custom canvas (Plan 07)",
      e,
    );
  }
}

export type TipTapEditorDensity = "compact" | "full";

export type TipTapEditorProps = {
  /** TipTap JSON string from notes.text (D-32), or null for empty. */
  content: string | null;
  placeholder: string;
  density: TipTapEditorDensity;
  /** Receives the updated TipTap JSON string; debounce upstream before saving. */
  onChange: (json: string) => void;
  onFocus?: () => void;
  // Phase 03.5-03 (D-11) — toolbar loadout state. Optional so existing call sites
  // that don't yet pass the reducer surface (Plan 04+ may add new callers) keep
  // working: when omitted the toolbar falls back to "default" + no-op dispatch.
  /** Active toolbar loadout from pinReducer.toolbarLoadout. */
  toolbarLoadout?: ToolbarLoadout;
  /** Whether the loadout was user-locked (clicked Draw); auto-swap respects this. */
  toolbarLoadoutLockedByUser?: boolean;
  /** pinReducer dispatch — toolbar dispatches TOOLBAR_LOADOUT_SET / DONE through it. */
  dispatch?: Dispatch<PinLayerAction>;
  // Phase 03.5-04 (D-14) — image upload handler. When provided (popup +
  // sidebar paths, both have a nodeId for pin-media.ts), the editor
  // registers FileHandler for paste/drop and the toolbar exposes the image
  // button. When omitted (notes-drawer — walkthrough-scoped, no nodeId
  // per RESEARCH Risk #2), FileHandler is NOT registered and the toolbar
  // image button is HIDDEN (conditional render, not just disabled).
  /**
   * Optional handler that uploads files via pin-media.ts and inserts the
   * resulting image into the editor. The handler is responsible for the
   * full optimistic-blob → upload → swap-src flow. When undefined, the
   * editor permits no image insert (FileHandler unregistered, image
   * toolbar button hidden).
   *
   * The editor instance is supplied by TipTapEditor on invocation — this
   * avoids the lifecycle race where useEditor() returns null on the first
   * render. See tiptap-image-upload.ts for the canonical handler factory.
   */
  imageUploadHandler?: import("./tiptap-image-upload").ImageUploadHandler;
};

/**
 * SSR-safe TipTap rich-text editor wrapper.
 *
 * Critical: `immediatelyRender: false` is mandatory per RESEARCH.md Pitfall 1 to
 * avoid React 19 + Next 16 SSR hydration mismatches. This prop must never be removed.
 *
 * Content sync: when the `content` prop changes externally (e.g. popup ↔ sidebar
 * sharing the same node), a `useEffect` calls `editor.commands.setContent(...)` to
 * stay in sync (RESEARCH.md Pitfall 10 / T-03-07-01).
 */
export function TipTapEditor({
  content,
  placeholder,
  density,
  onChange,
  onFocus,
  toolbarLoadout,
  toolbarLoadoutLockedByUser,
  dispatch,
  imageUploadHandler,
}: TipTapEditorProps): React.ReactElement | null {
  const minHeightClass =
    density === "compact" ? TIPTAP_EDITOR_COMPACT_MIN_H : TIPTAP_EDITOR_FULL_MIN_H;

  // Plan 03-09: trace mount + initial-content. With immediatelyRender:false the
  // editor is null on the first render and resolves on a later commit, so we
  // log both the construction-time content and the editor-ready state below.
  if (typeof window !== "undefined") {
    console.log("[tiptap:render]", {
      density,
      hasContent: content !== null,
      contentLen: content?.length ?? 0,
    });
  }

  // Build extensions array once per mount so we can also log it (diagnostic seam).
  // `placeholder` is closed over via Placeholder.configure — if the prop changes
  // after mount, TipTap doesn't reconfigure live; that's fine for our call sites.
  const extensions = useMemo(
    () => [
      // Disable StarterKit's bundled bulletList + orderedList — replaced below by
      // CustomBulletList / CustomOrderedList which add the `listStyle` attribute (D-06/D-07).
      // All other StarterKit modules (including underline in 3.x) stay enabled.
      StarterKit.configure({ bulletList: false, orderedList: false }),
      CustomBulletList,
      CustomOrderedList,
      // D-05: include tableCell + tableHeader so vertical-align works inside cells.
      TextAlign.configure({ types: ["heading", "paragraph", "tableCell", "tableHeader"] }),
      Placeholder.configure({ placeholder }),
      // D-04 / D-16a — single-color <mark> for prose. Multicolor=false keeps the
      // schema simple; toolbar will pass a fixed yellow background via CSS.
      Highlight.configure({ multicolor: false }),
      // D-08 — interactive checklists. Nested-on by default per CONTEXT discretion.
      TaskList,
      TaskItem.configure({ nested: true }),
      // D-09 — TableKit bundles Table + TableRow + TableCell + TableHeader.
      // We disable the bundled cell/header so we can register `CustomTableCell`
      // / `CustomTableHeader` below — those add the `verticalAlign` attribute
      // (D-05; D-11 Table-loadout vertical-align buttons rely on it). `resizable`
      // exposes column-resize drag handles (CSS in tiptap-editor-styles.ts).
      TableKit.configure({ table: { resizable: true }, tableCell: false, tableHeader: false }),
      CustomTableCell,
      CustomTableHeader,
      // D-14 / D-15 — block-level images. Native ResizableNodeView corner
      // handles via `resize: { enabled: true }`; allowBase64:false guards
      // against Pitfall 3 (50–500 KB base64 blobs in DB on paste). The
      // React NodeView in tiptap-image-node.tsx provides the numeric
      // width % input + drag-derive-widthPct effect (single source of
      // truth — see NodeView source).
      ResizableImage.configure({
        inline: false,
        allowBase64: false,
        resize: {
          enabled: true,
          directions: ["top-left", "top-right", "bottom-left", "bottom-right"],
          minWidth: 60,
          minHeight: 60,
          alwaysPreserveAspectRatio: true,
        },
      }),
      // D-14 — paste/drop file ingest. Only register when a handler is
      // provided (popup + sidebar paths, where pin-media.ts has a nodeId).
      // When omitted (notes-drawer — walkthrough-scoped per RESEARCH Risk
      // #2), FileHandler is NOT registered, so paste/drop of images falls
      // through to the default ProseMirror behavior (which, with
      // allowBase64:false, drops them silently).
      ...(imageUploadHandler
        ? [
            FileHandler.configure({
              allowedMimeTypes: [
                "image/png",
                "image/jpeg",
                "image/webp",
                "image/heic",
                "image/gif",
              ],
              onPaste: (fhEditor, files) => {
                void imageUploadHandler(fhEditor as unknown as Editor, files);
              },
              onDrop: (fhEditor, files, pos) => {
                void imageUploadHandler(fhEditor as unknown as Editor, files, pos);
              },
            }),
          ]
        : []),
      // D-10 / Plan 03.5-05 — inline video via URL embed (YouTube only for v1).
      // Phase 5 will own audio/video file uploads in the editor; this extension
      // covers `youtu.be` / `watch?v=` / `embed/` / `shorts/` URL variants out of
      // the box. `inline:false` keeps placement block-level (consistent with
      // ResizableImage above). `nocookie:true` switches the iframe origin to
      // `youtube-nocookie.com` for a better privacy default. The toolbar opens a
      // small URL prompt that calls `editor.chain().setYoutubeVideo({ src })`.
      Youtube.configure({
        inline: false,
        controls: true,
        nocookie: true,
        allowFullscreen: true,
        width: 480,
        height: 270,
      }),
      // D-13 / Plan 03.5-07 — custom drawing canvas Node. Pen/highlighter/eraser
      // strokes persist as a raster bake-in to node.attrs.dataUrl (PNG) inside
      // the editor's JSON content blob. Tool controls live INSIDE the NodeView
      // card per RESEARCH A3 (per-NodeView local state); the toolbar's Draw
      // loadout is a Done-only return chrome (Plan 07 supersedes Plan 03's
      // placeholder controls — see PLAN-CHECK note 3).
      DrawingCanvas,
      // D-12 / Plan 03.5-08 — drawio extension (flag-gated, default OFF).
      // Spread is empty when DrawioExt is null (flag off, package missing, or
      // registration threw at module load). When non-null, the extension is
      // appended LAST so its commands/schema layer over the custom canvas
      // without disturbing the rest of the StarterKit + image + youtube
      // pipeline. See header comment for spike-and-bail rationale.
      ...(DrawioExt ? [DrawioExt] : []),
    ],
    [placeholder, imageUploadHandler],
  );

  // Diagnostic seam: log the full extension list per editor instantiation
  // (popup + sidebar + drawer all mount this component). Plan 10 strips.
  if (typeof window !== "undefined") {
    console.log("[tiptap:editor-init]", {
      density,
      extensions: extensions.map((e) => e.name ?? e.constructor?.name),
    });
  }

  const editor = useEditor({
    immediatelyRender: false,               // RESEARCH.md Pitfall 1 — SSR hydration safety
    extensions,
    content: content ? (JSON.parse(content) as object) : null,
    editorProps: {
      attributes: {
        class: `${TIPTAP_EDITOR_PROSE_CLASS} ${minHeightClass}`,
      },
    },
    onUpdate: ({ editor: e }) => {
      onChange(JSON.stringify(e.getJSON()));
    },
    onFocus: () => {
      onFocus?.();
    },
  });

  // Editor-ready log fires once when the deferred editor instance becomes available.
  const editorReadyLoggedRef = useRef(false);
  useEffect(() => {
    if (!editor || editorReadyLoggedRef.current) return;
    editorReadyLoggedRef.current = true;
    const current = JSON.stringify(editor.getJSON());
    console.log("[tiptap:ready]", {
      density,
      hasIncomingContent: content !== null,
      incomingContentLen: content?.length ?? 0,
      editorJsonLen: current.length,
      isDestroyed: editor.isDestroyed,
    });
  }, [editor, content, density]);

  // RESEARCH.md Pitfall 10 / T-03-07-01: sync external content changes (popup ↔ sidebar).
  // When the `content` prop changes (e.g. the user edited notes in the sidebar and the
  // popup's content prop is refreshed), update the editor without emitting onUpdate.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const current = JSON.stringify(editor.getJSON());
    if (current !== content) {
      console.log("[tiptap:setContent]", {
        density,
        currentLen: current.length,
        incomingLen: content?.length ?? 0,
        currentPreview: current.slice(0, 80),
        incomingPreview: content?.slice(0, 80) ?? null,
      });
      editor.commands.setContent(content ? (JSON.parse(content) as object) : null, { emitUpdate: false });
    }
    // Deliberately omit `editor` from deps — editor identity is stable for the component lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content]);

  if (!editor) return null;

  // 1-note experience: clicking anywhere in the wrapper (e.g. the empty space
  // below the last paragraph in the drawer) places the cursor at the end of
  // the document and starts editing. Without this, only clicks landing on the
  // contenteditable element focus the editor — clicks on the wrapper padding
  // do nothing, which feels broken in a tall drawer.
  function handleWrapperClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!editor || editor.isDestroyed) return;
    if (editor.isFocused) return;
    // Skip if the click landed inside the actual editor DOM — TipTap will
    // place the cursor at the click point. We only handle clicks OUTSIDE the
    // editor (toolbar, padding, empty space below content).
    const target = e.target as Element | null;
    if (target && target.closest("[contenteditable='true']")) return;
    if (target && target.closest("button")) return;
    editor.chain().focus("end").run();
  }

  // For "full" density (drawer / future per-pin sidebar) the wrapper fills its
  // parent so clicks below the text still land in the focusable area.
  const layoutClass =
    density === "full"
      ? "flex h-full flex-col cursor-text"
      : "";

  return (
    <div
      className={`${TIPTAP_EDITOR_FOCUS_UNDERLINE_CLASS} ${layoutClass}`.trim()}
      onClick={handleWrapperClick}
    >
      <TipTapToolbar
        editor={editor}
        density={density}
        // 03.5-03 D-11: thread the loadout reducer surface through. Each call site
        // (popup / pin-sidebar / notes-drawer) passes the reducer's snapshot + dispatch.
        // Defaults keep the toolbar functional without the loadout features for any
        // future call site that omits them.
        loadout={toolbarLoadout ?? "default"}
        loadoutLockedByUser={toolbarLoadoutLockedByUser ?? false}
        dispatch={dispatch}
        // 03.5-04 D-14: when a handler is provided, the toolbar renders the
        // image button + opens the file picker on click. When omitted (drawer),
        // the slot is HIDDEN (per RESEARCH Risk #2 / PLAN-CHECK note 4).
        imageUploadHandler={imageUploadHandler}
      />
      <EditorContent
        editor={editor}
        className={density === "full" ? "min-h-full flex-1" : undefined}
      />
    </div>
  );
}
