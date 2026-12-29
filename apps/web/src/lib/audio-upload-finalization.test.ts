import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  audioUploadStoragePath,
  canonicalAudioStoragePath,
  finalizeMobileAudioUpload,
  parseAudioFinalizationBody,
  type AudioFinalizationBoundary,
  type AudioUploadReservationIdentity,
  type MobileAudioFinalizationInput,
} from "./audio-upload-finalization";

const canonicalPath =
  "user-1/walkthroughs/walkthrough-1/recordings/recording-1.m4a";
const uploadPath =
  "user-1/walkthroughs/walkthrough-1/recording-uploads/recording-1.m4a";

const input: MobileAudioFinalizationInput = {
  userId: "user-1",
  walkthroughId: "walkthrough-1",
  recordingId: "recording-1",
  clientId: "recording-1",
  version: 1,
  storagePath: uploadPath,
  contentType: "audio/mp4",
  fileSizeBytes: 197_520,
  durationMs: 12_345,
  startedAt: "2026-07-10T20:00:00.000Z",
  endedAt: "2026-07-10T20:00:12.345Z",
  personalPlan: "free",
};

const mocks = {
  getWalkthrough: vi.fn(),
  isActiveOrganizationMember: vi.fn(),
  getRecording: vi.fn(),
  claimReservation: vi.fn(),
  reserveLegacyQuota: vi.fn(),
  validateObject: vi.fn(),
  persistRecording: vi.fn(),
  promoteObject: vi.fn(),
  removeObject: vi.fn(),
  releaseReservation: vi.fn(),
};

const boundary = mocks as unknown as AudioFinalizationBoundary;

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.getWalkthrough.mockResolvedValue({
    id: "walkthrough-1",
    ownerId: "owner-1",
    organizationId: "organization-1",
    organizationBillingStatus: "active",
  });
  mocks.isActiveOrganizationMember.mockResolvedValue(true);
  mocks.getRecording.mockResolvedValue(null);
  mocks.claimReservation.mockResolvedValue({
    outcome: "claimed",
    reservation: reservationFor(),
  });
  mocks.reserveLegacyQuota.mockResolvedValue({ ok: true });
  mocks.validateObject.mockResolvedValue({
    ok: true,
    sizeBytes: 197_520,
    mimeType: "audio/mp4",
  });
  mocks.persistRecording.mockResolvedValue("attached");
  mocks.promoteObject.mockResolvedValue(undefined);
  mocks.removeObject.mockResolvedValue(undefined);
  mocks.releaseReservation.mockResolvedValue(undefined);
});

describe("mobile audio upload finalization", () => {
  it("finalizes a personal walkthrough only for its owner", async () => {
    mocks.getWalkthrough.mockResolvedValue({
      id: "walkthrough-1",
      ownerId: "user-1",
      organizationId: null,
      organizationBillingStatus: null,
    });
    mocks.claimReservation.mockResolvedValue({
      outcome: "claimed",
      reservation: reservationFor({ organizationId: null, plan: "free" }),
    });

    const result = await finalizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({ ok: true });
    expect(mocks.isActiveOrganizationMember).not.toHaveBeenCalled();
  });

  it("derives and persists one tenant-bound canonical recording", async () => {
    const result = await finalizeMobileAudioUpload(input, boundary);

    expect(mocks.isActiveOrganizationMember).toHaveBeenCalledWith(
      "organization-1",
      "user-1",
    );
    expect(mocks.validateObject).toHaveBeenCalledWith({
      storagePath: uploadPath,
      expectedSizeBytes: 197_520,
    });
    expect(mocks.persistRecording).toHaveBeenCalledWith({
      userId: "user-1",
      organizationId: "organization-1",
      walkthroughId: "walkthrough-1",
      recordingId: "recording-1",
      clientId: "recording-1",
      version: 1,
      storagePath: canonicalPath,
      durationMs: 12_345,
      startedAt: "2026-07-10T20:00:00.000Z",
      endedAt: "2026-07-10T20:00:12.345Z",
    });
    expect(mocks.promoteObject).toHaveBeenCalledWith(
      uploadPath,
      canonicalPath,
    );
    expect(mocks.releaseReservation).toHaveBeenCalledWith(
      "recording-1",
      "user-1",
      "finalized",
      "claim-1",
    );
    expect(result).toEqual({
      ok: true,
      idempotent: false,
      storagePath: canonicalPath,
      sizeBytes: 197_520,
      mimeType: "audio/mp4",
      authorizationMode: "reserved",
    });
  });

  it("rejects a cross-tenant walkthrough before reading Storage", async () => {
    mocks.isActiveOrganizationMember.mockResolvedValue(false);

    const result = await finalizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({ ok: false, code: "forbidden", status: 403 });
    expect(mocks.getRecording).not.toHaveBeenCalled();
    expect(mocks.validateObject).not.toHaveBeenCalled();
    expect(mocks.persistRecording).not.toHaveBeenCalled();
  });

  it("does not let a removed organization creator finalize as the row owner", async () => {
    mocks.getWalkthrough.mockResolvedValue({
      id: "walkthrough-1",
      ownerId: "user-1",
      organizationId: "organization-1",
      organizationBillingStatus: "active",
    });
    mocks.isActiveOrganizationMember.mockResolvedValue(false);

    const result = await finalizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({ ok: false, code: "forbidden", status: 403 });
    expect(mocks.claimReservation).not.toHaveBeenCalled();
    expect(mocks.validateObject).not.toHaveBeenCalled();
  });

  it("rejects a modified path before tenant or Storage queries", async () => {
    const result = await finalizeMobileAudioUpload(
      { ...input, storagePath: `${uploadPath}.modified` },
      boundary,
    );

    expect(result).toMatchObject({
      ok: false,
      code: "wrong_storage_path",
      status: 409,
    });
    expect(mocks.getWalkthrough).not.toHaveBeenCalled();
  });

  it("keeps a missing uploaded object retryable", async () => {
    mocks.validateObject.mockResolvedValue({
      ok: false,
      code: "object_missing",
      reason: "Uploaded audio was not found.",
      quarantine: false,
    });

    const result = await finalizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({
      ok: false,
      code: "storage_unavailable",
      status: 503,
    });
    expect(mocks.removeObject).not.toHaveBeenCalled();
    expect(mocks.persistRecording).not.toHaveBeenCalled();
  });

  it("does not validate or clean while another finalizer holds the claim", async () => {
    mocks.claimReservation.mockResolvedValue({ outcome: "busy" });

    const result = await finalizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({
      ok: false,
      code: "storage_unavailable",
      status: 503,
      diagnostic: { cause: "reservation_busy" },
    });
    expect(mocks.validateObject).not.toHaveBeenCalled();
    expect(mocks.removeObject).not.toHaveBeenCalled();
  });

  it("supports validated legacy staging during the expand grace", async () => {
    mocks.claimReservation
      .mockResolvedValueOnce({ outcome: "legacy_allowed" })
      .mockResolvedValueOnce({
        outcome: "claimed",
        reservation: reservationFor(),
      });

    const result = await finalizeMobileAudioUpload(input, boundary);

    expect(mocks.reserveLegacyQuota).toHaveBeenCalledWith(
      expect.objectContaining({
        recordingId: "recording-1",
        expectedSizeBytes: 197_520,
        quotaLimitBytes: 100 * 1024 * 1024 * 1024,
      }),
    );
    expect(result).toMatchObject({
      ok: true,
      authorizationMode: "legacy",
    });
  });

  it("rejects a missing claim without racing the expiry sweeper", async () => {
    mocks.claimReservation.mockResolvedValue({ outcome: "missing" });

    const result = await finalizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({
      ok: false,
      code: "authorization_required",
      status: 409,
    });
    expect(mocks.removeObject).not.toHaveBeenCalled();
    expect(mocks.releaseReservation).not.toHaveBeenCalled();
    expect(mocks.validateObject).not.toHaveBeenCalled();
  });

  it("rejects MIME-spoofed bytes and removes only the unattached object", async () => {
    mocks.validateObject.mockResolvedValue({
      ok: false,
      code: "content_mismatch",
      reason: "This audio couldn’t be read. It may be damaged, or have the wrong ending in its name.",
      quarantine: true,
    });

    const result = await finalizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({
      ok: false,
      code: "invalid_object",
      status: 422,
    });
    expect(mocks.getRecording).toHaveBeenCalledTimes(1);
    expect(mocks.removeObject).toHaveBeenCalledWith(uploadPath);
    expect(mocks.persistRecording).not.toHaveBeenCalled();
  });

  it("cleans rejected staging without touching a concurrently attached master", async () => {
    mocks.getRecording
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "recording-1",
        ownerId: "user-1",
        organizationId: "organization-1",
        walkthroughId: "walkthrough-1",
        storagePath: canonicalPath,
        clientId: "recording-1",
        version: 1,
        durationMs: 12_345,
        startedAt: "2026-07-10T20:00:00.000Z",
        endedAt: "2026-07-10T20:00:12.345Z",
      });
    mocks.validateObject.mockResolvedValue({
      ok: false,
      code: "content_mismatch",
      reason: "This audio couldn’t be read. It may be damaged, or have the wrong ending in its name.",
      quarantine: true,
    });

    await finalizeMobileAudioUpload(input, boundary);

    expect(mocks.getRecording).toHaveBeenCalledTimes(1);
    expect(mocks.removeObject).toHaveBeenCalledWith(uploadPath);
    expect(mocks.removeObject).not.toHaveBeenCalledWith(canonicalPath);
  });

  it("rejects a declared MIME that differs from validated object metadata", async () => {
    mocks.validateObject.mockResolvedValue({
      ok: true,
      sizeBytes: 197_520,
      mimeType: "audio/webm",
    });

    const result = await finalizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({ ok: false, code: "invalid_object" });
    expect(mocks.removeObject).toHaveBeenCalledWith(uploadPath);
    expect(mocks.promoteObject).not.toHaveBeenCalled();
  });

  it("recovers a retry after staging was already promoted", async () => {
    mocks.validateObject
      .mockResolvedValueOnce({
        ok: false,
        code: "object_missing",
        reason: "Uploaded audio was not found.",
        quarantine: false,
      })
      .mockResolvedValueOnce({
        ok: true,
        sizeBytes: 197_520,
        mimeType: "audio/mp4",
      });

    const result = await finalizeMobileAudioUpload(input, boundary);

    expect(mocks.validateObject).toHaveBeenNthCalledWith(2, {
      storagePath: canonicalPath,
      expectedSizeBytes: 197_520,
    });
    expect(mocks.promoteObject).not.toHaveBeenCalled();
    expect(mocks.persistRecording).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: true });
  });

  it("revalidates an attached immutable master before idempotent success", async () => {
    mocks.getRecording.mockResolvedValue({
      id: "recording-1",
      ownerId: "user-1",
      organizationId: "organization-1",
      walkthroughId: "walkthrough-1",
      storagePath: canonicalPath,
      clientId: "recording-1",
      version: 1,
      durationMs: 12_345,
      startedAt: "2026-07-10T20:00:00.000Z",
      endedAt: "2026-07-10T20:00:12.345Z",
    });
    mocks.persistRecording.mockResolvedValue("idempotent");

    const result = await finalizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({ ok: true, idempotent: true });
    expect(mocks.validateObject).toHaveBeenCalledWith({
      storagePath: canonicalPath,
      expectedSizeBytes: 197_520,
    });
    expect(mocks.persistRecording).toHaveBeenCalledTimes(1);
    expect(mocks.removeObject).not.toHaveBeenCalled();
  });

  it("rejects idempotent retries with divergent immutable metadata", async () => {
    mocks.getRecording.mockResolvedValue({
      id: "recording-1",
      ownerId: "user-1",
      organizationId: "organization-1",
      walkthroughId: "walkthrough-1",
      storagePath: canonicalPath,
      clientId: "recording-1",
      version: 1,
      durationMs: 999,
      startedAt: "2026-07-10T20:00:00.000Z",
      endedAt: "2026-07-10T20:00:12.345Z",
    });

    const result = await finalizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({
      ok: false,
      code: "recording_conflict",
    });
    expect(mocks.validateObject).not.toHaveBeenCalled();
  });

  it("does not mutate Storage before claiming a conflicting recording", async () => {
    mocks.getRecording.mockResolvedValue({
      id: "recording-1",
      ownerId: "user-1",
      organizationId: "organization-1",
      walkthroughId: "walkthrough-1",
      storagePath:
        "user-1/walkthroughs/walkthrough-1/recordings/recording-1.webm",
      clientId: "recording-1",
      version: 1,
      durationMs: 12_345,
      startedAt: "2026-07-10T20:00:00.000Z",
      endedAt: "2026-07-10T20:00:12.345Z",
    });

    const result = await finalizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({
      ok: false,
      code: "recording_conflict",
    });
    expect(mocks.removeObject).not.toHaveBeenCalledWith(uploadPath);
    expect(mocks.removeObject).not.toHaveBeenCalledWith(
      "user-1/walkthroughs/walkthrough-1/recordings/recording-1.webm",
    );
  });

  it("preserves idempotency when persistence observes a concurrent retry", async () => {
    mocks.persistRecording.mockResolvedValue("idempotent");

    const result = await finalizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({ ok: true, idempotent: true });
  });

  it("attaches a completed second capture without treating the prior capture as a master conflict", async () => {
    const secondUploadPath =
      "user-1/walkthroughs/walkthrough-1/recording-uploads/recording-2.m4a";
    mocks.claimReservation.mockResolvedValue({
      outcome: "claimed",
      reservation: reservationFor({
        recordingId: "recording-2",
        storagePath: secondUploadPath,
      }),
    });

    const result = await finalizeMobileAudioUpload(
      {
        ...input,
        recordingId: "recording-2",
        clientId: "recording-2",
        storagePath: secondUploadPath,
      },
      boundary,
    );

    expect(mocks.getRecording).toHaveBeenCalledWith("recording-2");
    expect(mocks.persistRecording).toHaveBeenCalledWith(
      expect.objectContaining({
        recordingId: "recording-2",
        walkthroughId: "walkthrough-1",
        endedAt: input.endedAt,
      }),
    );
    expect(mocks.removeObject).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: true });
  });

  it("cleans a promoted loser after a different immutable master wins", async () => {
    mocks.getRecording
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "recording-1",
        ownerId: "user-1",
        organizationId: "organization-1",
        walkthroughId: "walkthrough-1",
        storagePath:
          "user-1/walkthroughs/walkthrough-1/recordings/recording-1.webm",
        clientId: "recording-1",
        version: 1,
        durationMs: 12_345,
        startedAt: "2026-07-10T20:00:00.000Z",
        endedAt: "2026-07-10T20:00:12.345Z",
      });
    mocks.persistRecording.mockResolvedValue("conflict");

    const result = await finalizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({
      ok: false,
      code: "recording_conflict",
    });
    expect(mocks.removeObject).toHaveBeenCalledWith(canonicalPath);
    expect(mocks.removeObject).not.toHaveBeenCalledWith(
      "user-1/walkthroughs/walkthrough-1/recordings/recording-1.webm",
    );
  });
});

function reservationFor(
  overrides: Partial<AudioUploadReservationIdentity> = {},
): AudioUploadReservationIdentity {
  return { ...baseReservation(), ...overrides };
}

function baseReservation(): AudioUploadReservationIdentity {
  return {
    recordingId: "recording-1",
    ownerId: "user-1",
    organizationId: "organization-1",
    walkthroughId: "walkthrough-1",
    storagePath: uploadPath,
    contentType: "audio/mp4",
    expectedSizeBytes: 197_520,
    plan: "enterprise" as const,
    status: "finalizing" as const,
    expiresAt: "2099-07-10T20:00:00.000Z",
    claimId: "claim-1",
  };
}

describe("audio finalization request validation", () => {
  const body = {
    clientId: "recording-1",
    version: 1,
    storagePath: uploadPath,
    contentType: "audio/mp4",
    fileSizeBytes: 197_520,
    durationMs: 12_345,
    startedAt: "2026-07-10T20:00:00.000Z",
    endedAt: "2026-07-10T20:00:12.345Z",
  };

  it("rejects modified identity, oversize, and invalid time payloads", () => {
    expect(
      parseAudioFinalizationBody({ ...body, clientId: "other" }, "recording-1"),
    ).toMatchObject({ ok: false });
    expect(
      parseAudioFinalizationBody(
        { ...body, fileSizeBytes: 50 * 1024 * 1024 + 1 },
        "recording-1",
      ),
    ).toMatchObject({ ok: false });
    expect(
      parseAudioFinalizationBody(
        { ...body, endedAt: "2026-07-10T19:59:00.000Z" },
        "recording-1",
      ),
    ).toMatchObject({ ok: false });
    expect(
      parseAudioFinalizationBody(
        { ...body, startedAt: "July 10 2026 20:00:00 UTC" },
        "recording-1",
      ),
    ).toMatchObject({ ok: false });
    expect(
      parseAudioFinalizationBody(
        { ...body, durationMs: 2_147_483_648 },
        "recording-1",
      ),
    ).toMatchObject({ ok: false });
  });

  it("maps allowed MIME types to deterministic extensions", () => {
    expect(canonicalAudioStoragePath(input)).toBe(canonicalPath);
    expect(audioUploadStoragePath(input)).toBe(uploadPath);
    expect(
      canonicalAudioStoragePath({ ...input, contentType: "audio/webm" }),
    ).toBe(
      "user-1/walkthroughs/walkthrough-1/recordings/recording-1.webm",
    );
  });
});
