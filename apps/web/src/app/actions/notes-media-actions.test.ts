import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createNotesMediaUploadAction, finalizeNotesMediaUploadAction, getNotesMediaReadUrlAction,
} from "./notes-media-actions";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(), createClient: vi.fn(), authorizeWalkthroughAction: vi.fn(),
  createPin: vi.fn(), createGlobal: vi.fn(), attach: vi.fn(), finalize: vi.fn(), validateRange: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/utils/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/walkthrough-action-access", () => ({ authorizeWalkthroughAction: mocks.authorizeWalkthroughAction }));
vi.mock("@/lib/uploaded-object-validation", () => ({ validateUploadedWalkthroughObjectRange: mocks.validateRange }));
vi.mock("@/app/actions/media-actions", () => ({
  createSignedUploadUrlForPinMediaAction: mocks.createPin,
  createSignedUploadUrlForWalkthroughMediaAction: mocks.createGlobal,
  attachMediaAction: mocks.attach, finalizeWalkthroughMediaAction: mocks.finalize,
}));

const WALK = "11111111-1111-4111-8111-111111111111";
const NODE = "22222222-2222-4222-8222-222222222222";
const USER = "33333333-3333-4333-8333-333333333333";
const MEDIA = "44444444-4444-4444-8444-444444444444";
const FOREIGN = "55555555-5555-4555-8555-555555555555";
const ref = `walkthru-media:${MEDIA}`;
const uploadUrl = "https://storage.example/upload?token=capability";
const signedReadUrl = "https://storage.example/read?token=capability";
const scope = { walkthroughId: WALK };
const photoInput = { scope, kind: "photo" as const, fileName: "floor photo.png", fileSize: 1024, fileType: "image/png" };

function database(nodeId: string | null = null, patch: Record<string, unknown> = {}) {
  const row = { id: MEDIA, owner_id: USER, walkthrough_id: WALK, node_id: nodeId, kind: "photo", deleted_at: null,
    storage_path: `${USER}/walkthroughs/${WALK}/${nodeId ? `nodes/${nodeId}/media` : "global-media"}/${MEDIA}.png`, ...patch };
  const sign = vi.fn().mockResolvedValue({ data: { signedUrl: signedReadUrl }, error: null });
  const from = vi.fn((table: string) => {
    const query = {
      select: vi.fn(() => query), eq: vi.fn(() => query), is: vi.fn(() => query),
      single: vi.fn().mockResolvedValue({ data: table === "nodes" ? { id: NODE, walkthrough_id: WALK, deleted_at: null } : row, error: null }),
    };
    return query;
  });
  return { from, storage: { from: vi.fn(() => ({ createSignedUrl: sign })) }, sign };
}

describe("Notes media server action contracts", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireUser.mockResolvedValue({ id: USER, accountPlan: "free" });
    mocks.authorizeWalkthroughAction.mockResolvedValue({ walkthroughId: WALK, actorId: USER, canWrite: true, canRead: true });
    mocks.createClient.mockResolvedValue(database());
    const upload = { ok: true, mediaAssetId: MEDIA, uploadUrl, storagePath: "private-path", createdDuringRecordingId: "private-recording" };
    mocks.createPin.mockResolvedValue(upload);
    mocks.createGlobal.mockResolvedValue(upload);
    mocks.attach.mockResolvedValue({ ok: true });
    mocks.finalize.mockResolvedValue({ ok: true });
    mocks.validateRange.mockResolvedValue({ ok: true, sizeBytes: 1024, mimeType: "image/png" });
  });

  it("uses general upload/quota boundary and returns only the upload capability and stable identity", async () => {
    expect(await createNotesMediaUploadAction(photoInput)).toEqual({ ok: true, mediaAssetId: MEDIA, ref, uploadUrl });
    expect(mocks.createGlobal).toHaveBeenCalledWith({ walkthroughId: WALK, kind: "photo", fileName: "floor photo.png", fileSize: 1024, fileType: "image/png" });
    expect(mocks.createPin).not.toHaveBeenCalled();
    expect(mocks.authorizeWalkthroughAction).toHaveBeenCalledWith(expect.objectContaining({ permission: "write", userId: USER, walkthroughId: WALK }));
  });

  it("supports general audio with normalized recorder MIME and a safe extension", async () => {
    expect(await createNotesMediaUploadAction({ ...photoInput, kind: "audio", fileName: "recording.webm", fileType: "audio/webm;codecs=opus" })).toMatchObject({ ok: true, ref });
    expect(mocks.createGlobal).toHaveBeenCalledWith(expect.objectContaining({ kind: "audio", fileName: "recording.webm", fileType: "audio/webm" }));
  });

  it("uses the pin upload boundary only after resolving the canonical scoped node", async () => {
    const db = database(NODE);
    mocks.createClient.mockResolvedValue(db);
    expect(await createNotesMediaUploadAction({ ...photoInput, scope: { walkthroughId: WALK, nodeId: NODE } })).toMatchObject({ ok: true });
    expect(db.from).toHaveBeenCalledWith("nodes");
    expect(mocks.createPin).toHaveBeenCalledWith({ nodeId: NODE, kind: "photo", fileName: "floor photo.png", fileSize: 1024, fileType: "image/png" });
    expect(mocks.createGlobal).not.toHaveBeenCalled();
  });

  it.each([
    { fileSize: 0 }, { fileSize: Number.NaN }, { fileSize: 1.5 }, { fileSize: 100 * 1024 * 1024 + 1 },
    { fileName: "../photo.png" }, { fileName: "a".repeat(256) }, { fileName: "\u0000\u001f" },
    { fileType: "image/svg+xml" }, { fileType: "text/html" }, { kind: "audio" as const, fileType: "video/mp4" },
  ])("rejects unsupported, unsafe or oversized input before invoking upload actions: %j", async (patch) => {
    expect(await createNotesMediaUploadAction({ ...photoInput, ...patch })).toMatchObject({ ok: false });
    expect(mocks.createPin).not.toHaveBeenCalled();
    expect(mocks.createGlobal).not.toHaveBeenCalled();
  });

  it.each([
    { kind: "photo" as const, fileType: "image/jpeg", fileName: "floor scan.bin", uploadName: "floor scan.jpg" },
    { kind: "photo" as const, fileType: "image/png", fileName: "floor scan", uploadName: "floor scan.png" },
    { kind: "video" as const, fileType: "video/webm", fileName: "clip.bin", uploadName: "clip.webm" },
    { kind: "video" as const, fileType: "video/mp4", fileName: "clip", uploadName: "clip.mp4" },
    { kind: "audio" as const, fileType: "audio/mp4", fileName: "site recording.bin", uploadName: "site recording.m4a" },
    { kind: "audio" as const, fileType: "audio/wav", fileName: "site recording", uploadName: "site recording.wav" },
    { kind: "photo" as const, fileType: "image/png", fileName: "floor\u0000 scan\u001f.jpeg", uploadName: "floor scan.png" },
  ])("delegates a canonical MIME suffix while retaining the same stable identity: $fileName → $uploadName", async ({ kind, fileType, fileName, uploadName }) => {
    const result = await createNotesMediaUploadAction({ ...photoInput, kind, fileType, fileName });
    expect(result).toEqual({ ok: true, mediaAssetId: MEDIA, ref, uploadUrl });
    expect(mocks.createGlobal).toHaveBeenCalledWith({ walkthroughId: WALK, kind, fileType, fileName: uploadName, fileSize: 1024 });
  });

  it("normalizes pin filenames before the existing uploader derives their storage suffix", async () => {
    mocks.createClient.mockResolvedValue(database(NODE));
    expect(await createNotesMediaUploadAction({ ...photoInput, scope: { walkthroughId: WALK, nodeId: NODE }, kind: "video", fileName: "pin clip.bin", fileType: "video/webm" })).toEqual({ ok: true, mediaAssetId: MEDIA, ref, uploadUrl });
    expect(mocks.createPin).toHaveBeenCalledWith({ nodeId: NODE, kind: "video", fileName: "pin clip.webm", fileSize: 1024, fileType: "video/webm" });
  });

  it("bounds extensionless normalized names including the canonical suffix", async () => {
    expect(await createNotesMediaUploadAction({ ...photoInput, fileName: "a".repeat(255) })).toMatchObject({ ok: true, mediaAssetId: MEDIA, ref });
    expect(mocks.createGlobal.mock.calls[0][0].fileName).toBe(`${"a".repeat(251)}.png`);
  });

  it("retains a safe quota failure while withholding arbitrary backend details", async () => {
    const quotaReason = "This upload would exceed the 2 GB storage limit for your plan.";
    mocks.createGlobal.mockResolvedValue({ ok: false, reason: quotaReason });
    expect(await createNotesMediaUploadAction(photoInput)).toEqual({ ok: false, reason: quotaReason });
    mocks.createGlobal.mockResolvedValue({ ok: false, reason: `private object ${USER}/path` });
    expect(await createNotesMediaUploadAction(photoInput)).toEqual({ ok: false, reason: "Could not prepare Notes media." });
  });

  it("denies signed-out requests before any media operation", async () => {
    mocks.requireUser.mockRejectedValue(new Error("signed out"));
    await expect(createNotesMediaUploadAction(photoInput)).rejects.toThrow("signed out");
    await expect(finalizeNotesMediaUploadAction({ scope, mediaAssetId: MEDIA, kind: "photo" })).rejects.toThrow("signed out");
    await expect(getNotesMediaReadUrlAction({ scope, ref })).rejects.toThrow("signed out");
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.createGlobal).not.toHaveBeenCalled();
    expect(mocks.attach).not.toHaveBeenCalled();
  });

  it("denies readonly write access before upload or finalization", async () => {
    mocks.authorizeWalkthroughAction.mockResolvedValue(null);
    expect(await createNotesMediaUploadAction(photoInput)).toMatchObject({ ok: false });
    expect(await finalizeNotesMediaUploadAction({ scope, mediaAssetId: MEDIA, kind: "photo" })).toMatchObject({ ok: false });
    expect(mocks.createGlobal).not.toHaveBeenCalled();
    expect(mocks.finalize).not.toHaveBeenCalled();
  });

  it("finalizes pin media through attach validation and supports idempotent retry", async () => {
    mocks.createClient.mockResolvedValue(database(NODE));
    const input = { scope: { walkthroughId: WALK, nodeId: NODE }, mediaAssetId: MEDIA, kind: "photo" as const };
    expect(await finalizeNotesMediaUploadAction(input)).toEqual({ ok: true, mediaAssetId: MEDIA, ref });
    expect(await finalizeNotesMediaUploadAction(input)).toEqual({ ok: true, mediaAssetId: MEDIA, ref });
    expect(mocks.attach).toHaveBeenCalledWith({ nodeId: NODE, mediaAssetId: MEDIA });
    expect(mocks.attach).toHaveBeenCalledTimes(2);
    expect(mocks.finalize).not.toHaveBeenCalled();
  });

  it("finalizes general media through existing object/plan/quota validation before returning a usable ref", async () => {
    expect(await finalizeNotesMediaUploadAction({ scope, mediaAssetId: MEDIA, kind: "photo" })).toEqual({ ok: true, mediaAssetId: MEDIA, ref });
    expect(mocks.finalize).toHaveBeenCalledWith({ mediaAssetId: MEDIA });
    mocks.finalize.mockResolvedValue({ ok: false, reason: "Uploaded file content does not match its type." });
    expect(await finalizeNotesMediaUploadAction({ scope, mediaAssetId: MEDIA, kind: "photo" })).toEqual({ ok: false, reason: "Could not verify the uploaded Notes media." });
  });

  it.each([{ walkthrough_id: FOREIGN }, { node_id: NODE }, { kind: "audio" }, { deleted_at: "2026-10-13T00:00:00Z" }])("blocks cross-walkthrough, cross-pin, deleted and mismatched-kind finalization: %j", async (patch) => {
    mocks.createClient.mockResolvedValue(database(null, patch));
    expect(await finalizeNotesMediaUploadAction({ scope, mediaAssetId: MEDIA, kind: "photo" })).toMatchObject({ ok: false });
    expect(mocks.finalize).not.toHaveBeenCalled();
    expect(mocks.attach).not.toHaveBeenCalled();
  });

  it("read-authorizes and range-validates before issuing a fresh scope-bound read URL", async () => {
    const db = database();
    mocks.createClient.mockResolvedValue(db);
    expect(await getNotesMediaReadUrlAction({ scope, ref, kind: "photo" })).toEqual({ ok: true, signedReadUrl });
    expect(mocks.authorizeWalkthroughAction).toHaveBeenCalledWith(expect.objectContaining({ permission: "read" }));
    expect(mocks.validateRange).toHaveBeenCalledWith(expect.objectContaining({ maxBytes: 100 * 1024 * 1024 }));
    expect(db.sign).toHaveBeenCalledWith(`${USER}/walkthroughs/${WALK}/global-media/${MEDIA}.png`, 900);
  });

  it("never signs a read URL for malformed refs, foreign scope, or invalid uploaded bytes", async () => {
    const db = database();
    mocks.createClient.mockResolvedValue(db);
    expect(await getNotesMediaReadUrlAction({ scope, ref: "https://example.com/external.png" })).toMatchObject({ ok: false });
    mocks.validateRange.mockResolvedValue({ ok: false, code: "content_mismatch", reason: "invalid", quarantine: true });
    expect(await getNotesMediaReadUrlAction({ scope, ref })).toMatchObject({ ok: false });
    expect(db.sign).not.toHaveBeenCalled();
    mocks.createClient.mockResolvedValue(database(null, { walkthrough_id: FOREIGN }));
    expect(await getNotesMediaReadUrlAction({ scope, ref })).toMatchObject({ ok: false });
    expect(mocks.validateRange).toHaveBeenCalledTimes(1);
  });
});
