import "server-only";

export type BillableProviderFetchInput = {
  fetchImpl: typeof fetch;
  url: RequestInfo | URL;
  init?: RequestInit;
  timeoutMs: number;
};

const DEFAULT_MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const PROVIDER_TIMEOUT_MESSAGE = "Billable provider request timed out.";

/** Names a timeout, so the person is told that and not just "failed" (#836). */
export function thrownProviderFailure(error: unknown): { kind: "provider_timeout" } | undefined {
  return error instanceof Error && error.message === PROVIDER_TIMEOUT_MESSAGE
    ? { kind: "provider_timeout" }
    : undefined;
}

type ActiveDeadline = {
  signal: AbortSignal;
  timedOut: () => boolean;
  cleanup: () => void;
};

// Keep the same abort deadline active from request start through full response
// body parsing (#629), so a provider that sends 200 headers and stalls on the
// body still trips the configured timeout and cancels the stream.
const responseDeadlines = new WeakMap<Response, ActiveDeadline>();

export async function fetchBillableProvider(
  input: BillableProviderFetchInput,
): Promise<Response> {
  const controller = new AbortController();
  let didTimeout = false;
  const callerSignal = input.init?.signal;
  const forwardCallerAbort = () => {
    if (!controller.signal.aborted) {
      controller.abort(callerSignal?.reason);
    }
  };
  if (callerSignal) {
    if (callerSignal.aborted) {
      forwardCallerAbort();
    } else {
      callerSignal.addEventListener("abort", forwardCallerAbort, { once: true });
    }
  }
  const timeout = setTimeout(() => {
    didTimeout = true;
    controller.abort(new Error(PROVIDER_TIMEOUT_MESSAGE));
  }, input.timeoutMs);
  (timeout as { unref?: () => void }).unref?.();

  let cleaned = false;
  let trackedResponse: Response | null = null;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    clearTimeout(timeout);
    callerSignal?.removeEventListener("abort", forwardCallerAbort);
    if (trackedResponse) responseDeadlines.delete(trackedResponse);
  };

  try {
    const response = await input.fetchImpl(input.url, {
      ...(input.init ?? {}),
      signal: controller.signal,
    });
    if (didTimeout || controller.signal.aborted) {
      await response.body?.cancel(controller.signal.reason).catch(() => {});
      cleanup();
      throw new Error(PROVIDER_TIMEOUT_MESSAGE);
    }
    trackedResponse = response;
    responseDeadlines.set(response, {
      signal: controller.signal,
      timedOut: () => didTimeout,
      cleanup,
    });
    return response;
  } catch (error) {
    cleanup();
    if (didTimeout || controller.signal.aborted) {
      throw new Error(PROVIDER_TIMEOUT_MESSAGE);
    }
    throw error;
  }
}

/**
 * Clears any active request deadline and cancels an unread response stream.
 * Call when discarding a fetchBillableProvider() response without reading its body.
 */
export function releaseBillableResponse(response: Response): void {
  const deadline = responseDeadlines.get(response);
  deadline?.cleanup();
  const body = response.body;
  if (body && !response.bodyUsed && !body.locked && typeof body.cancel === "function") {
    try {
      void body.cancel().catch(() => {});
    } catch {
      // Best-effort cleanup for discarded response bodies.
    }
  }
}

export async function billableResponseJsonRecord(
  response: Response,
  maxBytes = DEFAULT_MAX_RESPONSE_BYTES,
): Promise<Record<string, unknown>> {
  if (!response.body && typeof response.text !== "function") {
    const deadline = responseDeadlines.get(response);
    try {
      const json = (response as Response & { json?: () => Promise<unknown> }).json;
      if (typeof json !== "function") return {};
      const parsed = await raceWithDeadline(() => json.call(response), deadline);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } finally {
      deadline?.cleanup();
    }
  }

  const raw = await billableResponseText(response, maxBytes);
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export async function billableResponseText(
  response: Response,
  maxBytes = DEFAULT_MAX_RESPONSE_BYTES,
): Promise<string> {
  const deadline = responseDeadlines.get(response);
  try {
    if (deadline?.timedOut() || deadline?.signal.aborted) {
      await response.body?.cancel(deadline.signal.reason).catch(() => {});
      throw new Error(PROVIDER_TIMEOUT_MESSAGE);
    }

    if (!response.body) {
      const raw = await raceWithDeadline(() => response.text(), deadline);
      if (byteLength(raw) > maxBytes) {
        throw new Error("Billable provider response was too large.");
      }
      return raw;
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;

    let rejectOnAbort: ((error: Error) => void) | null = null;
    const abortPromise = deadline
      ? new Promise<never>((_, reject) => {
          rejectOnAbort = reject;
        })
      : null;
    const onAbort = () => {
      rejectOnAbort?.(new Error(PROVIDER_TIMEOUT_MESSAGE));
      void reader.cancel(deadline?.signal.reason).catch(() => {});
    };
    if (deadline) {
      if (deadline.signal.aborted) {
        onAbort();
      } else {
        deadline.signal.addEventListener("abort", onAbort, { once: true });
      }
    }

    try {
      while (true) {
        const readPromise = reader.read();
        const { done, value } = abortPromise
          ? await Promise.race([readPromise, abortPromise])
          : await readPromise;
        if (deadline?.timedOut() || deadline?.signal.aborted) {
          throw new Error(PROVIDER_TIMEOUT_MESSAGE);
        }
        if (done) break;
        if (!value) continue;
        received += value.byteLength;
        if (received > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error("Billable provider response was too large.");
        }
        chunks.push(value);
      }
    } catch (error) {
      if (deadline?.timedOut() || deadline?.signal.aborted) {
        await reader.cancel(deadline.signal.reason).catch(() => {});
        throw new Error(PROVIDER_TIMEOUT_MESSAGE);
      }
      throw error;
    } finally {
      deadline?.signal.removeEventListener("abort", onAbort);
    }

    const buffer = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      buffer.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder().decode(buffer);
  } finally {
    deadline?.cleanup();
  }
}

async function raceWithDeadline<T>(
  work: () => Promise<T>,
  deadline: ActiveDeadline | undefined,
): Promise<T> {
  if (!deadline) return work();
  if (deadline.timedOut() || deadline.signal.aborted) {
    throw new Error(PROVIDER_TIMEOUT_MESSAGE);
  }
  let onAbort: (() => void) | null = null;
  const abortPromise = new Promise<never>((_, reject) => {
    onAbort = () => reject(new Error(PROVIDER_TIMEOUT_MESSAGE));
    deadline.signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    return await Promise.race([work(), abortPromise]);
  } catch (error) {
    if (deadline.timedOut() || deadline.signal.aborted) {
      throw new Error(PROVIDER_TIMEOUT_MESSAGE);
    }
    throw error;
  } finally {
    if (onAbort) deadline.signal.removeEventListener("abort", onAbort);
  }
}

function byteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}
