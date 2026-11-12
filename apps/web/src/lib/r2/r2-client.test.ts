import { describe, expect, it } from "vitest";
import {
  PART_SIZE,
  presignGet,
  putObjectStream,
  r2ConfigFromEnv,
  r2KeyForStoragePath,
  r2Request,
} from "./r2-client";

const config = {
  endpoint: "https://acct.r2.cloudflarestorage.com",
  bucket: "b",
  accessKeyId: "AKIDEXAMPLE",
  secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
  region: "auto",
};

function streamOf(bytes: Uint8Array, chunk = 1024 * 1024) {
  let offset = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.length) return controller.close();
      controller.enqueue(bytes.subarray(offset, offset + chunk));
      offset += chunk;
    },
  });
}

describe("r2ConfigFromEnv", () => {
  it("is off unless all four values are set and the endpoint is a URL", () => {
    const env: Record<string, string> = {
      R2_ENDPOINT: "https://acct.r2.cloudflarestorage.com/",
      R2_BUCKET: "b",
      R2_ACCESS_KEY_ID: "id",
      R2_SECRET_ACCESS_KEY: "secret",
    };
    expect(r2ConfigFromEnv((n) => env[n])).toEqual({
      endpoint: "https://acct.r2.cloudflarestorage.com",
      bucket: "b",
      accessKeyId: "id",
      secretAccessKey: "secret",
      region: "auto",
    });
    expect(r2ConfigFromEnv((n) => (n === "R2_BUCKET" ? "" : env[n]))).toBeNull();
    expect(
      r2ConfigFromEnv((n) => (n === "R2_ENDPOINT" ? "acct.example" : env[n])),
    ).toBeNull();
  });
});

describe("presignGet", () => {
  it("matches an independent SigV4 implementation", async () => {
    // Expected signature computed with a separate stdlib Python SigV4 script.
    const url = new URL(
      await presignGet(config, r2KeyForStoragePath("u 1/a.m4a"), {
        expiresIn: 900,
        now: new Date("2026-11-12T00:00:00Z"),
      }),
    );
    expect(url.origin).toBe("https://acct.r2.cloudflarestorage.com");
    expect(url.pathname).toBe("/b/walkthrough-assets/u%201/a.m4a");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("900");
    expect(url.searchParams.get("X-Amz-Credential")).toBe(
      "AKIDEXAMPLE/20261112/auto/s3/aws4_request",
    );
    expect(url.searchParams.get("X-Amz-Signature")).toBe(
      "fce8098c8e780410d714c1a2125e7f2ce7f61d95c7deed401968fd275093929d",
    );
  });
});

describe("r2Request", () => {
  it("signs server calls with an Authorization header", async () => {
    let seen: RequestInit | undefined;
    await r2Request(config, "DELETE", "k", {
      fetchImpl: (async (_url: string, init: RequestInit) => {
        seen = init;
        return new Response(null, { status: 204 });
      }) as unknown as typeof fetch,
    });
    const headers = seen?.headers as Record<string, string>;
    expect(headers.Authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=[a-z0-9;-]+, Signature=[0-9a-f]{64}$/,
    );
  });
});

describe("putObjectStream", () => {
  it("sends a small file as one PUT with its content type", async () => {
    const calls: { url: string; method?: string; headers: Record<string, string> }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, method: init.method, headers: init.headers as Record<string, string> });
      return new Response(null, { status: 200 });
    }) as unknown as typeof fetch;
    const result = await putObjectStream(config, "k", streamOf(new Uint8Array(10)), {
      contentType: "audio/mp4",
      fetchImpl,
    });
    expect(result.size).toBe(10);
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("PUT");
    expect(calls[0].headers["content-type"]).toBe("audio/mp4");
  });

  it("uses a multipart upload past one part", async () => {
    const methods: string[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      const u = new URL(url);
      methods.push(`${init.method} ${[...u.searchParams.keys()].join(",")}`);
      if (init.method === "POST" && u.searchParams.has("uploads")) {
        return new Response("<InitiateMultipartUploadResult><UploadId>up1</UploadId></InitiateMultipartUploadResult>");
      }
      if (init.method === "PUT") {
        return new Response(null, { status: 200, headers: { etag: '"e"' } });
      }
      return new Response("<CompleteMultipartUploadResult/>");
    }) as unknown as typeof fetch;
    const size = PART_SIZE * 2 + 5;
    const result = await putObjectStream(config, "k", streamOf(new Uint8Array(size)), { fetchImpl });
    expect(result.size).toBe(size);
    expect(methods).toEqual([
      "POST uploads",
      "PUT partNumber,uploadId",
      "PUT partNumber,uploadId",
      "PUT partNumber,uploadId",
      "POST uploadId",
    ]);
  });
});
