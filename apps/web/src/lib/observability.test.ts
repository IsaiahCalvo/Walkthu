import { describe, expect, it, vi } from "vitest";
import {
  OBSERVABILITY_EVENTS,
  OBSERVABILITY_REDACTION,
  buildObservabilityEvent,
  emitObservabilityEvent,
  isStructuredObservabilityEventName,
  normalizeObservabilityError,
  redactObservabilityRecord,
} from "./observability";

describe("observability event shape", () => {
  it("builds structured events with severity and workflow context", () => {
    const event = buildObservabilityEvent({
      name: OBSERVABILITY_EVENTS.aiJobFailed,
      severity: "error",
      timestamp: "2026-05-29T12:00:00.000Z",
      requestId: "req-123",
      workflowId: "job-456",
      message: "provider failed for engineer@example.com",
      context: {
        requestId: "req-123",
        workflowId: "job-456",
        userId: "user-1",
      },
      metadata: {
        attempt: 2,
      },
    });

    expect(event).toMatchObject({
      name: "ai.job.failed",
      severity: "error",
      timestamp: "2026-05-29T12:00:00.000Z",
      requestId: "req-123",
      workflowId: "job-456",
      message: `provider failed for ${OBSERVABILITY_REDACTION.email}`,
      context: {
        requestId: "req-123",
        workflowId: "job-456",
        userId: "user-1",
      },
      metadata: {
        attempt: 2,
      },
    });
  });

  it("normalizes invalid event names instead of throwing", () => {
    const event = buildObservabilityEvent({
      name: "Share Link Failed",
      severity: "warn",
      timestamp: "2026-05-29T12:00:00.000Z",
    });

    expect(isStructuredObservabilityEventName("share.resolve.failed")).toBe(true);
    expect(isStructuredObservabilityEventName("Share Link Failed")).toBe(false);
    expect(event.name).toBe("observability.event_name.invalid");
    expect(event.metadata).toEqual({
      invalidEventName: "Share Link Failed",
    });
  });
});

describe("observability redaction", () => {
  it("redacts tokens, API keys, signed URLs, provider payloads, SQL details, emails, and local paths", () => {
    const redacted = redactObservabilityRecord({
      accessToken: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIn0.signature",
      apiKey: "sk-proj-1234567890abcdefghijklmnop",
      signedUrl:
        "https://example.supabase.co/storage/v1/object/sign/files/a.pdf?token=secret&expires=999",
      providerPayload: { transcript: "raw provider words" },
      details: "DETAIL: Key (email)=(owner@example.com) already exists",
      hint: "select * from private.accounts",
      ownerEmail: "owner@example.com",
      localPath: "/Users/isaiahcalvo/Projects/Walkthru/.env.local",
      nested: {
        authorization: "Bearer abcdefghijklmnopqrstuvwxyz1234567890",
        rawResponse: { text: "full provider payload" },
      },
    });

    expect(redacted).toEqual({
      accessToken: OBSERVABILITY_REDACTION.token,
      apiKey: OBSERVABILITY_REDACTION.secret,
      signedUrl: OBSERVABILITY_REDACTION.signedUrl,
      providerPayload: OBSERVABILITY_REDACTION.providerPayload,
      details: OBSERVABILITY_REDACTION.sql,
      hint: OBSERVABILITY_REDACTION.sql,
      ownerEmail: OBSERVABILITY_REDACTION.email,
      localPath: OBSERVABILITY_REDACTION.localPath,
      nested: {
        authorization: OBSERVABILITY_REDACTION.token,
        rawResponse: OBSERVABILITY_REDACTION.providerPayload,
      },
    });
  });

  it("allows emails only when a caller explicitly opts in", () => {
    expect(
      redactObservabilityRecord({ email: "support@example.com" }),
    ).toEqual({
      email: OBSERVABILITY_REDACTION.email,
    });

    expect(
      redactObservabilityRecord(
        { email: "support@example.com" },
        { allowEmails: true },
      ),
    ).toEqual({
      email: "support@example.com",
    });
  });
});

describe("observability error normalization", () => {
  it("normalizes Error instances and redacts stack paths and extra fields", () => {
    const error = new Error(
      "failed for owner@example.com at /Users/isaiahcalvo/Projects/Walkthru/.env.local",
    ) as Error & {
      code: string;
      statusCode: number;
      details: string;
      providerResponse: Record<string, unknown>;
    };
    error.stack =
      "Error: boom\n    at run (/Users/isaiahcalvo/Projects/Walkthru/apps/web/src/lib/file.ts:1:1)";
    error.code = "PGRST116";
    error.statusCode = 500;
    error.details = "DETAIL: select * from private_table";
    error.providerResponse = { secret: "raw provider response" };

    expect(normalizeObservabilityError(error)).toEqual({
      name: "Error",
      message: `failed for ${OBSERVABILITY_REDACTION.email} at ${OBSERVABILITY_REDACTION.localPath}`,
      code: "PGRST116",
      statusCode: 500,
      stack: `Error: boom\n    at run (${OBSERVABILITY_REDACTION.localPath})`,
      fields: {
        code: "PGRST116",
        statusCode: 500,
        details: OBSERVABILITY_REDACTION.sql,
        providerResponse: OBSERVABILITY_REDACTION.providerPayload,
      },
    });
  });

  it("normalizes non-Error throws", () => {
    expect(
      normalizeObservabilityError({
        message: "bad token abc",
        token: "secret-token",
        payload: { raw: true },
      }),
    ).toEqual({
      name: "NonError",
      message: "bad token abc",
      fields: {
        message: "bad token abc",
        token: OBSERVABILITY_REDACTION.token,
        payload: OBSERVABILITY_REDACTION.providerPayload,
      },
    });
  });
});

describe("emitObservabilityEvent", () => {
  it("uses console severity methods and returns the redacted event", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const event = emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.shareResolveFailed,
      severity: "warn",
      timestamp: "2026-05-29T12:00:00.000Z",
      metadata: {
        token: "share-token",
      },
    });

    expect(warn).toHaveBeenCalledWith(event);
    expect(event.metadata).toEqual({
      token: OBSERVABILITY_REDACTION.token,
    });

    warn.mockRestore();
  });
});
