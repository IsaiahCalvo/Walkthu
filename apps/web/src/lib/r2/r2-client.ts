import "server-only";

import { createHash } from "node:crypto";

// Cloudflare R2 (any S3-compatible store) with AWS Signature V4, using only
// fetch and Web Crypto. Ported from Survey's supabase/functions/_shared/r2.js.
//
// Environment, all four required, else R2 is off:
//   R2_ENDPOINT           https://<account id>.r2.cloudflarestorage.com
//   R2_BUCKET             the private bucket the copies go into
//   R2_ACCESS_KEY_ID      an R2 API token's access key (Object Read & Write)
//   R2_SECRET_ACCESS_KEY  its secret
// Optional:
//   R2_REGION             'auto' for R2; MinIO wants 'us-east-1'

export type R2Config = {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
};

type FetchImpl = typeof fetch;

const encoder = new TextEncoder();
const EMPTY_SHA256 =
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
export const UNSIGNED_PAYLOAD = "UNSIGNED-PAYLOAD";

export function r2ConfigFromEnv(
  get: (name: string) => string | undefined = (name) => process.env[name],
): R2Config | null {
  const read = (name: string) => String(get(name) ?? "").trim();
  const endpoint = read("R2_ENDPOINT").replace(/\/+$/, "");
  const bucket = read("R2_BUCKET");
  const accessKeyId = read("R2_ACCESS_KEY_ID");
  const secretAccessKey = read("R2_SECRET_ACCESS_KEY");
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;
  if (!/^https?:\/\//.test(endpoint)) return null;
  return {
    endpoint,
    bucket,
    accessKeyId,
    secretAccessKey,
    region: read("R2_REGION") || "auto",
  };
}

// RFC 3986 encoding, as SigV4 wants it ('/' kept in object keys).
const encodeRfc3986 = (value: string) =>
  encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
const encodeKey = (key: string) =>
  String(key).split("/").map(encodeRfc3986).join("/");

const hex = (buffer: ArrayBuffer) =>
  [...new Uint8Array(buffer)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

type Bytes = Uint8Array | ArrayBuffer;

async function sha256Hex(data: string | Bytes) {
  const bytes = typeof data === "string" ? encoder.encode(data) : data;
  return hex(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
}

async function hmac(key: string | ArrayBuffer, data: string) {
  const raw = typeof key === "string" ? encoder.encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    raw as BufferSource,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(data));
}

async function signingKey(secret: string, date: string, region: string) {
  const kDate = await hmac(`AWS4${secret}`, date);
  const kRegion = await hmac(kDate, region);
  const kService = await hmac(kRegion, "s3");
  return hmac(kService, "aws4_request");
}

const amzDate = (now: Date) =>
  now.toISOString().replace(/[:-]|\.\d{3}/g, "");

function canonicalQuery(query: Record<string, string>) {
  return Object.keys(query)
    .sort()
    .map((k) => `${encodeRfc3986(k)}=${encodeRfc3986(String(query[k]))}`)
    .join("&");
}

async function sign(input: {
  config: R2Config;
  method: string;
  key: string | null;
  query: Record<string, string>;
  headers: Record<string, string>;
  payloadHash: string;
  now: Date;
}) {
  const { config, method, key, query, headers, payloadHash, now } = input;
  const url = new URL(
    `${config.endpoint}/${encodeRfc3986(config.bucket)}${
      key == null ? "" : `/${encodeKey(key)}`
    }`,
  );
  const stamp = amzDate(now);
  const date = stamp.slice(0, 8);
  const scope = `${date}/${config.region}/s3/aws4_request`;
  const allHeaders: Record<string, string> = { ...headers, host: url.host };
  const names = Object.keys(allHeaders).map((n) => n.toLowerCase()).sort();
  const lower = Object.fromEntries(
    Object.entries(allHeaders).map(([n, v]) => [
      n.toLowerCase(),
      String(v).trim(),
    ]),
  );
  const canonicalRequest = [
    method,
    url.pathname,
    canonicalQuery(query),
    names.map((n) => `${n}:${lower[n]}\n`).join(""),
    names.join(";"),
    payloadHash,
  ].join("\n");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    stamp,
    scope,
    await sha256Hex(canonicalRequest),
  ].join("\n");
  const signature = hex(
    await hmac(
      await signingKey(config.secretAccessKey, date, config.region),
      stringToSign,
    ),
  );
  return { url, scope, signedHeaders: names.join(";"), signature };
}

// A link anyone holding it can GET (with Range) until it runs out.
export async function presignGet(
  config: R2Config,
  key: string,
  { expiresIn = 300, now = new Date() }: { expiresIn?: number; now?: Date } = {},
) {
  const stamp = amzDate(now);
  const query: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${config.accessKeyId}/${stamp.slice(0, 8)}/${config.region}/s3/aws4_request`,
    "X-Amz-Date": stamp,
    "X-Amz-Expires": String(expiresIn),
    "X-Amz-SignedHeaders": "host",
  };
  const { url, signature } = await sign({
    config,
    method: "GET",
    key,
    query,
    headers: {},
    payloadHash: UNSIGNED_PAYLOAD,
    now,
  });
  return `${url.origin}${url.pathname}?${canonicalQuery(query)}&X-Amz-Signature=${signature}`;
}

type R2RequestOptions = {
  query?: Record<string, string>;
  headers?: Record<string, string>;
  body?: BodyInit | null;
  fetchImpl?: FetchImpl;
  now?: Date;
};

// One signed server-side call. A body that is not a string or bytes is sent
// unsigned (UNSIGNED-PAYLOAD), which R2 accepts over HTTPS.
export async function r2Request(
  config: R2Config,
  method: string,
  key: string | null,
  {
    query = {},
    headers = {},
    body,
    fetchImpl = fetch,
    now = new Date(),
  }: R2RequestOptions = {},
) {
  let payloadHash = EMPTY_SHA256;
  if (
    typeof body === "string" ||
    body instanceof Uint8Array ||
    body instanceof ArrayBuffer
  ) {
    payloadHash = await sha256Hex(body);
  } else if (body != null) {
    payloadHash = UNSIGNED_PAYLOAD;
  }
  const signedHeaders = {
    ...headers,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate(now),
  };
  const { url, scope, signedHeaders: names, signature } = await sign({
    config,
    method,
    key,
    query,
    headers: signedHeaders,
    payloadHash,
    now,
  });
  const qs = canonicalQuery(query);
  return fetchImpl(`${url.origin}${url.pathname}${qs ? `?${qs}` : ""}`, {
    method,
    headers: {
      ...signedHeaders,
      Authorization: `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${names}, Signature=${signature}`,
    },
    body: body ?? undefined,
  });
}

export async function deleteObject(
  config: R2Config,
  key: string,
  opts: R2RequestOptions = {},
) {
  const res = await r2Request(config, "DELETE", key, opts);
  // S3 answers 204 for a key that was never there too.
  if (!res.ok && res.status !== 404) throw new Error(`R2 DELETE ${res.status}`);
  await res.body?.cancel();
}

const xmlEscape = (s: string) =>
  String(s).replace(
    /[<>&'"]/g,
    (c) =>
      ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[
        c
      ]!,
  );
const xmlValue = (xml: string, tag: string) =>
  xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`))?.[1] ?? null;

// Parts R2 needs to be the same size (all but the last) and at least 5 MiB.
export const PART_SIZE = 8 * 1024 * 1024;

async function readExactly(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  carry: Uint8Array,
  size: number,
) {
  const chunks = carry.length ? [carry] : [];
  let length = carry.length;
  while (length < size) {
    const { value, done } = await reader.read();
    if (done) break;
    chunks.push(value);
    length += value.byteLength;
  }
  const all = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    all.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const cut = Math.min(size, length);
  return { part: all.subarray(0, cut), rest: all.subarray(cut) };
}

// Streams `body` into `key`, holding at most two parts in memory. Small files
// are one PUT; larger ones a multipart upload.
export async function putObjectStream(
  config: R2Config,
  key: string,
  body: ReadableStream<Uint8Array>,
  {
    contentType = "application/octet-stream",
    fetchImpl = fetch,
  }: { contentType?: string; fetchImpl?: FetchImpl } = {},
) {
  const reader = body.getReader();
  const { part, rest } = await readExactly(reader, new Uint8Array(0), PART_SIZE);
  const next = await readExactly(reader, rest, PART_SIZE);
  if (next.part.byteLength === 0) {
    const res = await r2Request(config, "PUT", key, {
      headers: { "content-type": contentType },
      body: part,
      fetchImpl,
    });
    if (!res.ok) throw new Error(`R2 PUT ${res.status}`);
    await res.body?.cancel();
    return { size: part.byteLength };
  }

  const created = await r2Request(config, "POST", key, {
    query: { uploads: "" },
    headers: { "content-type": contentType },
    fetchImpl,
  });
  if (!created.ok) throw new Error(`R2 multipart start ${created.status}`);
  const uploadId = xmlValue(await created.text(), "UploadId");
  if (!uploadId) throw new Error("R2 multipart start: no UploadId");
  const etags: string[] = [];
  let size = 0;
  try {
    let current = part;
    let pending = next;
    for (let partNumber = 1; current.byteLength > 0; partNumber += 1) {
      const res = await r2Request(config, "PUT", key, {
        query: { partNumber: String(partNumber), uploadId },
        body: current,
        fetchImpl,
      });
      if (!res.ok) throw new Error(`R2 part ${partNumber} ${res.status}`);
      await res.body?.cancel();
      etags.push(res.headers.get("etag") ?? "");
      size += current.byteLength;
      current = pending.part;
      pending = current.byteLength
        ? await readExactly(reader, pending.rest, PART_SIZE)
        : pending;
    }
    const xml = `<CompleteMultipartUpload>${etags
      .map(
        (etag, i) =>
          `<Part><PartNumber>${i + 1}</PartNumber><ETag>${xmlEscape(etag)}</ETag></Part>`,
      )
      .join("")}</CompleteMultipartUpload>`;
    const done = await r2Request(config, "POST", key, {
      query: { uploadId },
      body: xml,
      fetchImpl,
    });
    const text = await done.text();
    // S3 can answer 200 with an <Error> body here.
    if (!done.ok || text.includes("<Error>")) {
      throw new Error(`R2 multipart finish ${done.status}`);
    }
    return { size };
  } catch (error) {
    await r2Request(config, "DELETE", key, { query: { uploadId }, fetchImpl })
      .then((r) => r.body?.cancel())
      .catch(() => {});
    throw error;
  }
}

// Lets browsers stream the presigned links (pdf.js range requests, audio
// seeking) from the web app and the mobile apps. The links carry no cookie or
// token beyond their own signature, so '*' grants nothing extra.
export async function putBucketCors(
  config: R2Config,
  { fetchImpl = fetch }: { fetchImpl?: FetchImpl } = {},
) {
  const xml =
    "<CORSConfiguration><CORSRule>" +
    "<AllowedOrigin>*</AllowedOrigin><AllowedMethod>GET</AllowedMethod><AllowedMethod>HEAD</AllowedMethod>" +
    "<AllowedHeader>range</AllowedHeader>" +
    "<ExposeHeader>Content-Length</ExposeHeader><ExposeHeader>Content-Range</ExposeHeader>" +
    "<ExposeHeader>Accept-Ranges</ExposeHeader><ExposeHeader>ETag</ExposeHeader>" +
    "<MaxAgeSeconds>3600</MaxAgeSeconds></CORSRule></CORSConfiguration>";
  const md5 = createHash("md5").update(xml).digest("base64");
  const res = await r2Request(config, "PUT", null, {
    query: { cors: "" },
    headers: { "content-md5": md5 },
    body: xml,
    fetchImpl,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`R2 PUT cors ${res.status}: ${text.slice(0, 200)}`);
}

export const r2KeyForStoragePath = (path: string) =>
  `walkthrough-assets/${String(path).replace(/^\/+/, "")}`;
