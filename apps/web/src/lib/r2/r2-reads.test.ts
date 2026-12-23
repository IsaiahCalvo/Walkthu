import { describe, expect, it, vi } from "vitest";
import {
  MAX_BACKGROUND_COPIES_PER_REQUEST,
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
  stableLinkTiming,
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
    // A database from before r2_open_reads.
    old?: boolean;
  } = {},
) {
  const calls: Call[] = [];
  const background: (() => Promise<unknown>)[] = [];
  const ledger = {
    rpc: (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      if (fn === "r2_open_reads" && options.old) {
        return Promise.resolve({ data: null, error: { code: "PGRST202", message: "not found" } });
      }
      if (fn === "r2_open_reads" || fn === "r2_read_status") {
        if (options.status === "hang") return new Promise(() => {});
        if (options.status === "error") {
          return Promise.resolve({ data: null, error: { message: "boom" } });
        }
        const reserved = fn === "r2_open_reads" ? { reserved: options.reserve ?? true } : {};
        return Promise.resolve({
          data: (options.status ?? []).map((status) => ({ ...status, ...reserved })),
          error: null,
        });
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

  it("signs a link for a current copy with one call that also counts its reads", async () => {
    const { deps, calls, background } = makeDeps({
      status: [row({ copy_ready: true, storage_size: 600_000 })],
    });
    const links = await resolveR2ReadUrls(["w/1/a.m4a"], 900, deps);
    expect(links.get("w/1/a.m4a")).toMatch(
      /^https:\/\/acct\.r2\.cloudflarestorage\.com\/b\/walkthrough-assets\/w\/1\/a\.m4a\?.*X-Amz-Expires=900/,
    );
    expect(calls).toEqual([
      {
        fn: "r2_open_reads",
        args: { p_paths: ["w/1/a.m4a"], p_chunk_bytes: 256 * 1024, p_extra_ops: 4 },
      },
    ]);
    expect(background).toHaveLength(0);
  });

  it("asks a database without the joined call the older way", async () => {
    const status = [row({ copy_ready: true, storage_size: 600_000 })];
    const { deps, calls } = makeDeps({ status, old: true });
    expect((await resolveR2ReadUrls(["w/1/a.m4a"], 900, deps)).size).toBe(1);
    expect(calls.map((c) => c.fn)).toEqual(["r2_open_reads", "r2_read_status", "r2_reserve"]);
    expect(calls[2].args).toEqual({ p_class_a: 0, p_class_b: linkReadOps(600_000) });

    const full = makeDeps({ status, old: true, reserve: false });
    expect((await resolveR2ReadUrls(["w/1/a.m4a"], 900, full.deps)).size).toBe(0);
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

  it("copies a bounded few per request, smallest first, one after another", async () => {
    const sizes = [900, 50, 700, 10, 300, 20];
    const { deps, background, calls } = makeDeps({
      status: sizes.map((size, i) => row({ path: `w/1/f${i}.jpg`, storage_size: size })),
      claim: false,
    });
    await resolveR2ReadUrls(sizes.map((_, i) => `w/1/f${i}.jpg`), 900, deps);
    expect(background).toHaveLength(1);
    await background[0]();
    const claimed = calls
      .filter((c) => c.fn === "r2_claim_copy")
      .map((c) => c.args.p_bytes);
    expect(claimed).toEqual([10, 20, 50, 300].slice(0, MAX_BACKGROUND_COPIES_PER_REQUEST));
  });

  it("skips paths Storage does not hold and unsafe paths", async () => {
    const { deps, background, calls } = makeDeps({
      status: [row({ storage_etag: null, storage_size: null })],
    });
    await resolveR2ReadUrls(["w/1/a.m4a", "../x", "/abs"], 900, deps);
    expect(calls[0].args.p_paths).toEqual(["w/1/a.m4a"]);
    expect(background).toHaveLength(0);
  });
});

describe("createR2ReadResolver", () => {
  it("batches one tick of lookups into one call", async () => {
    const { deps, calls } = makeDeps({
      status: [row({ copy_ready: true }), row({ path: "w/1/b.pdf", copy_ready: true })],
    });
    const resolve = createR2ReadResolver(300, () => deps);
    const [a, b] = await Promise.all([resolve("w/1/a.m4a"), resolve("w/1/b.pdf")]);
    expect(a).toContain("/walkthrough-assets/w/1/a.m4a?");
    expect(b).toContain("/walkthrough-assets/w/1/b.pdf?");
    expect(calls.map((c) => c.fn)).toEqual(["r2_open_reads"]);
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
    expect(calls[0].args).toMatchObject({
      p_chunk_bytes: null,
      p_extra_ops: PROXY_FETCH_READ_OPS,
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

  it("copies the bytes it just fetched on a miss, with no second Storage download", async () => {
    const { downloadStorageBlobViaR2 } = await import("./r2-reads");
    const jpeg = new Uint8Array([0xff, 0xd8, 0x01, 0xff, 0xd9]);
    const { deps, background, calls } = makeDeps({
      status: [row({ path: "w/1/first-page.jpg", storage_size: jpeg.byteLength })],
    });
    const download = vi.fn(deps.download);
    const puts: string[] = [];
    const r2Fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
      puts.push(`${init?.method} ${String(url)}`);
      return new Response(null, { status: 200 });
    }) as unknown as typeof fetch;
    const fetchImpl = vi.fn(async () =>
      new Response(jpeg, { status: 200, headers: { etag: '"v1"', "content-type": "image/jpeg" } }),
    ) as unknown as typeof fetch;

    const result = await downloadStorageBlobViaR2({
      bucket: {
        createSignedUrl: async () => ({ data: { signedUrl: "https://supabase.test/s" }, error: null }),
        download: vi.fn(),
      },
      storagePath: "w/1/first-page.jpg",
      deps: { ...deps, download, fetchImpl: r2Fetch },
      fetchImpl,
    });

    expect(result.error).toBeNull();
    expect(new Uint8Array(await result.data!.arrayBuffer())).toEqual(jpeg);
    expect(background).toHaveLength(1);
    await background[0]();
    expect(download).not.toHaveBeenCalled();
    expect(puts).toHaveLength(1);
    expect(puts[0]).toMatch(/^PUT https:\/\/acct\.r2\.cloudflarestorage\.com\/b\/walkthrough-assets\/w\/1\/first-page\.jpg/);
    expect(calls.find((c) => c.fn === "r2_finish_copy")?.args).toEqual({
      p_path: "w/1/first-page.jpg",
      p_ok: true,
      p_etag: "v1",
      p_size: jpeg.byteLength,
    });
  });

  it("serves a current copy from R2 and never fetches Storage bytes", async () => {
    const { downloadStorageBlobViaR2 } = await import("./r2-reads");
    const { deps, background } = makeDeps({
      status: [row({ path: "w/1/first-page.jpg", copy_ready: true })],
    });
    const fetched: string[] = [];
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => {
      fetched.push(String(url));
      return new Response("r2 bytes", { status: 200 });
    }) as unknown as typeof fetch;
    const result = await downloadStorageBlobViaR2({
      bucket: {
        createSignedUrl: async () => ({ data: { signedUrl: "https://supabase.test/s" }, error: null }),
        download: vi.fn(),
      },
      storagePath: "w/1/first-page.jpg",
      deps,
      fetchImpl,
    });
    expect(await result.data!.text()).toBe("r2 bytes");
    expect(fetched).toHaveLength(1);
    expect(fetched[0]).toMatch(/^https:\/\/acct\.r2\.cloudflarestorage\.com\//);
    expect(background).toHaveLength(0);
  });
});

describe("stableLinkTiming", () => {
  it("gives a versioned file the same link for a whole window, live at least the TTL", async () => {
    const path = "org/w/source/a1/v3/plan.pdf";
    const a = stableLinkTiming(path, 300, new Date("2026-12-16T10:00:10Z"));
    const b = stableLinkTiming(path, 300, new Date("2026-12-16T10:04:59Z"));
    expect(a.now.toISOString()).toBe("2026-12-16T10:00:00.000Z");
    expect(b.now.toISOString()).toBe(a.now.toISOString());
    expect(a.expiresIn).toBe(600);
    // Handed out at the end of the window, it still lives the full TTL.
    const end = new Date("2026-12-16T10:04:59Z").getTime();
    expect(a.now.getTime() + a.expiresIn * 1000 - end).toBeGreaterThanOrEqual(300 * 1000 - 1000);

    const { deps } = makeDeps({ status: [row({ path, copy_ready: true })] });
    const first = await resolveR2ReadUrls([path], 300, { ...deps, now: () => new Date("2026-12-16T10:00:10Z") });
    const second = await resolveR2ReadUrls([path], 300, { ...deps, now: () => new Date("2026-12-16T10:04:00Z") });
    expect(first.get(path)).toBe(second.get(path));
  });

  it("leaves files that can change in place on the plain TTL", () => {
    const now = new Date("2026-12-16T10:00:10Z");
    expect(stableLinkTiming("w/1/a.m4a", 300, now)).toEqual({ expiresIn: 300, now });
    expect(stableLinkTiming("w/1/av3/x.pdf", 300, now)).toEqual({ expiresIn: 300, now });
  });
});

describe("createStorageBlobReader", () => {
  const paths = Array.from({ length: 30 }, (_, index) => `w/${index}.pdf`);

  it("asks once for every link, then reads each file with one call", async () => {
    const { createStorageBlobReader } = await import("./r2-reads");
    const { deps, calls } = makeDeps();
    const createSignedUrls = vi.fn(async (list: string[]) => ({
      data: list.map((path) => ({ path, signedUrl: `https://supabase.test/${path}`, error: null })),
      error: null,
    }));
    const createSignedUrl = vi.fn();
    const download = vi.fn();
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => new Response(String(url))) as unknown as typeof fetch;
    const read = createStorageBlobReader({
      bucket: { createSignedUrl, createSignedUrls, download },
      storagePaths: paths,
      deps,
      fetchImpl,
    });
    const results = await Promise.all(paths.map(read));
    expect(await results[29].data!.text()).toBe("https://supabase.test/w/29.pdf");
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(calls.length).toBeLessThanOrEqual(2);
    expect(fetchImpl).toHaveBeenCalledTimes(30);
    expect(createSignedUrl).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it("refuses a file Storage would not sign", async () => {
    const { createStorageBlobReader } = await import("./r2-reads");
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const read = createStorageBlobReader({
      bucket: {
        createSignedUrl: vi.fn(),
        createSignedUrls: async () => ({
          data: [
            { path: "w/0.pdf", signedUrl: "https://supabase.test/w/0.pdf", error: null },
            { path: "w/1.pdf", signedUrl: "", error: "Object not found" },
          ],
          error: null,
        }),
        download: vi.fn(),
      },
      storagePaths: ["w/0.pdf", "w/1.pdf"],
      deps: makeDeps().deps,
      fetchImpl,
    });
    expect((await read("w/1.pdf")).data).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
