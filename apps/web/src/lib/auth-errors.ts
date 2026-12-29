// Timeout and error classification helpers for Supabase Auth calls.
// Separates real invalid-credential responses from transient 5xx, gateway
// timeout, and network failures so outages never tell the user their password
// is wrong or leave sign-in hanging indefinitely.

export const AUTH_REQUEST_TIMEOUT_MS = 15_000;
export const AUTH_AUX_TIMEOUT_MS = 4_000;
export const SESSION_CHECK_TIMEOUT_MS = 10_000;

export const SIGN_IN_INVALID_CREDENTIALS_MESSAGE =
  "Email or password is incorrect.";
/** Survey's words (authFlow.js). GoTrue says this only once the password was right. */
export const EMAIL_NOT_CONFIRMED_MESSAGE =
  "Confirm your email first: open the link we sent you, then sign in.";
export const SIGN_IN_TIMEOUT_MESSAGE =
  "Sign-in timed out — please try again.";
export const SIGN_IN_UNAVAILABLE_MESSAGE =
  "Sign-in is temporarily unavailable. Please try again in a moment.";
export const SESSION_CHECK_UNAVAILABLE_MESSAGE =
  "Could not reach the sign-in service to verify your session. Please try again.";

export class AuthTimeoutError extends Error {
  readonly isAuthTimeout = true;

  constructor(message = "Auth request timed out") {
    super(message);
    this.name = "AuthTimeoutError";
  }
}

type ErrorLike = {
  name?: unknown;
  message?: unknown;
  status?: unknown;
  code?: unknown;
  error_code?: unknown;
  cause?: unknown;
  isAuthTimeout?: unknown;
};

function asErrorLike(error: unknown): ErrorLike | null {
  if (!error || typeof error !== "object") return null;
  return error as ErrorLike;
}

function numericStatus(error: ErrorLike | null): number | null {
  if (!error) return null;
  const raw = error.status;
  return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
}

const TRANSIENT_CODES = new Set([
  "over_request_rate_limit",
  "request_timeout",
  "unexpected_failure",
  "hook_timeout",
  "hook_timeout_after_retry",
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_SOCKET",
]);

const TIMEOUT_MESSAGE_PATTERN =
  /\btimed?\s*out\b|\btimeout\b|\baborted\b|\b504\b|gateway\s*timeout/i;

const TRANSIENT_MESSAGE_PATTERN =
  /fetch\s*failed|failed\s*to\s*fetch|network\s*error|networkerror|econnreset|econnrefused|etimedout|enotfound|service\s*unavailable|bad\s*gateway|gateway\s*timeout|temporarily\s*unavailable|upstream\s*request|internal\s*server\s*error|\b500\b|\b502\b|\b503\b|\b504\b/i;

export function isAuthTimeoutError(error: unknown): boolean {
  if (error instanceof AuthTimeoutError) return true;
  const info = asErrorLike(error);
  if (!info) return false;
  if (info.isAuthTimeout === true) return true;
  const name = typeof info.name === "string" ? info.name : "";
  if (
    name === "AuthTimeoutError" ||
    name === "TimeoutError" ||
    name === "AbortError"
  ) {
    return true;
  }
  const status = numericStatus(info);
  if (status === 408 || status === 504 || status === 524) return true;
  const code = String(info.code ?? info.error_code ?? "");
  if (
    code === "request_timeout" ||
    code === "hook_timeout" ||
    code === "hook_timeout_after_retry" ||
    code === "ETIMEDOUT" ||
    code === "UND_ERR_CONNECT_TIMEOUT" ||
    code === "UND_ERR_HEADERS_TIMEOUT" ||
    code === "UND_ERR_BODY_TIMEOUT"
  ) {
    return true;
  }
  const message = typeof info.message === "string" ? info.message : "";
  if (TIMEOUT_MESSAGE_PATTERN.test(message)) return true;
  return info.cause ? isAuthTimeoutError(info.cause) : false;
}

export function isAuthTransientServiceError(error: unknown): boolean {
  if (isAuthTimeoutError(error)) return true;
  if (error instanceof TypeError) return true;
  const info = asErrorLike(error);
  if (!info) return false;

  const name = typeof info.name === "string" ? info.name : "";
  // Supabase wraps network failures and 5xx/52x responses as
  // AuthRetryableFetchError, and non-JSON gateway HTML error pages as
  // AuthUnknownError.
  if (name === "AuthRetryableFetchError" || name === "AuthUnknownError") {
    return true;
  }

  const status = numericStatus(info);
  if (status !== null && (status === 0 || status === 408 || status === 429 || status >= 500)) {
    return true;
  }

  const code = String(info.code ?? info.error_code ?? "");
  if (code && TRANSIENT_CODES.has(code)) return true;

  const message = typeof info.message === "string" ? info.message : "";
  if (TRANSIENT_MESSAGE_PATTERN.test(message)) return true;

  return info.cause ? isAuthTransientServiceError(info.cause) : false;
}

// Thrown while reading the session itself: a cookie or token that is not one.
const UNREADABLE_SESSION_PATTERN = /base64-?url|utf-8 sequence|invalid alg claim/i;

/**
 * True only when Supabase refused this session or it can't be read: the person
 * is signed out. Every other failure of a session check is an outage. That
 * covers plain runtime errors too, such as Cloudflare cancelling a request,
 * which used to pass for a sign-out and drop people on the sign-in page.
 */
export function isSessionRejectedError(error: unknown): boolean {
  if (error instanceof SyntaxError) return true;
  if (isAuthTransientServiceError(error)) return false;
  const info = asErrorLike(error);
  if (!info) return false;
  if (info.name === "AuthSessionMissingError" || info.name === "AuthInvalidJwtError") {
    return true;
  }
  const status = numericStatus(info);
  if (status !== null) return status === 400 || status === 401 || status === 403 || status === 404;
  return typeof info.message === "string" && UNREADABLE_SESSION_PATTERN.test(info.message);
}

/**
 * Plain-English message for password sign-in failures. Never leaks raw
 * backend error strings and never blames the user's email or password for a
 * backend outage or timeout.
 */
export function signInErrorMessage(error: unknown): string {
  if (isAuthTimeoutError(error)) return SIGN_IN_TIMEOUT_MESSAGE;
  if (isAuthTransientServiceError(error)) return SIGN_IN_UNAVAILABLE_MESSAGE;
  const info = asErrorLike(error);
  if (info?.code === "email_not_confirmed" || /^email not confirmed$/i.test(String(info?.message ?? ""))) {
    return EMAIL_NOT_CONFIRMED_MESSAGE;
  }
  return SIGN_IN_INVALID_CREDENTIALS_MESSAGE;
}

/**
 * Races an auth call against a bounded deadline so a hung backend cannot pin
 * the server action or request indefinitely.
 */
export async function withAuthTimeout<T>(
  promise: PromiseLike<T>,
  timeoutMs: number = AUTH_REQUEST_TIMEOUT_MS,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new AuthTimeoutError());
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

/**
 * Wraps `fetch` with an `AbortController` timeout so stalled upstream Supabase
 * HTTP connections are aborted promptly rather than hanging for minutes.
 */
export function createTimeoutFetch(
  timeoutMs: number,
  baseFetch: typeof fetch = fetch,
): typeof fetch {
  return async (input, init) => {
    const controller = new AbortController();
    let timedOut = false;
    const callerSignal = init?.signal;

    const onCallerAbort = () => {
      controller.abort(callerSignal?.reason);
    };

    if (callerSignal) {
      if (callerSignal.aborted) {
        controller.abort(callerSignal.reason);
      } else {
        callerSignal.addEventListener("abort", onCallerAbort, { once: true });
      }
    }

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new AuthTimeoutError());
    }, timeoutMs);

    try {
      return await baseFetch(input, { ...init, signal: controller.signal });
    } catch (error) {
      if (timedOut) throw new AuthTimeoutError();
      throw error;
    } finally {
      clearTimeout(timer);
      callerSignal?.removeEventListener("abort", onCallerAbort);
    }
  };
}
