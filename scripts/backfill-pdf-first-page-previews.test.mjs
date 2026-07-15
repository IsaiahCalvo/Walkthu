import assert from "node:assert/strict";
import test from "node:test";
import {
  backfillSource,
  buildPreviewStoragePath,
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

test("reserves the preview row before upload and ignores other raster derivatives", async () => {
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
  assert.ok(operationIndex(fake.operations, "insert") < operationIndex(fake.operations, "upload"));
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

test("removes the object and reserved row when a new preview upload fails", async () => {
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
    ["insert", "upload", "remove", "delete"],
  );
  assert.equal(fake.rows.some((row) => row.format === "jpeg"), false);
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
  });

  assert.equal(result.status, "repaired");
  assert.deepEqual(
    fake.operations.filter((operation) =>
      ["update", "remove", "upload"].includes(operation.type),
    ).map((operation) => operation.type),
    ["update", "remove", "upload"],
  );
  assert.equal(preview.width, 984);
  assert.equal(preview.height, 1280);
  assert.ok(fake.objects.has(preview.storage_path));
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
} = {}) {
  const operations = [];
  const queryFilters = [];

  function matchingRows(filters) {
    return rows.filter((row) =>
      filters.every(([column, value]) =>
        value === null ? row[column] == null : row[column] === value,
      ),
    );
  }

  function mutationChain(type, payload) {
    const filters = [];
    const chain = {
      eq(column, value) {
        filters.push([column, value]);
        return chain;
      },
      is(column, value) {
        filters.push([column, value]);
        return chain;
      },
      then(resolve, reject) {
        operations.push({ type, payload, filters: [...filters] });
        if (type === "update") {
          for (const row of matchingRows(filters)) Object.assign(row, payload);
        } else if (type === "delete") {
          for (let index = rows.length - 1; index >= 0; index -= 1) {
            if (matchingRows(filters).includes(rows[index])) rows.splice(index, 1);
          }
        }
        return Promise.resolve({ data: null, error: null }).then(resolve, reject);
      },
    };
    return chain;
  }

  const client = {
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
        is(column, value) {
          filters.push([column, value]);
          return query;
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
          rows.push(row);
          return { data: null, error: null };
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
          async download(path) {
            operations.push({ type: "download", path });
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
            if (uploadError) return { data: null, error: uploadError };
            objects.set(path, new Blob([bytes], { type: "image/jpeg" }));
            return { data: { path }, error: null };
          },
          async remove(paths) {
            operations.push({ type: "remove", paths });
            for (const path of paths) objects.delete(path);
            return { data: paths, error: null };
          },
        };
      },
    },
  };

  return { client, objects, operations, queryFilters, rows };
}
