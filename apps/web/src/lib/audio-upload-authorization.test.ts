import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  authorizeMobileAudioUpload,
  type AudioUploadAuthorizationBoundary,
  type MobileAudioUploadAuthorizationInput,
} from "./audio-upload-authorization";

const uploadPath =
  "user-1/walkthroughs/walkthrough-1/recording-uploads/recording-1.m4a";
const input: MobileAudioUploadAuthorizationInput = {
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
  inspectObject: vi.fn(),
  reserveQuota: vi.fn(),
  cleanupExpiredReservation: vi.fn(),
  createSignedUploadAuthorization: vi.fn(),
  removeObject: vi.fn(),
  releaseReservation: vi.fn(),
};
const boundary = mocks as unknown as AudioUploadAuthorizationBoundary;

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
  mocks.inspectObject.mockResolvedValue({ state: "missing" });
  mocks.reserveQuota.mockResolvedValue({
    ok: true,
    expiresAt: "2026-07-11T22:00:00.000Z",
  });
  mocks.cleanupExpiredReservation.mockResolvedValue(true);
  mocks.createSignedUploadAuthorization.mockResolvedValue({
    token: "signed-tus-token",
    signedUploadUrl: "https://storage.example/signed-upload",
  });
  mocks.removeObject.mockResolvedValue(undefined);
  mocks.releaseReservation.mockResolvedValue(undefined);
});

describe("audio upload authorization", () => {
  it("authorizes a personal walkthrough only for its owner", async () => {
    mocks.getWalkthrough.mockResolvedValue({
      id: "walkthrough-1",
      ownerId: "user-1",
      organizationId: null,
      organizationBillingStatus: null,
    });

    const result = await authorizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({ ok: true });
    expect(mocks.isActiveOrganizationMember).not.toHaveBeenCalled();
    expect(mocks.reserveQuota).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: null, plan: "free" }),
    );
  });

  it("uses active organization billing instead of the member's personal plan", async () => {
    const result = await authorizeMobileAudioUpload(input, boundary);

    expect(mocks.reserveQuota).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: "organization-1",
        plan: "enterprise",
        quotaLimitBytes: 100 * 1024 * 1024 * 1024,
        reservedBytes: 50 * 1024 * 1024,
      }),
    );
    expect(mocks.createSignedUploadAuthorization).toHaveBeenCalledWith(uploadPath);
    expect(result).toMatchObject({
      ok: true,
      uploadRequired: true,
      uploadToken: "signed-tus-token",
    });
  });

  it("fails closed to workspace free quota when enterprise billing is cancelled", async () => {
    mocks.getWalkthrough.mockResolvedValue({
      id: "walkthrough-1",
      ownerId: "owner-1",
      organizationId: "organization-1",
      organizationBillingStatus: "cancelled",
    });

    await authorizeMobileAudioUpload(
      { ...input, personalPlan: "developer" },
      boundary,
    );

    expect(mocks.reserveQuota).toHaveBeenCalledWith(
      expect.objectContaining({
        plan: "free",
        quotaLimitBytes: 2 * 1024 * 1024 * 1024,
      }),
    );
  });

  it("rejects an inactive organization member before inspecting or reserving", async () => {
    mocks.isActiveOrganizationMember.mockResolvedValue(false);

    const result = await authorizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({ ok: false, code: "forbidden", status: 403 });
    expect(mocks.inspectObject).not.toHaveBeenCalled();
    expect(mocks.reserveQuota).not.toHaveBeenCalled();
  });

  it("does not let a removed organization creator fall back to row ownership", async () => {
    mocks.getWalkthrough.mockResolvedValue({
      id: "walkthrough-1",
      ownerId: "user-1",
      organizationId: "organization-1",
      organizationBillingStatus: "active",
    });
    mocks.isActiveOrganizationMember.mockResolvedValue(false);

    const result = await authorizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({ ok: false, code: "forbidden", status: 403 });
    expect(mocks.reserveQuota).not.toHaveBeenCalled();
  });

  it("reuses authorized uploaded bytes without issuing another token", async () => {
    mocks.inspectObject
      .mockResolvedValueOnce({ state: "missing" })
      .mockResolvedValueOnce({ state: "matching" });

    const result = await authorizeMobileAudioUpload(input, boundary);

    expect(mocks.reserveQuota).toHaveBeenCalledWith(
      expect.objectContaining({ reservedBytes: 0 }),
    );
    expect(mocks.createSignedUploadAuthorization).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: true, uploadRequired: false });
  });

  it("never deletes a mismatching canonical object during preflight", async () => {
    mocks.inspectObject.mockResolvedValueOnce({ state: "mismatch" });

    const result = await authorizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({ ok: true, uploadRequired: false });
    expect(mocks.reserveQuota).toHaveBeenCalledWith(
      expect.objectContaining({ reservedBytes: 0 }),
    );
    expect(mocks.removeObject).not.toHaveBeenCalled();
    expect(mocks.createSignedUploadAuthorization).not.toHaveBeenCalled();
  });

  it("leaves quota-denied uploaded bytes for the leased expiry sweep", async () => {
    mocks.inspectObject
      .mockResolvedValueOnce({ state: "missing" })
      .mockResolvedValueOnce({ state: "matching" });
    mocks.reserveQuota.mockResolvedValue({
      ok: false,
      code: "quota_exceeded",
    });

    const result = await authorizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({
      ok: false,
      code: "quota_exceeded",
      status: 422,
    });
    expect(mocks.removeObject).not.toHaveBeenCalled();
    expect(mocks.releaseReservation).not.toHaveBeenCalled();
  });

  it("rechecks access after cleanup before issuing a token", async () => {
    mocks.reserveQuota
      .mockResolvedValueOnce({ ok: false, code: "cleanup_pending" })
      .mockResolvedValueOnce({
        ok: true,
        expiresAt: "2026-07-11T22:00:00.000Z",
      });

    const result = await authorizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({ ok: true });
    expect(mocks.cleanupExpiredReservation).toHaveBeenCalledWith("recording-1");
    expect(mocks.getWalkthrough).toHaveBeenCalledTimes(2);
    expect(mocks.isActiveOrganizationMember).toHaveBeenCalledTimes(2);
    expect(mocks.getRecording).toHaveBeenCalledTimes(2);
    expect(mocks.reserveQuota).toHaveBeenCalledTimes(2);
  });

  it("fails closed when membership is revoked during cleanup", async () => {
    mocks.reserveQuota.mockResolvedValueOnce({
      ok: false,
      code: "cleanup_pending",
    });
    mocks.isActiveOrganizationMember
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    const result = await authorizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({ ok: false, code: "forbidden", status: 403 });
    expect(mocks.reserveQuota).toHaveBeenCalledTimes(1);
    expect(mocks.createSignedUploadAuthorization).not.toHaveBeenCalled();
  });

  it("keeps failed cleanup retryable without signing", async () => {
    mocks.reserveQuota.mockResolvedValueOnce({
      ok: false,
      code: "cleanup_pending",
    });
    mocks.cleanupExpiredReservation.mockResolvedValueOnce(false);

    const result = await authorizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({
      ok: false,
      code: "storage_unavailable",
      status: 503,
      diagnostic: { stage: "cleanup" },
    });
    expect(mocks.getWalkthrough).toHaveBeenCalledTimes(1);
    expect(mocks.createSignedUploadAuthorization).not.toHaveBeenCalled();
  });

  it("returns a retryable 429 when outstanding reservations are capped", async () => {
    mocks.reserveQuota.mockResolvedValueOnce({
      ok: false,
      code: "rate_limited",
    });

    const result = await authorizeMobileAudioUpload(input, boundary);

    expect(result).toMatchObject({
      ok: false,
      code: "rate_limited",
      status: 429,
    });
  });
});
