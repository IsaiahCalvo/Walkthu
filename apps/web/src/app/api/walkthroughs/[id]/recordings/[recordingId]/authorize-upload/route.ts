import { randomUUID } from "node:crypto";
import { accountPlanFromMetadata, billingPlanIdFromMetadata } from "@/lib/account-plan";
import { authorizeMobileAudioUpload } from "@/lib/audio-upload-authorization";
import { parseAudioFinalizationBody } from "@/lib/audio-upload-finalization";
import {
  OBSERVABILITY_EVENTS,
  emitObservabilityEvent,
} from "@/lib/observability";
import {
  createSupabaseAudioUploadAuthorizationBoundary,
} from "@/lib/supabase-audio-upload-finalization";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

const MAX_AUTHORIZATION_BODY_BYTES = 16 * 1024;

type AuthorizeRouteContext = {
  params: Promise<{ id: string; recordingId: string }>;
};

export async function POST(request: Request, context: AuthorizeRouteContext) {
  const requestId = request.headers.get("x-request-id") ?? randomUUID();
  const accessToken = bearerToken(request.headers.get("authorization"));
  if (!accessToken) return unauthorizedResponse();

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (
    !Number.isFinite(contentLength) ||
    contentLength > MAX_AUTHORIZATION_BODY_BYTES
  ) {
    return invalidRequestResponse();
  }

  const { id: walkthroughId, recordingId } = await context.params;
  if (!isUuid(walkthroughId) || !isUuid(recordingId)) {
    return invalidRequestResponse();
  }
  const body = await readBoundedJson(request);
  if (!body.ok) return invalidRequestResponse();
  const parsed = parseAudioFinalizationBody(body.value, recordingId);
  if (!parsed.ok) return invalidRequestResponse();

  const admin = createSupabaseAdminClient();
  const { data: auth, error: authError } = await admin.auth.getUser(accessToken);
  if (authError || !auth.user) return unauthorizedResponse();

  const planFacts = [
    auth.user.user_metadata as Record<string, unknown>,
    auth.user.email,
    process.env,
    auth.user.app_metadata as Record<string, unknown>,
  ] as const;
  const personalPlan = accountPlanFromMetadata(...planFacts);
  const personalBillingPlanId = billingPlanIdFromMetadata(...planFacts);
  const result = await authorizeMobileAudioUpload(
    {
      userId: auth.user.id,
      walkthroughId,
      recordingId,
      personalPlan,
      personalBillingPlanId,
      ...parsed.value,
    },
    createSupabaseAudioUploadAuthorizationBoundary({ admin }),
  );

  emitObservabilityEvent({
    name: result.ok
      ? OBSERVABILITY_EVENTS.audioUploadUrlCreated
      : OBSERVABILITY_EVENTS.audioUploadUrlFailed,
    severity: result.ok ? "info" : result.status >= 500 ? "error" : "warn",
    requestId,
    message: result.ok
      ? "Authorized mobile walkthrough audio upload."
      : "Mobile walkthrough audio upload authorization failed.",
    context: {
      userId: auth.user.id,
      workflowId: recordingId,
      walkthroughId,
    },
    metadata: result.ok
      ? { uploadRequired: result.uploadRequired }
      : {
          reason: result.code,
          stage: result.diagnostic.stage,
          cause: result.diagnostic.cause,
        },
  });

  return Response.json(publicResult(result), {
    status: result.ok ? 200 : result.status,
  });
}

function publicResult(
  result: Awaited<ReturnType<typeof authorizeMobileAudioUpload>>,
) {
  if (result.ok) {
    return {
      ok: true as const,
      storagePath: result.storagePath,
      uploadRequired: result.uploadRequired,
      uploadToken: result.uploadToken,
      reservationExpiresAt: result.reservationExpiresAt,
    };
  }
  return { ok: false as const, code: result.code, reason: result.reason };
}

function bearerToken(value: string | null) {
  const match = /^Bearer ([^\s]{1,4096})$/.exec(value ?? "");
  return match?.[1] ?? null;
}

function unauthorizedResponse() {
  return Response.json(
    { ok: false, code: "unauthorized", reason: "Authentication required." },
    { status: 401 },
  );
}

function invalidRequestResponse() {
  return Response.json(
    {
      ok: false,
      code: "invalid_request",
      reason: "Audio upload authorization request is invalid.",
    },
    { status: 400 },
  );
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

async function readBoundedJson(
  request: Request,
): Promise<{ ok: true; value: unknown } | { ok: false }> {
  if (!request.body) return { ok: false };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_AUTHORIZATION_BODY_BYTES) {
        await reader.cancel();
        return { ok: false };
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return {
      ok: true,
      value: JSON.parse(new TextDecoder().decode(bytes)) as unknown,
    };
  } catch {
    return { ok: false };
  } finally {
    reader.releaseLock();
  }
}
