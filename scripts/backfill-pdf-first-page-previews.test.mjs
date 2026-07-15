import assert from "node:assert/strict";
import test from "node:test";
import {
  backfillSource,
  buildPreviewStoragePath,
  findPdfPreviewWork,
  parseArgs,
  parseJpegDimensions,
} from "./backfill-pdf-first-page-previews.mjs";

test("backfill is dry-run by default and requires explicit --apply", () => {
  assert.deepEqual(parseArgs([]), {
    apply: false,
    limit: Number.POSITIVE_INFINITY,
  });
  assert.deepEqual(parseArgs(["--apply", "--limit=2"]), {
    apply: true,
    limit: 2,
  });
  assert.throws(() => parseArgs(["--apply-now"]), /Unknown argument/);
});

test("preview storage paths use a new versioned raster object", () => {
  assert.equal(
    buildPreviewStoragePath(
      {
        owner_id: "owner/id",
        walkthrough_id: "walk 1",
      },
      "preview-1",
    ),
    "owner-id/walk%201/raster/preview-1/v1/first-page.jpg",
  );
});

test("JPEG dimensions are read from a start-of-frame segment", () => {
  const bytes = jpegBytes();
  assert.deepEqual(parseJpegDimensions(bytes), { width: 984, height: 1280 });
  assert.equal(parseJpegDimensions(Uint8Array.from([0, 1, 2, 3])), null);
});

test("uploads and validates before publishing the preview row while ignoring other raster derivatives", async () => {
  const source = sourceRow();
  const fake = createBackfillFake({
    rows: [
      {
        id: "kal-353-raster",
        source_asset_id: source.id,
        kind: "raster",
        format: "pdf",
        storage_path: "owner/walk/raster/pdf-derivative.pdf",
        width: null,
        height: null,
        deleted_at: null,
      },
      {
        id: "other-jpeg-raster",
        source_asset_id: source.id,
        kind: "raster",
        format: "jpeg",
        storage_path: "owner/walk/raster/page-2.jpg",
        original_filename: "rendered-page-2.jpg",
        width: 984,
        height: 1280,
        deleted_at: null,
      },
    ],
  });
  const ids = ["preview-1", "client-1"];

  const result = await backfillSource(fake.client, source, {
    renderFirstPageJpeg: () => ({
      bytes: jpegBytes(),
      width: 984,
      height: 1280,
    }),
    randomUUID: () => ids.shift(),
  });

  assert.equal(result.status, "created");
  assert.ok(operationIndex(fake.operations, "upload") < operationIndex(fake.operations, "insert"));
  assert.ok(
    fake.operations.findIndex(
      (operation) => operation.type === "download" && operation.path.includes("first-page.jpg"),
    ) < operationIndex(fake.operations, "insert"),
  );
  assert.deepEqual(
    fake.queryFilters.find((filters) =>
      filters.some(([column]) => column === "source_asset_id"),
    ),
    [
      ["source_asset_id", source.id],
      ["kind", "raster"],
      ["format", "jpeg"],
      ["original_filename", "first-page.jpg"],
      ["deleted_at", null],
    ],
  );
  const previewRows = fake.rows.filter(
    (row) =>
      row.format === "jpeg" && row.original_filename === "first-page.jpg",
  );
  assert.equal(previewRows.length, 1);
  assert.equal(previewRows[0].source_asset_id, source.id);
});

test("does not create a live preview row when a new preview upload fails", async () => {
  const fake = createBackfillFake({ uploadError: { message: "network failed" } });

  await assert.rejects(
    backfillSource(fake.client, sourceRow(), {
      renderFirstPageJpeg: () => ({
        bytes: jpegBytes(),
        width: 984,
        height: 1280,
      }),
      randomUUID: sequentialIds("preview-2", "client-2"),
    }),
    /Preview upload failed: network failed/,
  );

  assert.deepEqual(
    fake.operations.filter((operation) =>
      ["insert", "upload", "remove", "delete"].includes(operation.type),
    ).map((operation) => operation.type),
    ["upload", "remove"],
  );
  assert.equal(fake.rows.some((row) => row.format === "jpeg"), false);
});

test("queues an ambiguous upload when both upload and immediate removal report failure", async () => {
  const candidatePath =
    "owner/walk/raster/preview-ambiguous/v1/first-page.jpg";
  const fake = createBackfillFake({
    uploadError: { message: "connection reset after write" },
    uploadWritesBeforeError: true,
    removeErrors: new Map([
      [candidatePath, { message: "cleanup connection reset" }],
    ]),
  });

  await assert.rejects(
    backfillSource(fake.client, sourceRow(), {
      renderFirstPageJpeg: () => ({
        bytes: jpegBytes(),
        width: 984,
        height: 1280,
      }),
      randomUUID: sequentialIds("preview-ambiguous", "client-ambiguous"),
    }),
    /Preview upload failed: connection reset after write/,
  );

  assert.ok(fake.objects.has(candidatePath));
  assert.deepEqual(
    fake.operations.find(
      (operation) => operation.name === "enqueue_pdf_preview_object_cleanup",
    ),
    {
      type: "rpc",
      name: "enqueue_pdf_preview_object_cleanup",
      args: { p_storage_path: candidatePath },
    },
  );
});

test("durably queues a validated candidate when publishing a new preview row fails", async () => {
  const fake = createBackfillFake({
    insertError: { message: "row insert failed" },
    removeErrors: new Map([
      [
        "owner/walk/raster/preview-insert-failed/v1/first-page.jpg",
        { message: "storage unavailable" },
      ],
    ]),
  });

  await assert.rejects(
    backfillSource(fake.client, sourceRow(), {
      renderFirstPageJpeg: () => ({
        bytes: jpegBytes(),
        width: 984,
        height: 1280,
      }),
      randomUUID: sequentialIds("preview-insert-failed", "client-insert-failed"),
    }),
    /Preview publication failed: row insert failed/,
  );

  assert.deepEqual(
    fake.operations.find(
      (operation) => operation.name === "enqueue_pdf_preview_object_cleanup",
    ),
    {
      type: "rpc",
      name: "enqueue_pdf_preview_object_cleanup",
      args: {
        p_storage_path:
          "owner/walk/raster/preview-insert-failed/v1/first-page.jpg",
      },
    },
  );
});

test("durably queues an uploaded candidate whose byte validation fails", async () => {
  const candidatePath =
    "owner/walk/raster/preview-invalid/v1/first-page.jpg";
  const fake = createBackfillFake({
    removeErrors: new Map([
      [candidatePath, { message: "storage unavailable" }],
    ]),
  });

  await assert.rejects(
    backfillSource(fake.client, sourceRow(), {
      renderFirstPageJpeg: () => ({
        bytes: Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]),
        width: 984,
        height: 1280,
      }),
      randomUUID: sequentialIds("preview-invalid", "client-invalid"),
    }),
    /Uploaded preview validation failed/,
  );

  assert.deepEqual(
    fake.operations.find(
      (operation) => operation.name === "enqueue_pdf_preview_object_cleanup",
    ),
    {
      type: "rpc",
      name: "enqueue_pdf_preview_object_cleanup",
      args: { p_storage_path: candidatePath },
    },
  );
});

test("repairs a JPEG reservation whose object is missing", async () => {
  const source = sourceRow();
  const preview = {
    id: "preview-existing",
    source_asset_id: source.id,
    kind: "raster",
    format: "jpeg",
    original_filename: "first-page.jpg",
    storage_path: "owner/walk/raster/preview-existing/v1/first-page.jpg",
    width: 1,
    height: 1,
    deleted_at: null,
  };
  const fake = createBackfillFake({ rows: [preview] });

  const result = await backfillSource(fake.client, source, {
    renderFirstPageJpeg: () => ({
      bytes: jpegBytes(),
      width: 984,
      height: 1280,
    }),
    randomUUID: sequentialIds("repair-version"),
  });

  assert.equal(result.status, "repaired");
  assert.deepEqual(
    fake.operations.filter((operation) =>
      ["update", "remove", "upload"].includes(operation.type),
    ).map((operation) => operation.type),
    ["upload", "update", "remove"],
  );
  assert.equal(preview.width, 984);
  assert.equal(preview.height, 1280);
  assert.notEqual(preview.storage_path, "owner/walk/raster/preview-existing/v1/first-page.jpg");
  assert.match(preview.storage_path, /repair-version/);
  assert.ok(fake.objects.has(preview.storage_path));
});

test("keeps the old live repair row and object untouched when the new upload fails", async () => {
  const source = sourceRow();
  const oldPath = "owner/walk/raster/preview-existing/v1/first-page.jpg";
  const preview = existingPreview(source, oldPath);
  const oldObject = new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])], {
    type: "image/jpeg",
  });
  const fake = createBackfillFake({
    rows: [preview],
    objects: new Map([[oldPath, oldObject]]),
    uploadError: { message: "network failed" },
  });

  await assert.rejects(
    backfillSource(fake.client, source, {
      renderFirstPageJpeg: () => ({ bytes: jpegBytes(), width: 984, height: 1280 }),
      randomUUID: sequentialIds("repair-failed"),
    }),
    /Preview upload failed: network failed/,
  );

  assert.equal(preview.storage_path, oldPath);
  assert.equal(preview.width, 1);
  assert.equal(fake.objects.get(oldPath), oldObject);
  assert.equal(fake.operations.some((operation) => operation.type === "update"), false);
  assert.equal(
    fake.operations.some(
      (operation) =>
        operation.type === "remove" && operation.paths.includes(oldPath),
    ),
    false,
  );
});

test("switches the repair row atomically before best-effort old-object cleanup", async () => {
  const source = sourceRow();
  const oldPath = "owner/walk/raster/preview-existing/v1/first-page.jpg";
  const preview = existingPreview(source, oldPath);
  const fake = createBackfillFake({
    rows: [preview],
    removeErrors: new Map([[oldPath, { message: "cleanup unavailable" }]]),
  });

  const result = await backfillSource(fake.client, source, {
    renderFirstPageJpeg: () => ({ bytes: jpegBytes(), width: 984, height: 1280 }),
    randomUUID: sequentialIds("repair-live"),
  });

  assert.equal(result.status, "repaired");
  assert.match(result.detail, /old object cleanup pending/);
  assert.match(preview.storage_path, /repair-live/);
  assert.ok(fake.objects.has(preview.storage_path));
  assert.ok(operationIndex(fake.operations, "update") < operationIndex(fake.operations, "remove"));
  assert.deepEqual(
    fake.operations.find(
      (operation) => operation.name === "enqueue_pdf_preview_object_cleanup",
    ),
    {
      type: "rpc",
      name: "enqueue_pdf_preview_object_cleanup",
      args: { p_storage_path: oldPath },
    },
  );
});

test("removes only the candidate when the atomic repair switch matches no row", async () => {
  const source = sourceRow();
  const oldPath = "owner/walk/raster/preview-existing/v1/first-page.jpg";
  const preview = existingPreview(source, oldPath);
  const oldObject = new Blob([jpegBytes()], { type: "image/jpeg" });
  const fake = createBackfillFake({
    rows: [preview],
    objects: new Map([[oldPath, oldObject]]),
    updateMatches: false,
  });

  await assert.rejects(
    backfillSource(fake.client, source, {
      renderFirstPageJpeg: () => ({ bytes: jpegBytes(), width: 984, height: 1280 }),
      randomUUID: sequentialIds("repair-lost-race"),
    }),
    /matched no live preview row/i,
  );

  assert.equal(preview.storage_path, oldPath);
  assert.equal(fake.objects.get(oldPath), oldObject);
  const uploaded = fake.operations.find((operation) => operation.type === "upload");
  assert.ok(uploaded);
  assert.deepEqual(
    fake.operations.filter((operation) => operation.type === "remove"),
    [{ type: "remove", paths: [uploaded.path] }],
  );
});

test("verifies stored bytes and dimensions before skipping a preview", async () => {
  const source = sourceRow();
  const preview = {
    id: "preview-valid",
    source_asset_id: source.id,
    kind: "raster",
    format: "jpeg",
    original_filename: "first-page.jpg",
    storage_path: "owner/walk/raster/preview-valid/v1/first-page.jpg",
    width: 984,
    height: 1280,
    deleted_at: null,
  };
  const fake = createBackfillFake({
    rows: [preview],
    objects: new Map([
      [
        preview.storage_path,
        new Blob([jpegBytes()], { type: "image/jpeg" }),
      ],
    ]),
  });

  const result = await backfillSource(fake.client, source, {
    renderFirstPageJpeg: () => {
      throw new Error("valid previews must not be rerendered");
    },
  });

  assert.deepEqual(result, { status: "skipped", detail: "preview is valid" });
  assert.equal(fake.operations.some((operation) => operation.type === "upload"), false);
  assert.equal(
    fake.operations.filter((operation) => operation.type === "download").length,
    1,
  );
  assert.deepEqual(
    fake.operations.find((operation) => operation.type === "download"),
    {
      type: "download",
      path: preview.storage_path,
      options: {
        cacheNonce:
          "00000000-0000-4000-8000-000000000001:2026-07-15T00:00:00.000Z",
      },
      parameters: { cache: "no-store" },
    },
  );
});

test("selects a valid preview when its byte attestation is missing", async () => {
  const source = sourceRow();
  const preview = {
    id: "preview-valid-unattested",
    source_asset_id: source.id,
    kind: "raster",
    format: "jpeg",
    original_filename: "first-page.jpg",
    storage_path: "owner/walk/raster/preview-valid-unattested/v1/first-page.jpg",
    width: 984,
    height: 1280,
    deleted_at: null,
  };
  const fake = createBackfillFake({
    rows: [{ ...source, kind: "source", format: "pdf", deleted_at: null }, preview],
    objects: new Map([
      [preview.storage_path, new Blob([jpegBytes()], { type: "image/jpeg" })],
    ]),
    attestationCurrent: false,
  });

  const work = await findPdfPreviewWork(fake.client);

  assert.equal(work.length, 1);
  assert.equal(work[0].id, source.id);
  assert.equal(work[0].preview.id, preview.id);
  assert.match(work[0].repairReason, /attestation is missing/);
});

function jpegBytes() {
  return Uint8Array.from([
    0xff,
    0xd8,
    0xff,
    0xe0,
    0x00,
    0x04,
    0x00,
    0x00,
    0xff,
    0xc0,
    0x00,
    0x0b,
    0x08,
    0x05,
    0x00,
    0x03,
    0xd8,
    0x03,
    0x01,
    0x11,
    0x00,
    0xff,
    0xd9,
  ]);
}

function sourceRow() {
  return {
    id: "source-pdf",
    owner_id: "owner",
    organization_id: null,
    walkthrough_id: "walk",
    floor_id: "floor",
    storage_path: "owner/walk/source/source-pdf/v1/floor.pdf",
    original_filename: "floor.pdf",
  };
}

function existingPreview(source, storagePath) {
  return {
    id: "preview-existing",
    source_asset_id: source.id,
    kind: "raster",
    format: "jpeg",
    original_filename: "first-page.jpg",
    storage_path: storagePath,
    width: 1,
    height: 1,
    deleted_at: null,
  };
}

function sequentialIds(...ids) {
  return () => ids.shift();
}

function operationIndex(operations, type) {
  return operations.findIndex((operation) => operation.type === type);
}

function createBackfillFake({
  rows = [],
  objects = new Map(),
  uploadError = null,
  uploadWritesBeforeError = false,
  updateError = null,
  updateMatches = true,
  insertError = null,
  removeErrors = new Map(),
  attestationCurrent = true,
} = {}) {
  const operations = [];
  const queryFilters = [];

  function matchingRows(filters) {
    return rows.filter((row) =>
      filters.every(([column, value]) =>
        value instanceof Set
          ? value.has(row[column])
          : value === null ? row[column] == null : row[column] === value,
      ),
    );
  }

  function mutationChain(type, payload) {
    const filters = [];
    let resultPromise;
    function execute() {
      if (resultPromise) return resultPromise;
      operations.push({ type, payload, filters: [...filters] });
      const matches = type === "update" && !updateMatches
        ? []
        : matchingRows(filters);
      if (type === "update" && !updateError) {
        for (const row of matches) Object.assign(row, payload);
      } else if (type === "delete") {
        for (let index = rows.length - 1; index >= 0; index -= 1) {
          if (matches.includes(rows[index])) rows.splice(index, 1);
        }
      }
      resultPromise = Promise.resolve({
        data: type === "update" && matches.length === 1
          ? { id: matches[0].id }
          : null,
        error: type === "update" ? updateError : null,
      });
      return resultPromise;
    }
    const chain = {
      eq(column, value) {
        filters.push([column, value]);
        return chain;
      },
      is(column, value) {
        filters.push([column, value]);
        return chain;
      },
      select() {
        return chain;
      },
      maybeSingle() {
        return execute();
      },
      then(resolve, reject) {
        return execute().then(resolve, reject);
      },
    };
    return chain;
  }

  const client = {
    async rpc(name, args) {
      operations.push({ type: "rpc", name, args });
      if (name === "get_pdf_first_page_preview_storage_version") {
        return {
          data: [{
            storage_object_id: "00000000-0000-4000-8000-000000000001",
            storage_updated_at: "2026-07-15T00:00:00.000Z",
            storage_metadata: { eTag: "validated-bytes" },
          }],
          error: null,
        };
      }
      if (name === "pdf_first_page_preview_attestation_current") {
        return { data: attestationCurrent, error: null };
      }
      return { data: true, error: null };
    },
    from(table) {
      assert.equal(table, "floor_assets");
      const filters = [];
      const query = {
        select() {
          return query;
        },
        eq(column, value) {
          filters.push([column, value]);
          return query;
        },
        in(column, values) {
          filters.push([column, new Set(values)]);
          return query;
        },
        is(column, value) {
          filters.push([column, value]);
          return query;
        },
        order() {
          return query;
        },
        async range(from, to) {
          queryFilters.push([...filters]);
          return { data: matchingRows(filters).slice(from, to + 1), error: null };
        },
        then(resolve, reject) {
          queryFilters.push([...filters]);
          return Promise.resolve({ data: matchingRows(filters), error: null }).then(
            resolve,
            reject,
          );
        },
        async maybeSingle() {
          queryFilters.push([...filters]);
          const matches = matchingRows(filters);
          return matches.length > 1
            ? { data: null, error: { message: "multiple rows" } }
            : { data: matches[0] ?? null, error: null };
        },
        async insert(row) {
          operations.push({ type: "insert", row });
          if (!insertError) rows.push(row);
          return { data: null, error: insertError };
        },
        update(payload) {
          return mutationChain("update", payload);
        },
        delete() {
          return mutationChain("delete", null);
        },
      };
      return query;
    },
    storage: {
      from(bucket) {
        assert.equal(bucket, "walkthrough-assets");
        return {
          async download(path, options, parameters) {
            operations.push({ type: "download", path, options, parameters });
            if (path === sourceRow().storage_path) {
              return {
                data: new Blob([Uint8Array.from([1, 2, 3])], {
                  type: "application/pdf",
                }),
                error: null,
              };
            }
            const object = objects.get(path);
            return object
              ? { data: object, error: null }
              : { data: null, error: { message: "not found" } };
          },
          async upload(path, bytes) {
            operations.push({ type: "upload", path });
            if (uploadWritesBeforeError) {
              objects.set(path, new Blob([bytes], { type: "image/jpeg" }));
            }
            if (uploadError) return { data: null, error: uploadError };
            objects.set(path, new Blob([bytes], { type: "image/jpeg" }));
            return { data: { path }, error: null };
          },
          async remove(paths) {
            operations.push({ type: "remove", paths });
            const removeError = paths.map((path) => removeErrors.get(path)).find(Boolean);
            if (removeError) return { data: null, error: removeError };
            for (const path of paths) objects.delete(path);
            return { data: paths, error: null };
          },
        };
      },
    },
  };

  return { client, objects, operations, queryFilters, rows };
}
