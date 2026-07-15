#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export const MAX_PREVIEW_BYTES = 300 * 1024;
export const MAX_PREVIEW_EDGE = 1280;

const BUCKET = "walkthrough-assets";
const PAGE_SIZE = 500;
const QUALITY_STEPS = [82, 72, 62, 52, 42];
const EDGE_STEPS = [1280, 1152, 1024, 896];
const DEFINITIVE_PUBLICATION_ROLLBACK_CODES = new Set([
  "22023",
  "22P02",
  "23502",
  "23503",
  "23505",
  "23514",
  "42501",
  "55000",
]);

export function parseArgs(argv) {
  const options = { apply: false, limit: Number.POSITIVE_INFINITY };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--apply") {
      options.apply = true;
      continue;
    }
    if (arg === "--limit") {
      const value = argv[index + 1];
      index += 1;
      options.limit = positiveInteger(value, "--limit");
      continue;
    }
    if (arg.startsWith("--limit=")) {
      options.limit = positiveInteger(arg.slice("--limit=".length), "--limit");
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

export function buildPreviewStoragePath(source, previewId, version = "v1") {
  return [
    source.owner_id,
    source.walkthrough_id,
    "raster",
    previewId,
    version,
    "first-page.jpg",
  ]
    .map((part) => encodeURIComponent(part).replaceAll("%2F", "-"))
    .join("/");
}

export function parseJpegDimensions(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const sofMarkers = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce,
    0xcf,
  ]);
  let offset = 2;
  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset];
    offset += 1;
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 1 >= bytes.length) return null;
    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLength < 2 || offset + segmentLength > bytes.length) return null;
    if (sofMarkers.has(marker)) {
      if (segmentLength < 7) return null;
      const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
      const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
      return width > 0 && height > 0 ? { width, height } : null;
    }
    offset += segmentLength;
  }
  return null;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  loadLocalEnvironment();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.",
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const sources = await findPdfPreviewWork(supabase);
  const selected = sources.slice(0, options.limit);
  console.log(
    `${options.apply ? "APPLY" : "DRY RUN"}: ${selected.length} PDF preview(s) need work${
      selected.length !== sources.length ? ` (${sources.length} total)` : ""
    }.`,
  );

  if (!options.apply) {
    for (const source of selected) {
      console.log(
        `would ${source.preview ? "repair" : "backfill"} ${source.id} (${source.original_filename})`,
      );
    }
    console.log("No mutations made. Re-run with --apply to backfill.");
    return;
  }

  verifyExecutable("pdftoppm");
  let failed = 0;
  for (const source of selected) {
    try {
      const result = await backfillSource(supabase, source);
      console.log(`${result.status} ${source.id}${result.detail ? `: ${result.detail}` : ""}`);
    } catch (error) {
      failed += 1;
      console.error(`failed ${source.id}: ${errorMessage(error)}`);
    }
  }
  if (failed > 0) process.exitCode = 1;
}

export async function findPdfPreviewWork(supabase) {
  const sources = await fetchAllRows((from, to) =>
    supabase
      .from("floor_assets")
      .select(
        "id,owner_id,organization_id,walkthrough_id,floor_id,storage_path,original_filename",
      )
      .eq("kind", "source")
      .eq("format", "pdf")
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .range(from, to),
  );
  if (sources.length === 0) return [];

  const previewsBySourceId = new Map();
  for (let offset = 0; offset < sources.length; offset += 100) {
    const sourceIds = sources.slice(offset, offset + 100).map((row) => row.id);
    const { data, error } = await supabase
      .from("floor_assets")
      .select("id,source_asset_id,storage_path,width,height")
      .in("source_asset_id", sourceIds)
      .eq("kind", "raster")
      .eq("format", "jpeg")
      .eq("original_filename", "first-page.jpg")
      .is("deleted_at", null);
    if (error) throw new Error(`Could not inspect raster previews: ${error.message}`);
    for (const row of data ?? []) {
      if (!row.source_asset_id) continue;
      if (previewsBySourceId.has(row.source_asset_id)) {
        throw new Error(`Multiple JPEG previews reference PDF ${row.source_asset_id}.`);
      }
      previewsBySourceId.set(row.source_asset_id, row);
    }
  }

  const work = [];
  for (const source of sources) {
    const preview = previewsBySourceId.get(source.id) ?? null;
    if (!preview) {
      work.push({ ...source, preview: null });
      continue;
    }
    const validation = await validateStoredPreview(supabase, preview);
    if (!validation.ok) {
      work.push({ ...source, preview, repairReason: validation.reason });
      continue;
    }
    const { data: attestationCurrent, error: attestationError } = await supabase.rpc(
      "pdf_first_page_preview_attestation_current",
      {
        p_preview_asset_id: preview.id,
        p_storage_path: preview.storage_path,
      },
    );
    if (attestationError) {
      throw new Error(`Could not inspect preview attestation: ${attestationError.message}`);
    }
    if (attestationCurrent !== true) {
      work.push({
        ...source,
        preview,
        repairReason: "validated byte attestation is missing",
      });
    }
  }
  return work;
}

async function fetchAllRows(queryForRange) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await queryForRange(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`Supabase query failed: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

export async function backfillSource(
  supabase,
  source,
  dependencies = {},
) {
  const render = dependencies.renderFirstPageJpeg ?? renderFirstPageJpeg;
  const newId = dependencies.randomUUID ?? randomUUID;
  const { data: existing, error: existingError } = await supabase
    .from("floor_assets")
    .select("id,source_asset_id,storage_path,width,height")
    .eq("source_asset_id", source.id)
    .eq("kind", "raster")
    .eq("format", "jpeg")
    .eq("original_filename", "first-page.jpg")
    .is("deleted_at", null)
    .maybeSingle();
  if (existingError) throw new Error(`Preview recheck failed: ${existingError.message}`);
  if (existing) {
    const validation = await validateStoredPreview(supabase, existing);
    if (validation.ok) {
      await attestStoredPreview(supabase, source, existing, validation);
      return { status: "skipped", detail: "preview is valid" };
    }
  }

  const { data: sourceBlob, error: downloadError } = await supabase.storage
    .from(BUCKET)
    .download(source.storage_path, {}, { cache: "no-store" });
  if (downloadError || !sourceBlob) {
    throw new Error(`PDF download failed: ${downloadError?.message ?? "missing object"}`);
  }

  const rendered = render(
    Buffer.from(await sourceBlob.arrayBuffer()),
  );
  const previewId = existing?.id ?? newId();
  const previousStoragePath = existing?.storage_path ?? null;
  const storagePath = existing
    ? buildPreviewStoragePath(source, previewId, `v-${newId()}`)
    : buildPreviewStoragePath(source, previewId);
  const reservedRow = {
    id: previewId,
    owner_id: source.owner_id,
    organization_id: source.organization_id,
    walkthrough_id: source.walkthrough_id,
    floor_id: source.floor_id,
    client_id: newId(),
    version: 1,
    kind: "raster",
    format: "jpeg",
    storage_path: storagePath,
    original_filename: "first-page.jpg",
    width: rendered.width,
    height: rendered.height,
    source_asset_id: source.id,
  };

  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, rendered.bytes, {
      cacheControl: "31536000",
      contentType: "image/jpeg",
      upsert: false,
    });
  if (uploadError) {
    const cleanupError = await removeOrQueueCandidate(supabase, storagePath);
    throw new Error(
      `Preview upload failed: ${uploadError.message}${
        cleanupError ? `; cleanup failed: ${cleanupError.message}` : ""
      }`,
    );
  }

  const uploadedValidation = await validateStoredPreview(supabase, reservedRow);
  if (!uploadedValidation.ok) {
    const cleanupError = await removeOrQueueCandidate(supabase, storagePath);
    if (cleanupError) throw new Error(
      `Uploaded preview validation failed (${uploadedValidation.reason}); cleanup failed: ${cleanupError.message}`,
    );
    throw new Error(`Uploaded preview validation failed: ${uploadedValidation.reason}`);
  }

  const { data: rpcPreviousPath, error: publicationError } =
    await supabase.rpc("publish_pdf_first_page_preview_attestation", {
      p_preview_asset_id: previewId,
      p_source_asset_id: source.id,
      p_client_id: reservedRow.client_id,
      p_storage_path: storagePath,
      p_width: rendered.width,
      p_height: rendered.height,
      p_byte_size: uploadedValidation.byteSize,
      p_sha256: uploadedValidation.sha256,
      p_storage_version_token: uploadedValidation.storageVersionToken,
      p_expected_previous_storage_path: previousStoragePath,
    });
  let publishedPreviousPath = rpcPreviousPath;
  if (publicationError) {
    if (!DEFINITIVE_PUBLICATION_ROLLBACK_CODES.has(publicationError.code ?? "")) {
      const { data: publicationCurrent, error: confirmationError } =
        await supabase.rpc("pdf_first_page_preview_publication_current", {
          p_preview_asset_id: previewId,
          p_source_asset_id: source.id,
          p_storage_path: storagePath,
          p_storage_version_token: uploadedValidation.storageVersionToken,
          p_expected_previous_storage_path: previousStoragePath,
        });
      if (confirmationError || publicationCurrent !== true) {
        throw new Error(
          `Preview publication outcome is ambiguous; candidate preserved: ${
            confirmationError?.message ?? publicationError.message
          }`,
        );
      }
      publishedPreviousPath = previousStoragePath;
    } else {
      const cleanupError = await removeOrQueueCandidate(supabase, storagePath);
      throw new Error(
        `Preview publication failed: ${publicationError.message}${
          cleanupError ? `; cleanup failed: ${cleanupError.message}` : ""
        }`,
      );
    }
  }

  let cleanupPending = false;
  if (existing) {
    if (publishedPreviousPath !== previousStoragePath) {
      throw new Error("Preview publication returned an unexpected previous path.");
    }
    const oldCleanupError = await removeUploadedCandidate(
      supabase,
      previousStoragePath,
    );
    if (oldCleanupError) {
      cleanupPending = true;
    } else {
      const { data: acknowledged, error: acknowledgeError } = await supabase.rpc(
        "acknowledge_pdf_preview_object_cleanup",
        { p_storage_path: previousStoragePath },
      );
      cleanupPending = Boolean(acknowledgeError || acknowledged !== true);
    }
  }

  return {
    status: existing ? "repaired" : "created",
    detail: `${rendered.width}x${rendered.height}, ${rendered.bytes.length} bytes${
      cleanupPending ? "; old object cleanup pending" : ""
    }`,
  };
}

export async function validateStoredPreview(supabase, preview) {
  const { data: versions, error: versionError } = await supabase.rpc(
    "get_pdf_first_page_preview_storage_version_token",
    {
      p_storage_path: preview.storage_path,
    },
  );
  const version = versions?.[0];
  if (
    versionError ||
    !/^[0-9a-f]{64}$/.test(version?.storage_version_token ?? "")
  ) {
    return {
      ok: false,
      reason: versionError?.message ?? "storage object version is missing",
    };
  }
  const { data: blob, error } = await supabase.storage
    .from(BUCKET)
    .download(
      preview.storage_path,
      {
        cacheNonce: version.storage_version_token,
      },
      { cache: "no-store" },
    );
  if (error || !blob) {
    return { ok: false, reason: error?.message ?? "object is missing" };
  }
  const mimeType = blob.type.split(";")[0].trim().toLowerCase();
  if (mimeType !== "image/jpeg" || blob.size < 4 || blob.size > MAX_PREVIEW_BYTES) {
    return { ok: false, reason: "object is not a bounded JPEG" };
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (
    bytes[0] !== 0xff ||
    bytes[1] !== 0xd8 ||
    bytes.at(-2) !== 0xff ||
    bytes.at(-1) !== 0xd9
  ) {
    return { ok: false, reason: "object has invalid JPEG framing" };
  }
  const dimensions = parseJpegDimensions(bytes);
  if (
    !dimensions ||
    dimensions.width !== preview.width ||
    dimensions.height !== preview.height ||
    Math.max(dimensions.width, dimensions.height) > MAX_PREVIEW_EDGE
  ) {
    return { ok: false, reason: "object dimensions do not match its row" };
  }
  return {
    ok: true,
    byteSize: bytes.byteLength,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    storageVersionToken: version.storage_version_token,
  };
}

async function attestStoredPreview(supabase, source, preview, validation) {
  const { data, error } = await supabase.rpc("attest_pdf_first_page_preview_version", {
    p_preview_asset_id: preview.id,
    p_source_asset_id: source.id,
    p_storage_path: preview.storage_path,
    p_width: preview.width,
    p_height: preview.height,
    p_byte_size: validation.byteSize,
    p_sha256: validation.sha256,
    p_storage_version_token: validation.storageVersionToken,
  });
  if (error || data !== true) {
    throw new Error(
      `Preview attestation failed: ${error?.message ?? "attestation was not recorded"}`,
    );
  }
}

async function removeUploadedCandidate(supabase, storagePath) {
  const { error } = await supabase.storage
    .from(BUCKET)
    .remove([storagePath]);
  return error ?? null;
}

async function removeOrQueueCandidate(supabase, storagePath) {
  const cleanupError = await removeUploadedCandidate(supabase, storagePath);
  if (!cleanupError) return null;
  const { error: queueError } = await supabase.rpc(
    "enqueue_pdf_preview_object_cleanup",
    { p_storage_path: storagePath },
  );
  return queueError ?? null;
}

export function renderFirstPageJpeg(pdfBytes) {
  const directory = mkdtempSync(join(tmpdir(), "walkthru-pdf-preview-"));
  try {
    const pdfPath = join(directory, "source.pdf");
    const outputPrefix = join(directory, "first-page");
    const outputPath = `${outputPrefix}.jpg`;
    writeFileSync(pdfPath, pdfBytes);
    for (const edge of EDGE_STEPS) {
      for (const quality of QUALITY_STEPS) {
        rmSync(outputPath, { force: true });
        execFileSync(
          "pdftoppm",
          [
            "-f",
            "1",
            "-l",
            "1",
            "-singlefile",
            "-scale-to",
            String(edge),
            "-jpeg",
            "-jpegopt",
            `quality=${quality},optimize=y,progressive=y`,
            pdfPath,
            outputPrefix,
          ],
          { stdio: "pipe" },
        );
        if (!existsSync(outputPath)) continue;
        const bytes = readFileSync(outputPath);
        const dimensions = parseJpegDimensions(bytes);
        if (
          dimensions &&
          Math.max(dimensions.width, dimensions.height) <= MAX_PREVIEW_EDGE &&
          bytes.length <= MAX_PREVIEW_BYTES
        ) {
          return { bytes, ...dimensions };
        }
      }
    }
    throw new Error("First page could not be bounded to 300 KiB at 1280px or less.");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function loadLocalEnvironment() {
  const candidates = [
    resolve(process.cwd(), ".env.local"),
    resolve(process.cwd(), "apps/web/.env.local"),
    resolve(dirname(new URL(import.meta.url).pathname), "../apps/web/.env.local"),
  ];
  for (const filePath of candidates) {
    if (!existsSync(filePath)) continue;
    for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
      const match = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
      if (!match || process.env[match[1]] !== undefined) continue;
      process.env[match[1]] = match[2].trim().replace(/^(["'])(.*)\1$/, "$2");
    }
  }
}

function verifyExecutable(name) {
  try {
    execFileSync(name, ["-v"], { stdio: "ignore" });
  } catch {
    throw new Error(`${name} is required for --apply.`);
  }
}

function positiveInteger(value, flag) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error(`${flag} requires a positive integer.`);
  }
  return parsed;
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (invokedPath === import.meta.url) {
  main().catch((error) => {
    console.error(errorMessage(error));
    process.exitCode = 1;
  });
}
