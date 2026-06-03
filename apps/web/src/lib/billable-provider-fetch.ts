import "server-only";

export type BillableProviderFetchInput = {
  fetchImpl: typeof fetch;
  url: RequestInfo | URL;
  init?: RequestInit;
  timeoutMs: number;
};

const DEFAULT_MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

export async function fetchBillableProvider(
  input: BillableProviderFetchInput,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), input.timeoutMs);

  try {
    return await input.fetchImpl(input.url, {
      ...(input.init ?? {}),
      signal: controller.signal,
    });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("Billable provider request timed out.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function billableResponseJsonRecord(
  response: Response,
  maxBytes = DEFAULT_MAX_RESPONSE_BYTES,
): Promise<Record<string, unknown>> {
  if (!response.body && typeof response.text !== "function") {
    const json = (response as Response & { json?: () => Promise<unknown> }).json;
    if (typeof json !== "function") return {};
    const parsed = await json.call(response);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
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
  if (!response.body) {
    const raw = await response.text();
    if (byteLength(raw) > maxBytes) {
      throw new Error("Billable provider response was too large.");
    }
    return raw;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new Error("Billable provider response was too large.");
    }
    chunks.push(value);
  }

  const buffer = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(buffer);
}

function byteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}
