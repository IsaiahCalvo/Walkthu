import * as documentArchiveActions from "@/app/actions/document-archive-actions";
import * as accountActions from "@/app/actions/account-actions";
import * as annotationActions from "@/app/actions/annotation-actions";
import * as annotationCommentActions from "@/app/actions/annotation-comment-actions";
import * as annotationLayerActions from "@/app/actions/annotation-layer-actions";
import * as audioActions from "@/app/actions/audio-actions";
import * as drawingRevisionActions from "@/app/actions/drawing-revision-actions";
import * as floorDriveActions from "@/app/actions/floor-drive-actions";
import * as guestLinkActions from "@/app/actions/guest-link-actions";
import * as importedPdfAnnotationActions from "@/app/actions/imported-pdf-annotation-actions";
import * as mediaActions from "@/app/actions/media-actions";
import * as meetingNoteActions from "@/app/actions/meeting-note-actions";
import * as multiDeviceRecordingActions from "@/app/actions/multi-device-recording-actions";
import * as nodeActions from "@/app/actions/node-actions";
import * as nodeSheetActions from "@/app/actions/node-sheet-actions";
import * as pageLocationActions from "@/app/actions/page-location-actions";
import * as pageOrderActions from "@/app/actions/page-order-actions";
import * as passwordActions from "@/app/actions/password-actions";
import * as recordingDeletionActions from "@/app/actions/recording-deletion-actions";
import * as shareActions from "@/app/actions/share-actions";
import * as templateActions from "@/app/actions/template-actions";
import * as templateArchiveActions from "@/app/actions/template-archive-actions";
import * as transcriptActions from "@/app/actions/transcript-actions";
import * as ttsActions from "@/app/actions/tts-actions";
import * as walkthroughDuplicateActions from "@/app/actions/walkthrough-duplicate-actions";
import * as walkthroughInviteActions from "@/app/actions/walkthrough-invite-actions";
import * as walkthroughLockActions from "@/app/actions/walkthrough-lock-actions";
import * as walkthroughManagementActions from "@/app/actions/walkthrough-management-actions";
import * as walkthroughUploadActions from "@/app/actions/walkthrough-upload-actions";
import * as authActions from "@/app/auth/actions";
import { isNotFoundSignal, isRedirectSignal } from "@/lib/web-runtime/navigation";

type ActionModule = Record<string, unknown>;

export const SERVER_ACTION_MODULES: Record<string, ActionModule> = {
  "app/actions/account-actions": accountActions,
  "app/actions/annotation-actions": annotationActions,
  "app/actions/annotation-comment-actions": annotationCommentActions,
  "app/actions/annotation-layer-actions": annotationLayerActions,
  "app/actions/audio-actions": audioActions,
  "app/actions/document-archive-actions": documentArchiveActions,
  "app/actions/drawing-revision-actions": drawingRevisionActions,
  "app/actions/floor-drive-actions": floorDriveActions,
  "app/actions/guest-link-actions": guestLinkActions,
  "app/actions/imported-pdf-annotation-actions": importedPdfAnnotationActions,
  "app/actions/media-actions": mediaActions,
  "app/actions/meeting-note-actions": meetingNoteActions,
  "app/actions/multi-device-recording-actions": multiDeviceRecordingActions,
  "app/actions/node-actions": nodeActions,
  "app/actions/node-sheet-actions": nodeSheetActions,
  "app/actions/page-location-actions": pageLocationActions,
  "app/actions/page-order-actions": pageOrderActions,
  "app/actions/password-actions": passwordActions,
  "app/actions/recording-deletion-actions": recordingDeletionActions,
  "app/actions/share-actions": shareActions,
  "app/actions/template-actions": templateActions,
  "app/actions/template-archive-actions": templateArchiveActions,
  "app/actions/transcript-actions": transcriptActions,
  "app/actions/tts-actions": ttsActions,
  "app/actions/walkthrough-duplicate-actions": walkthroughDuplicateActions,
  "app/actions/walkthrough-invite-actions": walkthroughInviteActions,
  "app/actions/walkthrough-lock-actions": walkthroughLockActions,
  "app/actions/walkthrough-management-actions": walkthroughManagementActions,
  "app/actions/walkthrough-upload-actions": walkthroughUploadActions,
  "app/auth/actions": authActions,
};

export async function handleServerActionRequest(
  request: Request,
  moduleId: string,
  exportName: string,
): Promise<Response> {
  if (request.method !== "POST") {
    return Response.json({ ok: false, error: "Method not allowed." }, { status: 405 });
  }

  const mod = SERVER_ACTION_MODULES[moduleId];
  if (!mod) {
    return Response.json(
      { ok: false, error: `Unknown action module: ${moduleId}` },
      { status: 404 },
    );
  }

  const fn = mod[exportName];
  if (typeof fn !== "function") {
    return Response.json(
      { ok: false, error: `Unknown action: ${moduleId}.${exportName}` },
      { status: 404 },
    );
  }

  let args: unknown[] = [];
  const contentType = request.headers.get("content-type") ?? "";
  if (
    contentType.includes("multipart/form-data") ||
    contentType.includes("application/x-www-form-urlencoded")
  ) {
    args = [await request.formData()];
  } else {
    const raw = await request.text();
    if (raw.trim()) {
      try {
        const parsed = JSON.parse(raw) as { args?: unknown[] };
        args = Array.isArray(parsed?.args) ? parsed.args : [];
      } catch {
        return Response.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
      }
    }
  }

  try {
    const result = await (fn as (...a: unknown[]) => Promise<unknown>)(...args);
    return Response.json({ ok: true, result: result ?? null });
  } catch (error) {
    if (isRedirectSignal(error)) {
      const url =
        "url" in error && typeof error.url === "string"
          ? error.url
          : String(error.digest ?? "").split(";")[2] || "/";
      return Response.json({ ok: true, __redirect: url });
    }
    if (isNotFoundSignal(error)) {
      return Response.json({ ok: false, error: "Not found." }, { status: 404 });
    }
    const message = error instanceof Error ? error.message : "Action failed.";
    console.error(`[action-rpc] ${moduleId}.${exportName} failed:`, error);
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
