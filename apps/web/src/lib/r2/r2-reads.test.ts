import { describe, expect, it, vi } from "vitest";
import {
  PROXY_FETCH_READ_OPS,
  type R2ReadDeps,
  type R2StatusRow,
  copyToR2,
  copyWriteOps,
  createR2ReadResolver,
  linkReadOps,
  r2ReadsEnabled,
  resolveR2ProxyReadUrl,
  resolveR2ReadUrls,
} from "./r2-reads";

vi.mock("next/server", () => ({
  after: () => {
    throw new Error("outside a request");
  },
}));

const config = {
  endpoint: "https://acct.r2.cloudflarestorage.com",
  bucket: "b",
  accessKeyId: "AKIDEXAMPLE",
  secretAccessKey: "secret",
  region: "auto",
};

type Call = { fn: string; args: Record<string, unknown> };

function makeDeps(
  options: {
    status?: R2StatusRow[] | "error" | "hang";
    reserve?: boolean;
    claim?: boolean;
  } = {},
) {
  const calls: Call[] = [];
  const background: (() => Promise<unknown>)[] = [];
  const ledger = {
    rpc: (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      if (fn === "r2_read_status") {
        if (options.status === "hang") return new Promise(() => {});
        if (options.status === "error") {
          return Promise.resolve({ data: null, error: { message: "boom" } });
        }
        return Promise.resolve({ data: options.status ?? [], error: null });
      }
      if (fn === "r2_reserve") {
        return Promise.resolve({ data: options.reserve ?? true, error: null });
      }
      if (fn === "r2_claim_copy") {
        return Promise.resolve({ data: options.claim ?? true, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
  };
  const deps: R2ReadDeps = {
    config,
    ledger: () => ledger as unknown as ReturnType<R2ReadDeps["ledger"]>,
    download: async () =>
      new Response("hello", {
        headers: { etag: '"v1"', "content-length": "5", "content-type": "audio/mp4" },
      }),
    background: (task) => background.push(task),
    log: () => {},
    fetchImpl: (async () => new Response(null, { status: 200 })) as unknown as typeof fetch,
    now: () => new Date("2026-11-12T00:00:00Z"),
    timeoutMs: 20,
  };
  return { deps, calls, background };
}

const row = (overrides: Partial<R2StatusRow> = {}): R2StatusRow => ({
  path: "w/1/a.m4a",
  storage_etag: '"v1"',
  storage_size: 5,
  copy_ready: false,
  copy_claimed: false,
  ...overrides,
});

describe("r2ReadsEnabled", () => {
  it("needs R2_READS=on", () => {
    expect(r2ReadsEnabled(() => "on")).toBe(true);
    expect(r2ReadsEnabled(() => "ON ")).toBe(true);
    expect(r2ReadsEnabled(() => undefined)).toBe(false);
    expect(r2ReadsEnabled(() => "true")).toBe(false);
  });
});

describe("resolveR2ReadUrls", () => {
  it("does nothing when R2 is off", async () => {
    const { deps, calls } = makeDeps();
    const links = await resolveR2ReadUrls(["w/1/a.m4a"], 900, { ...deps, config: null });
    expect(links.size).toBe(0);
    expect(calls).toHaveLength(0);
  });

  it("signs a link for a current copy after reserving its reads", async () => {
    const { deps, calls, background } = makeDeps({
      status: [row({ copy_ready: true, storage_size: 600_000 })],
    });
    const links = await resolveR2ReadUrls(["w/1/a.m4a"], 900, deps);
    expect(links.get("w/1/a.m4a")).toMatch(
      /^https:\/\/acct\.r2\.cloudflarestorage\.com\/b\/walkthrough-assets\/w\/1\/a\.m4a\?.*X-Amz-Expires=900/,
    );
    expect(calls.find((c) => c.fn === "r2_reserve")?.args).toEqual({
      p_class_a: 0,
      p_class_b: linkReadOps(600_000),
    });
    expect(background).toHaveLength(0);
  });

  it("falls back when the reads are over the cap", async () => {
    const { deps } = makeDeps({ status: [row({ copy_ready: true })], reserve: false });
    expect((await resolveR2ReadUrls(["w/1/a.m4a"], 900, deps)).size).toBe(0);
  });

  it("falls back on a status error or a slow answer", async () => {
    for (const status of ["error", "hang"] as const) {
      const { deps } = makeDeps({ status });
      expect((await resolveR2ReadUrls(["w/1/a.m4a"], 900, deps)).size).toBe(0);
    }
  });

  it("starts a background copy for a missing copy, but not one already copying", async () => {
    const { deps, background } = makeDeps({
      status: [row(), row({ path: "w/1/b.pdf", copy_claimed: true })],
    });
    const links = await resolveR2ReadUrls(["w/1/a.m4a", "w/1/b.pdf"], 900, deps);
    expect(links.size).toBe(0);
    expect(background).toHaveLength(1);
  });

  it("skips paths Storage does not hold and unsafe paths", async () => {
    const { deps, background, calls } = makeDeps({
      status: [row({ storage_etag: null, storage_size: null })],
    });
    await resolveR2ReadUrls(["w/1/a.m4a", "../x", "/abs"], 900, deps);
    expect(calls[0].args).toEqual({ p_paths: ["w/1/a.m4a"] });
    expect(background).toHaveLength(0);
  });
});

describe("createR2ReadResolver", () => {
  it("batches one tick of lookups into one status call", async () => {
    const { deps, calls } = makeDeps({
      status: [row({ copy_ready: true }), row({ path: "w/1/b.pdf", copy_ready: true })],
    });
    const resolve = createR2ReadResolver(300, () => deps);
    const [a, b] = await Promise.all([resolve("w/1/a.m4a"), resolve("w/1/b.pdf")]);
    expect(a).toContain("/walkthrough-assets/w/1/a.m4a?");
    expect(b).toContain("/walkthrough-assets/w/1/b.pdf?");
    expect(calls.filter((c) => c.fn === "r2_read_status")).toHaveLength(1);
    expect(calls.filter((c) => c.fn === "r2_reserve")).toHaveLength(1);
  });
});

describe("resolveR2ProxyReadUrl", () => {
  it("reserves at most PROXY_FETCH_READ_OPS regardless of file size", async () => {
    const { deps, calls } = makeDeps({
      status: [row({ copy_ready: true, storage_size: 20 * 1024 * 1024 })],
    });
    const url = await resolveR2ProxyReadUrl("w/1/a.m4a", 300, deps);
    expect(url).toMatch(
      /^https:\/\/acct\.r2\.cloudflarestorage\.com\/b\/walkthrough-assets\/w\/1\/a\.m4a\?.*X-Amz-Expires=300/,
    );
    expect(calls.find((c) => c.fn === "r2_reserve")?.args).toEqual({
      p_class_a: 0,
      p_class_b: PROXY_FETCH_READ_OPS,
    });
  });

  it("starts a background copy on miss and returns null when over budget", async () => {
    const miss = makeDeps({ status: [row({ copy_ready: false })] });
    expect(await resolveR2ProxyReadUrl("w/1/a.m4a", 120, miss.deps)).toBeNull();
    expect(miss.background).toHaveLength(1);

    const capped = makeDeps({
      status: [row({ copy_ready: true })],
      reserve: false,
    });
    expect(await resolveR2ProxyReadUrl("w/1/a.m4a", 120, capped.deps)).toBeNull();
  });
});

describe("copyToR2", () => {
  it("claims, copies and records the source ETag", async () => {
    const { deps, calls } = makeDeps();
    const outcome = await copyToR2("w/1/a.m4a", { etag: "v1", size: 5 }, config, deps);
    expect(outcome).toBe("copied");
    expect(calls.find((c) => c.fn === "r2_claim_copy")?.args).toEqual({
      p_path: "w/1/a.m4a",
      p_bytes: 5,
      p_class_a: copyWriteOps(5),
    });
    expect(calls.find((c) => c.fn === "r2_finish_copy")?.args).toEqual({
      p_path: "w/1/a.m4a",
      p_ok: true,
      p_etag: "v1",
      p_size: 5,
    });
  });

  it("does not copy without a claim", async () => {
    const { deps, calls } = makeDeps({ claim: false });
    const download = vi.fn(deps.download);
    expect(
      await copyToR2("w/1/a.m4a", { etag: "v1", size: 5 }, config, { ...deps, download }),
    ).toBe("not_claimed");
    expect(download).not.toHaveBeenCalled();
    expect(calls.some((c) => c.fn === "r2_finish_copy")).toBe(false);
  });

  it("gives the claim back when the download fails", async () => {
    const { deps, calls } = makeDeps();
    const outcome = await copyToR2("w/1/a.m4a", { etag: "v1", size: 5 }, config, {
      ...deps,
      download: async () => new Response(null, { status: 404 }),
    });
    expect(outcome).toBe("download_404");
    expect(calls.find((c) => c.fn === "r2_finish_copy")?.args).toMatchObject({
      p_ok: false,
      p_etag: null,
    });
  });

  it("refuses bytes that do not match what Storage reported", async () => {
    const { deps } = makeDeps();
    expect(
      await copyToR2("w/1/a.m4a", { etag: "v1", size: 9 }, config, deps),
    ).toBe("size_mismatch");
  });
});

describe("downloadStorageBlobViaR2", () => {
  it("verifies RLS via createSignedUrl first and serves bytes from R2 without hitting Supabase download", async () => {
    const { downloadStorageBlobViaR2 } = await import("./r2-reads");
    const createSignedUrl = vi.fn(async () => ({
      data: { signedUrl: "https://supabase.test/signed/preview.jpg" },
      error: null,
    }));
    const download = vi.fn();
    const resolveProxyUrl = vi.fn(async () => "https://r2.test/presigned/preview.jpg");
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => {
      expect(String(url)).toBe("https://r2.test/presigned/preview.jpg");
      return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      });
    }) as unknown as typeof fetch;

    const result = await downloadStorageBlobViaR2({
      bucket: { createSignedUrl, download },
      storagePath: "floors/first-page.jpg",
      resolveProxyUrl,
      fetchImpl,
    });

    expect(createSignedUrl).toHaveBeenCalledWith("floors/first-page.jpg", 300);
    expect(resolveProxyUrl).toHaveBeenCalledWith("floors/first-page.jpg", 300);
    expect(download).not.toHaveBeenCalled();
    expect(result.error).toBeNull();
    expect(new Uint8Array(await result.data!.arrayBuffer())).toEqual(
      new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
    );
  });

  it("fails closed without touching R2 when createSignedUrl denies access", async () => {
    const { downloadStorageBlobViaR2 } = await import("./r2-reads");
    const createSignedUrl = vi.fn(async () => ({
      data: null,
      error: { message: "Forbidden" },
    }));
    const download = vi.fn();
    const resolveProxyUrl = vi.fn();

    const result = await downloadStorageBlobViaR2({
      bucket: { createSignedUrl, download },
      storagePath: "floors/secret.jpg",
      resolveProxyUrl,
    });

    expect(result.data).toBeNull();
    expect(result.error).toEqual({ message: "Forbidden" });
    expect(resolveProxyUrl).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it("falls back to the signed Storage URL when R2 misses or returns non-OK", async () => {
    const { downloadStorageBlobViaR2 } = await import("./r2-reads");
    const createSignedUrl = vi.fn(async () => ({
      data: { signedUrl: "https://supabase.test/signed/doc.txt" },
      error: null,
    }));
    const download = vi.fn();
    const resolveProxyUrl = vi.fn(async () => "https://r2.test/presigned/doc.txt");
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).startsWith("https://r2.test/")) {
        return new Response(null, { status: 503 });
      }
      return new Response("hello transcript", { status: 200 });
    }) as unknown as typeof fetch;

    const result = await downloadStorageBlobViaR2({
      bucket: { createSignedUrl, download },
      storagePath: "transcripts/t1.txt",
      resolveProxyUrl,
      fetchImpl,
    });

    expect(result.error).toBeNull();
    expect(await result.data!.text()).toBe("hello transcript");
    expect(download).not.toHaveBeenCalled();
  });
});
