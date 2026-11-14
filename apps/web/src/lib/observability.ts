import "server-only";

import { reportServerError } from "@/lib/server-crash-report";

export const OBSERVABILITY_SEVERITIES = [
  "debug",
  "info",
  "warn",
  "error",
  "fatal",
] as const;

export type ObservabilitySeverity = (typeof OBSERVABILITY_SEVERITIES)[number];

export type ObservabilityEventName = `${string}.${string}.${string}`;

export const OBSERVABILITY_EVENTS = {
  authAccessDenied: "auth.access.denied",
  shareResolveFailed: "share.resolve.failed",
  shareLinkCreated: "share.link.created",
  shareLinkRevoked: "share.link.revoked",
  storageSignedUrlFailed: "storage.signed_url.failed",
  storageCleanupFailed: "storage.cleanup.failed",
  uploadFlowFailed: "upload.flow.failed",
  audioUploadUrlCreated: "audio.upload_url.created",
  audioUploadUrlFailed: "audio.upload_url.failed",
  audioStorageAttached: "audio.storage.attached",
  audioStorageAttachFailed: "audio.storage.attach_failed",
  audioRecordingDeleted: "audio.recording.deleted",
  audioRecordingDeleteFailed: "audio.recording.delete_failed",
  audioRecordingRestored: "audio.recording.restored",
  audioRecordingRestoreFailed: "audio.recording.restore_failed",
  aiJobQueued: "ai.job.queued",
  aiJobStarted: "ai.job.started",
  aiJobRetrying: "ai.job.retrying",
  aiJobSucceeded: "ai.job.succeeded",
  aiJobFailed: "ai.job.failed",
  billingUsageEventFailed: "billing.usage_event.failed",
  databaseQueryFailed: "database.query.failed",
  serverActionFailed: "server_action.invoke.failed",
} as const satisfies Record<string, ObservabilityEventName>;

export const INVALID_OBSERVABILITY_EVENT_NAME =
  "observability.event_name.invalid" as const;

export const OBSERVABILITY_REDACTION = {
  circular: "[REDACTED:circular]",
  depth: "[REDACTED:depth]",
  email: "[REDACTED:email]",
  localPath: "[REDACTED:local-path]",
  providerPayload: "[REDACTED:provider-payload]",
  secret: "[REDACTED:secret]",
  signedUrl: "[REDACTED:signed-url]",
  sql: "[REDACTED:sql]",
  token: "[REDACTED:token]",
  unsupported: "[REDACTED:unsupported]",
} as const;

export type RedactedPrimitive = string | number | boolean | null;
export type RedactedValue =
  | RedactedPrimitive
  | RedactedValue[]
  | { [key: string]: RedactedValue };

export type RedactedRecord = Record<string, RedactedValue>;

export interface ObservabilityContext {
  requestId?: string | null;
  workflowId?: string | null;
  userId?: string | null;
  organizationId?: string | null;
  walkthroughId?: string | null;
  shareLinkId?: string | null;
  providerName?: string | null;
  providerRequestId?: string | null;
  [key: string]: unknown;
}

export interface ObservabilityRedactionOptions {
  allowEmails?: boolean;
  maxDepth?: number;
}

export interface ObservabilityEventInput {
  name: ObservabilityEventName | string;
  severity?: ObservabilitySeverity;
  requestId?: string | null;
  workflowId?: string | null;
  message?: string | null;
  context?: ObservabilityContext | null;
  metadata?: Record<string, unknown> | null;
  error?: unknown;
  redaction?: ObservabilityRedactionOptions;
  timestamp?: Date | string;
}

export interface NormalizedObservabilityError {
  name: string;
  message: string;
  code?: string | number;
  statusCode?: number;
  stack?: string;
  fields?: RedactedRecord;
}

export interface ObservabilityEvent {
  name: ObservabilityEventName | typeof INVALID_OBSERVABILITY_EVENT_NAME;
  severity: ObservabilitySeverity;
  timestamp: string;
  requestId?: string;
  workflowId?: string;
  message?: string;
  context?: RedactedRecord;
  metadata?: RedactedRecord;
  error?: NormalizedObservabilityError;
}

const EVENT_NAME_PATTERN =
  /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*){2,}$/;
const DEFAULT_MAX_DEPTH = 6;

const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const JWT_PATTERN =
  /\b[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\b/g;
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const OPENAI_KEY_PATTERN = /\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}\b/g;
const STRIPE_KEY_PATTERN =
  /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g;
const STRIPE_WEBHOOK_SECRET_PATTERN = /\bwhsec_[A-Za-z0-9]{16,}\b/g;
const URL_PATTERN = /https?:\/\/[^\s"'<>]+/gi;
const QUERY_SECRET_PATTERN =
  /([?&](?:access_token|api_key|apikey|expires|key|refresh_token|sig|signature|token|x-amz-signature|x-goog-signature|x-api-key)=)[^&#\s]+/gi;
const UNIX_LOCAL_PATH_PATTERN =
  /(?:\/Users\/|\/home\/|\/private\/|\/tmp\/|\/var\/folders\/|\/Volumes\/)[^\s"'`),;]*/g;
const WINDOWS_LOCAL_PATH_PATTERN = /\b[A-Za-z]:\\[^\s"'`),;]+/g;
const SQL_DETAIL_LINE_PATTERN =
  /\b(?:CONTEXT|DETAIL|HINT|QUERY|STATEMENT):\s*[^;\n]+/gi;
const SQL_STATEMENT_PATTERN =
  /^\s*(?:alter|create|delete|drop|insert|select|update)\s+[\s\S]+/i;

const SENSITIVE_QUERY_KEYS = new Set([
  "access_token",
  "apikey",
  "api_key",
  "expires",
  "key",
  "policy",
  "refresh_token",
  "sig",
  "signature",
  "token",
  "x-amz-credential",
  "x-amz-security-token",
  "x-amz-signature",
  "x-goog-credential",
  "x-goog-signature",
  "x-api-key",
]);

const SQL_DETAIL_KEYS = new Set([
  "column",
  "constraint",
  "details",
  "hint",
  "query",
  "schema",
  "sql",
  "sqlstate",
  "statement",
  "table",
]);

const PROVIDER_PAYLOAD_KEYS = new Set([
  "body",
  "payload",
  "providerbody",
  "providerpayload",
  "providerrequest",
  "providerresponse",
  "raw",
  "rawbody",
  "rawpayload",
  "rawrequest",
  "rawresponse",
  "requestbody",
  "responsebody",
]);

export function isStructuredObservabilityEventName(
  name: string,
): name is ObservabilityEventName {
  return EVENT_NAME_PATTERN.test(name);
}

export function buildObservabilityEvent(
  input: ObservabilityEventInput,
): ObservabilityEvent {
  const redaction = getRedactionOptions(input.redaction);
  const metadata: RedactedRecord = {};
  const eventName = isStructuredObservabilityEventName(input.name)
    ? input.name
    : INVALID_OBSERVABILITY_EVENT_NAME;

  if (eventName === INVALID_OBSERVABILITY_EVENT_NAME) {
    metadata.invalidEventName = redactString(input.name, redaction);
  }

  if (input.metadata) {
    Object.assign(metadata, redactRecord(input.metadata, redaction));
  }

  const event: ObservabilityEvent = {
    name: eventName,
    severity: input.severity ?? "info",
    timestamp: toTimestamp(input.timestamp),
  };
  const requestId = getIdentifier(
    input.requestId ?? input.context?.requestId,
    redaction,
  );
  const workflowId = getIdentifier(
    input.workflowId ?? input.context?.workflowId,
    redaction,
  );

  if (requestId) {
    event.requestId = requestId;
  }

  if (workflowId) {
    event.workflowId = workflowId;
  }

  if (input.message) {
    event.message = redactString(input.message, redaction);
  }

  if (input.context) {
    const context = redactRecord(input.context, redaction);
    if (hasKeys(context)) {
      event.context = context;
    }
  }

  if (hasKeys(metadata)) {
    event.metadata = metadata;
  }

  if (input.error !== undefined) {
    event.error = normalizeObservabilityError(input.error, redaction);
  }

  return event;
}

export function emitObservabilityEvent(
  input: ObservabilityEventInput,
): ObservabilityEvent {
  const event = buildObservabilityEvent(input);
  const method = getConsoleMethod(event.severity);

  try {
    console[method](event);
  } catch {
    // Logging must never change server action or workflow result contracts.
  }

  try {
    reportServerError(event);
  } catch {
    // Same contract as logging.
  }

  return event;
}

export function normalizeObservabilityError(
  error: unknown,
  options: ObservabilityRedactionOptions = {},
): NormalizedObservabilityError {
  const redaction = getRedactionOptions(options);

  if (error instanceof Error) {
    const normalized: NormalizedObservabilityError = {
      name: redactString(error.name || "Error", redaction),
      message: redactString(error.message || "Unknown error", redaction),
    };
    const stack = error.stack;
    const code = readObjectField(error, "code");
    const statusCode = readObjectField(error, "statusCode");
    const status = readObjectField(error, "status");
    const fields = redactErrorFields(error, redaction);

    if (typeof code === "string" || typeof code === "number") {
      normalized.code = code;
    }

    if (typeof statusCode === "number") {
      normalized.statusCode = statusCode;
    } else if (typeof status === "number") {
      normalized.statusCode = status;
    }

    if (stack) {
      normalized.stack = redactString(stack, redaction);
    }

    if (hasKeys(fields)) {
      normalized.fields = fields;
    }

    return normalized;
  }

  if (typeof error === "string") {
    return {
      name: "Error",
      message: redactString(error, redaction),
    };
  }

  if (isRecord(error)) {
    const name = getStringField(error, "name") ?? "NonError";
    const message = getStringField(error, "message") ?? "Non-Error thrown";
    const fields = redactRecord(error, redaction);

    return {
      name: redactString(name, redaction),
      message: redactString(message, redaction),
      ...(hasKeys(fields) ? { fields } : {}),
    };
  }

  return {
    name: "UnknownError",
    message: "Unknown error",
  };
}

export function redactObservabilityValue(
  value: unknown,
  options: ObservabilityRedactionOptions = {},
): RedactedValue {
  return redactValue(value, getRedactionOptions(options), 0, new WeakSet());
}

export function redactObservabilityRecord(
  value: Record<string, unknown>,
  options: ObservabilityRedactionOptions = {},
): RedactedRecord {
  return redactRecord(value, getRedactionOptions(options));
}

function redactRecord(
  value: Record<string, unknown>,
  options: Required<ObservabilityRedactionOptions>,
): RedactedRecord {
  const output: RedactedRecord = {};
  const seen = new WeakSet<object>();
  seen.add(value);

  for (const [key, fieldValue] of Object.entries(value)) {
    output[key] = redactFieldValue(key, fieldValue, options, 1, seen);
  }

  return output;
}

function redactErrorFields(
  error: Error,
  options: Required<ObservabilityRedactionOptions>,
): RedactedRecord {
  const output: RedactedRecord = {};
  const record = error as unknown as Record<string, unknown>;

  for (const [key, value] of Object.entries(record)) {
    if (key === "name" || key === "message" || key === "stack") {
      continue;
    }
    output[key] = redactFieldValue(key, value, options, 1, new WeakSet());
  }

  return output;
}

function redactFieldValue(
  key: string,
  value: unknown,
  options: Required<ObservabilityRedactionOptions>,
  depth: number,
  seen: WeakSet<object>,
): RedactedValue {
  const normalizedKey = normalizeKey(key);

  if (isTokenKey(normalizedKey)) {
    return OBSERVABILITY_REDACTION.token;
  }

  if (isApiKey(normalizedKey)) {
    return OBSERVABILITY_REDACTION.secret;
  }

  if (PROVIDER_PAYLOAD_KEYS.has(normalizedKey)) {
    return OBSERVABILITY_REDACTION.providerPayload;
  }

  if (SQL_DETAIL_KEYS.has(normalizedKey)) {
    return OBSERVABILITY_REDACTION.sql;
  }

  return redactValue(value, options, depth, seen);
}

function redactValue(
  value: unknown,
  options: Required<ObservabilityRedactionOptions>,
  depth: number,
  seen: WeakSet<object>,
): RedactedValue {
  if (depth > options.maxDepth) {
    return OBSERVABILITY_REDACTION.depth;
  }

  if (value === null || typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (typeof value === "string") {
    return redactString(value, options);
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (value instanceof Error) {
    return normalizeObservabilityError(value, options) as unknown as RedactedValue;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, options, depth + 1, seen));
  }

  if (typeof value === "object") {
    if (seen.has(value)) {
      return OBSERVABILITY_REDACTION.circular;
    }

    seen.add(value);
    const output: RedactedRecord = {};

    for (const [key, fieldValue] of Object.entries(value)) {
      output[key] = redactFieldValue(key, fieldValue, options, depth + 1, seen);
    }

    seen.delete(value);
    return output;
  }

  return OBSERVABILITY_REDACTION.unsupported;
}

function redactString(
  value: string,
  options: Required<ObservabilityRedactionOptions>,
): string {
  let redacted = value;

  redacted = redacted.replace(URL_PATTERN, (url) =>
    isSignedOrSecretUrl(url) ? OBSERVABILITY_REDACTION.signedUrl : url,
  );
  redacted = redacted.replace(BEARER_PATTERN, `Bearer ${OBSERVABILITY_REDACTION.token}`);
  redacted = redacted.replace(JWT_PATTERN, OBSERVABILITY_REDACTION.token);
  redacted = redacted.replace(OPENAI_KEY_PATTERN, OBSERVABILITY_REDACTION.secret);
  redacted = redacted.replace(STRIPE_KEY_PATTERN, OBSERVABILITY_REDACTION.secret);
  redacted = redacted.replace(
    STRIPE_WEBHOOK_SECRET_PATTERN,
    OBSERVABILITY_REDACTION.secret,
  );
  redacted = redacted.replace(QUERY_SECRET_PATTERN, `$1${OBSERVABILITY_REDACTION.token}`);
  redacted = redacted.replace(
    UNIX_LOCAL_PATH_PATTERN,
    OBSERVABILITY_REDACTION.localPath,
  );
  redacted = redacted.replace(
    WINDOWS_LOCAL_PATH_PATTERN,
    OBSERVABILITY_REDACTION.localPath,
  );
  redacted = redacted.replace(
    SQL_DETAIL_LINE_PATTERN,
    (match) => `${match.split(":")[0]}: ${OBSERVABILITY_REDACTION.sql}`,
  );

  if (SQL_STATEMENT_PATTERN.test(redacted)) {
    redacted = OBSERVABILITY_REDACTION.sql;
  }

  if (!options.allowEmails) {
    redacted = redacted.replace(EMAIL_PATTERN, OBSERVABILITY_REDACTION.email);
  }

  return redacted;
}

function isSignedOrSecretUrl(value: string): boolean {
  try {
    const url = new URL(value);

    if (url.pathname.includes("/object/sign/")) {
      return true;
    }

    for (const key of url.searchParams.keys()) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        return true;
      }
    }
  } catch {
    return false;
  }

  return false;
}

function getIdentifier(
  value: unknown,
  options: Required<ObservabilityRedactionOptions>,
): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const redacted = redactString(value.trim(), options);
  return redacted.length > 0 ? redacted : undefined;
}

function toTimestamp(value: Date | string | undefined): string {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === "string" && value.length > 0) {
    return value;
  }

  return new Date().toISOString();
}

function getConsoleMethod(
  severity: ObservabilitySeverity,
): "debug" | "info" | "warn" | "error" {
  if (severity === "debug") {
    return "debug";
  }

  if (severity === "warn") {
    return "warn";
  }

  if (severity === "error" || severity === "fatal") {
    return "error";
  }

  return "info";
}

function getRedactionOptions(
  options: ObservabilityRedactionOptions = {},
): Required<ObservabilityRedactionOptions> {
  return {
    allowEmails: options.allowEmails ?? false,
    maxDepth: options.maxDepth ?? DEFAULT_MAX_DEPTH,
  };
}

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function isTokenKey(key: string): boolean {
  return (
    key === "authorization" ||
    key === "cookie" ||
    key === "setcookie" ||
    key === "session" ||
    key.endsWith("jwt") ||
    key.includes("token")
  );
}

function isApiKey(key: string): boolean {
  if (
    key === "password" ||
    key === "secret" ||
    key.includes("secret") ||
    key.includes("apikey") ||
    key.includes("privatekey")
  ) {
    return true;
  }

  return (
    key.endsWith("key") &&
    /api|deepgram|gemini|openai|resend|service|stripe|supabase/.test(key)
  );
}

function readObjectField(object: object, key: string): unknown {
  return (object as Record<string, unknown>)[key];
}

function getStringField(
  record: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasKeys(record: Record<string, unknown>): boolean {
  return Object.keys(record).length > 0;
}
