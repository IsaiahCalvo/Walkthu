"use client";

// ============================================================================
// Phase 03.5-04 (D-14) — shared image-upload handler used by popup + sidebar.
//
// Both call sites mount a TipTapEditor with the same `imageUploadHandler`
// signature. The handler:
//   1. Inserts an optimistic image with a `blob:` URL src so the user sees
//      the picture immediately.
//   2. Calls `uploadPinMediaForEditor` (which wraps the existing
//      `uploadPinMedia` flow + tacks on a signed-read URL fetch).
//   3. Walks the doc looking for the optimistic node by its blob: src and
//      swaps `src` to the signed-read URL.
//   4. Revokes the blob URL.
//
// The handler is created via the factory below so each editor instance gets
// its own closure over the right `editor` + `nodeId`. Per RESEARCH §B / Risk
// #3, this matches the Phase 03 optimistic-no-revalidate chassis.
//
// Diagnostic seams (`[image-resize:*]`) per D-19 / Plan 04; Plan 10 strips.
// ============================================================================

import type { Editor } from "@tiptap/react";
import { uploadPinMediaForEditor } from "@/lib/pin-media";

/**
 * Editor-bound image-upload handler. The TipTapEditor component invokes this
 * with its own internal `editor` instance — we receive (editor, files, pos)
 * so the popup + sidebar don't need to lift the editor out of TipTapEditor's
 * useEditor() to provide an upload flow. (RESEARCH-locked decision: keeping
 * useEditor inside TipTapEditor is correct; passing editor into the handler
 * sidesteps the lift.)
 */
export type ImageUploadHandler = (
  editor: Editor,
  files: File[],
  pos?: number,
) => Promise<void>;

export type CreateImageUploadHandlerArgs = {
  nodeId: string;
};

/**
 * Build the per-pin image upload handler. Returns a closure suitable for
 * passing to `<TipTapEditor imageUploadHandler={...} />`.
 *
 * The editor reference is provided per-invocation by TipTapEditor (toolbar
 * button click) or by FileHandler (paste/drop) — avoids the editor-lifecycle
 * race where useEditor() returns null on the first render.
 */
export function createImageUploadHandler(
  args: CreateImageUploadHandlerArgs,
): ImageUploadHandler {
  const { nodeId } = args;
  return async function handleImageFiles(
    editor: Editor,
    files: File[],
    pos?: number,
  ): Promise<void> {
    if (!editor || editor.isDestroyed) return;
    for (const file of files) {
      if (!file.type.startsWith("image/")) continue;
      const blobUrl = URL.createObjectURL(file);

      // 1. Optimistic insert — blob: URL src gives the user instant feedback.
      //    We pass widthPct: null so the image renders at natural size until
      //    the user resizes (drag handles or numeric input). The base
      //    Image setImage command accepts arbitrary attrs that we declared
      //    on ResizableImage, so widthPct lands on the node.
      if (pos !== undefined) {
        editor
          .chain()
          .focus(pos)
          .setImage({ src: blobUrl })
          .run();
      } else {
        editor.chain().focus().setImage({ src: blobUrl }).run();
      }
      if (typeof window !== "undefined") {
        console.log("[image-resize:optimistic-insert]", {
          blobUrlPrefix: blobUrl.slice(0, 50),
          pos: pos ?? null,
        });
      }

      // 2. Upload + signed-read URL.
      try {
        const result = await uploadPinMediaForEditor({ nodeId, file });
        if (!result.ok) {
          if (typeof window !== "undefined") {
            console.warn("[image-resize:swap-failed]", {
              reason: result.reason,
              code: result.code,
            });
          }
          // Leave the blob: src in place — the user still sees the image.
          // A future edit/save cycle won't persist a working URL, but that's
          // the same failure mode as a network error in Phase 03's media
          // carousel. Swap-failed is a known caveat tracked under
          // [image-resize:swap-failed]; further hardening (auto-retry,
          // toast) is deferred.
          continue;
        }

        // 3. Walk the doc, find the image node with src === blobUrl, swap.
        editor.state.doc.descendants((node, p) => {
          if (node.type.name === "image" && node.attrs.src === blobUrl) {
            editor
              .chain()
              .setNodeSelection(p)
              .updateAttributes("image", { src: result.signedReadUrl })
              .run();
            return false;
          }
          return true;
        });

        if (typeof window !== "undefined") {
          console.log("[image-resize:swap-success]", {
            signedReadUrlPrefix: result.signedReadUrl.slice(0, 50),
            mediaAssetId: result.mediaAssetId,
          });
        }
      } catch (err) {
        if (typeof window !== "undefined") {
          console.warn("[image-resize:upload-error]", err);
        }
      } finally {
        URL.revokeObjectURL(blobUrl);
      }
    }
  };
}
