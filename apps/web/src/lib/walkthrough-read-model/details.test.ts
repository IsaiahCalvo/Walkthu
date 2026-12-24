import { describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: createClientMock,
}));

import { getWalkthroughDetails, getWalkthroughRest } from "./details";

describe("walkthrough detail query shape", () => {
  it("loads notes through walkthrough RLS without owner-only filtering", async () => {
    const queries: QueryForTest[] = [];
    const supabase = {
      from: vi.fn((table: string) => {
        const query = makeQuery(table);
        queries.push(query);
        return query;
      }),
      storage: {
        from: vi.fn(() => ({
          createSignedUrls: vi.fn(async () => ({ data: [], error: null })),
        })),
      },
    };
    createClientMock.mockResolvedValueOnce(supabase);

    await getWalkthroughDetails("walkthrough-1");

    const notesQuery = queries.find((query) => query.table === "notes");
    expect(notesQuery?.eq).toHaveBeenCalledWith(
      "walkthrough_id",
      "walkthrough-1",
    );
    const notesEqCalls =
      (notesQuery?.eq.mock.calls as unknown as Array<[string, unknown]>) ?? [];
    expect(notesEqCalls.some(([column]) => column === "owner_id")).toBe(false);
  });

  it("selects only canonical node coordinates", async () => {
    const queries: QueryForTest[] = [];
    const supabase = {
      from: vi.fn((table: string) => {
        const query = makeQuery(table);
        queries.push(query);
        return query;
      }),
      storage: {
        from: vi.fn(() => ({
          createSignedUrls: vi.fn(async () => ({ data: [], error: null })),
        })),
      },
    };
    createClientMock.mockResolvedValueOnce(supabase);

    await getWalkthroughDetails("walkthrough-1");

    expect(
      queries.find((query) => query.table === "nodes")?.select,
    ).toHaveBeenCalledWith(
      "id,floor_id,node_type_id,title,page_index,x_pct,y_pct,updated_at,created_at,created_during_recording_id",
    );
  });

  it("reads every Node, photo and note of a walk past the 1,000 row cap (#803)", async () => {
    const many = <T,>(count: number, row: (index: number) => T) => Array.from({ length: count }, (_, index) => row(index));
    const rowsByTable: RowsByTable = {
      nodes: many(1_200, (index) => ({
        id: `node-${index}`, floor_id: "floor-1", node_type_id: null, title: `Node ${index}`, page_index: 0,
        x_pct: 0.5, y_pct: 0.5, updated_at: "2026-12-22T00:00:00.000Z", created_during_recording_id: null,
      })),
      media_assets: many(2_000, (index) => ({ kind: "photo", node_id: `node-${index % 1_200}` })),
      notes: many(1_001, (index) => ({ node_id: `node-${index}` })),
    };
    // As the live API: any read that asks for no range ends at 1,000 rows.
    const capped = Object.fromEntries(
      Object.entries(rowsByTable).map(([table, rows]) => [table, (rows ?? []).slice(0, 1_000)]),
    );
    createClientMock.mockResolvedValueOnce({
      from: vi.fn((table: string) => {
        const query = makeQuery(table, capped);
        query.range = makeQuery(table, rowsByTable).range;
        return query;
      }),
      storage: { from: vi.fn(() => ({ createSignedUrls: vi.fn(async () => ({ data: [], error: null })) })) },
    });

    const details = await getWalkthroughDetails("walkthrough-1", { detailLevel: "initial" });

    expect(details?.nodes).toHaveLength(1_200);
    expect(Object.values((details?.nodeContentAudit ?? {})).reduce((sum, audit) => sum + audit.mediaCount, 0)).toBe(2_000);
    expect(Object.values((details?.nodeContentAudit ?? {})).filter((audit) => audit.hasNotes)).toHaveLength(1_001);
  });

  it("loads only content-presence columns for the initial viewer payload", async () => {
    const queries: QueryForTest[] = [];
    const rowsByTable: RowsByTable = {
      media_assets: [
        { kind: "photo", node_id: "node-1" },
        { kind: "audio", node_id: "node-1" },
      ],
    };
    const supabase = {
      from: vi.fn((table: string) => {
        const query = makeQuery(table, rowsByTable);
        queries.push(query);
        return query;
      }),
      storage: {
        from: vi.fn(() => ({
          createSignedUrls: vi.fn(async () => ({ data: [], error: null })),
        })),
      },
    };
    createClientMock.mockResolvedValueOnce(supabase);

    const details = await getWalkthroughDetails("walkthrough-1", {
      detailLevel: "initial",
    });

    expect(details?.detailLevel).toBe("initial");
    expect(queries.some((query) => query.table === "walkthrough_shares")).toBe(
      false,
    );
    expect(queries.some((query) => query.table === "transcripts")).toBe(false);
    expect(
      queries.find((query) => query.table === "media_assets")?.select,
    ).toHaveBeenCalledWith("kind,node_id");
    expect(
      queries.find((query) => query.table === "notes")?.select,
    ).toHaveBeenCalledWith("node_id");
    expect(details?.mediaAssets).toEqual([]);
    expect(details?.notes).toEqual([]);
    expect(details?.transcripts).toEqual([]);
    expect(details?.nodeContentAudit).toEqual({
      "node-1": { mediaCount: 1, audioCount: 1, hasNotes: true },
    });
    expect(details?.nodeContentAuditComplete).toBe(true);
  });

  it("hydrates bounded imported PDF edit rows in the authenticated details payload", async () => {
    const walkthroughId = "11111111-1111-4111-8111-111111111111";
    const floorId = "22222222-2222-4222-8222-222222222222";
    const assetId = "33333333-3333-4333-8333-333333333333";
    const rowsByTable: RowsByTable = {
      imported_pdf_annotation_edits: [
        {
          walkthrough_id: walkthroughId,
          floor_id: floorId,
          asset_id: assetId,
          source_asset_id: assetId,
          page_index: 0,
          source_annotation_id: "ink-1",
          left_pct: 0.1,
          top_pct: 0.1,
          width_pct: 0.2,
          height_pct: 0.2,
          rotation_deg: 0,
          hidden: false,
          revision: 1,
          updated_at: "2026-07-14T12:00:00.000Z",
        },
      ],
    };
    const supabase = {
      from: vi.fn((table: string) => makeQuery(table, rowsByTable)),
      storage: {
        from: vi.fn(() => ({
          createSignedUrls: vi.fn(async () => ({ data: [], error: null })),
        })),
      },
    };
    createClientMock.mockResolvedValueOnce(supabase);

    const details = await getWalkthroughDetails(walkthroughId, {
      detailLevel: "initial",
    });
    expect(details?.importedPdfAnnotationEditsByAssetPage).toEqual({
      [`${assetId}:0`]: [
        expect.objectContaining({
          walkthroughId,
          floorId,
          assetId,
          sourceId: "ink-1",
          revision: 1,
        }),
      ],
    });
  });

  it("answers the second load with the same attachments as a full one, and reads nothing it already sent (KAL-982)", async () => {
    const recording = {
      id: "rec-1", duration_ms: 60_000, storage_path: "o/w/rec-1.webm", started_at: "2026-12-22T00:00:00.000Z",
      ended_at: "2026-12-22T00:01:00.000Z", paused_at: null, paused_duration_ms: 0,
    };
    const media = (id: string, kind: string, node_id: string | null) => ({
      id, kind, node_id, captured_at_ms: 1_000, storage_path: `o/w/${id}`, created_during_recording_id: "rec-1",
    });
    const note = (id: string, node_id: string | null) => ({
      id, node_id, floor_id: null, walkthrough_id: "walkthrough-1", input_kind: "rich_text", text: id, version: 1,
      updated_at: "2026-12-22T00:00:30.000Z", created_during_recording_id: null,
    });
    const rowsByTable: RowsByTable = {
      media_assets: [media("photo-1", "photo", "node-1"), media("clip-1", "audio", "node-1"), media("photo-2", "photo", null)],
      notes: [note("note-1", "node-1"), note("note-2", null)],
      walkthrough_shares: [{ id: "share-1", invitee_email: "a@example.com", role: "viewer", revoked_at: null }],
      audio_recordings: [recording],
      transcripts: [{ id: "t-1", recording_id: "rec-1", kind: "cleaned", created_at: "2026-12-22T00:02:00.000Z" }],
    };
    const load = async <T,>(run: () => Promise<T>) => {
      const tables: string[] = [];
      const rpc = vi.fn(async () => ({ data: null, error: null }));
      createClientMock.mockResolvedValueOnce({
        rpc,
        from: vi.fn((table: string) => {
          tables.push(table);
          return makeQuery(table, rowsByTable);
        }),
        storage: {
          from: vi.fn(() => ({
            createSignedUrls: vi.fn(async (paths: string[]) => ({
              data: paths.map((path) => ({ path, signedUrl: `https://files.test/${path}`, error: null })),
              error: null,
            })),
          })),
        },
      });
      return { answer: await run(), tables, rpc };
    };

    const full = await load(() => getWalkthroughDetails("walkthrough-1", { detailLevel: "full" }));
    const rest = await load(() => getWalkthroughRest("walkthrough-1"));

    const withoutTimes = (value: unknown) => JSON.parse(JSON.stringify(value, (key, item) => (/ExpiresAt$/i.test(key) ? undefined : item)));
    const { detailLevel, ...content } = rest.answer!;
    expect(detailLevel).toBe("rest");
    expect(content.mediaAssets).toHaveLength(3);
    expect(content.mediaAssets[0]).toMatchObject({ id: "photo-1", signedUrl: "https://files.test/o/w/photo-1" });
    expect(content.hasCleanedTranscript).toBe(true);
    for (const [key, value] of Object.entries(content)) {
      expect(withoutTimes(value), key).toEqual(withoutTimes(full.answer![key as keyof typeof content]));
    }
    expect(rest.rpc).not.toHaveBeenCalled();
    for (const table of ["floors", "floor_assets", "nodes", "node_types", "templates", "imported_pdf_annotation_edits"]) {
      expect(rest.tables).not.toContain(table);
    }
    expect(rest.tables.filter((table) => table === "walkthroughs")).toHaveLength(1);
  });

  it("starts initial detail reads before the summary row returns", async () => {
    let finishWalkthrough: () => void = () => {
      throw new Error("Walkthrough query did not start");
    };
    const supabase = {
      from: vi.fn((table: string) => {
        const query = makeQuery(table);
        if (table === "walkthroughs") {
          query.maybeSingle.mockImplementation(
            () =>
              new Promise((resolve) => {
                finishWalkthrough = () =>
                  resolve({
                    data: {
                      id: "walkthrough-1",
                      name: "Org walkthrough",
                      address: null,
                      status: "draft",
                      updated_at: "2026-05-31T00:00:00.000Z",
                      owner_id: "owner-1",
                    },
                    error: null,
                  });
              }),
          );
        }
        return query;
      }),
      storage: {
        from: vi.fn(() => ({
          createSignedUrls: vi.fn(async () => ({ data: [], error: null })),
        })),
      },
    };
    createClientMock.mockResolvedValueOnce(supabase);

    const detailsPromise = getWalkthroughDetails("walkthrough-1", {
      detailLevel: "initial",
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(supabase.from).toHaveBeenCalledWith("floors");
    expect(supabase.from).toHaveBeenCalledWith("nodes");

    finishWalkthrough();
    await detailsPromise;
  });

  it.each(["media_assets", "notes"])(
    "marks the content audit incomplete when %s fails",
    async (failingTable) => {
      const queries: QueryForTest[] = [];
      const supabase = {
        from: vi.fn((table: string) => {
          const query = makeQuery(
            table,
            {},
            {
              [failingTable]: { message: "query failed", code: "TEST" },
            },
          );
          queries.push(query);
          return query;
        }),
        storage: {
          from: vi.fn(() => ({
            createSignedUrls: vi.fn(async () => ({ data: [], error: null })),
          })),
        },
      };
      createClientMock.mockResolvedValueOnce(supabase);

      const details = await getWalkthroughDetails("walkthrough-1", {
        detailLevel: "full",
      });

      expect(details?.detailLevel).toBe("full");
      expect(details?.nodeContentAuditComplete).toBe(false);
    },
  );

  it("throws WalkthroughFloorsLoadError instead of returning empty floors when the floors query fails (#417)", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const supabase = {
      from: vi.fn((table: string) =>
        makeQuery(
          table,
          {},
          {
            floors: { message: "upstream timeout", code: "57014" },
          },
        ),
      ),
      storage: {
        from: vi.fn(() => ({
          createSignedUrls: vi.fn(async () => ({ data: [], error: null })),
        })),
      },
    };
    createClientMock.mockResolvedValueOnce(supabase);

    await expect(
      getWalkthroughDetails("walkthrough-1", { detailLevel: "initial" }),
    ).rejects.toMatchObject({
      name: "WalkthroughFloorsLoadError",
      walkthroughId: "walkthrough-1",
    });
    expect(errorSpy).toHaveBeenCalledWith(
      "[getWalkthroughDetails:floors]",
      expect.objectContaining({ walkthroughId: "walkthrough-1" }),
    );
    errorSpy.mockRestore();
  });

  it("batches initial floor and icon signing while templates load", async () => {
    const queries: QueryForTest[] = [];
    let finishSigning: () => void = () => {
      throw new Error("Signing did not start");
    };
    const createSignedUrls = vi.fn(
      (paths: string[]) =>
        new Promise<{
          data: Array<{ path: string; signedUrl: string }>;
          error: null;
        }>((resolve) => {
          finishSigning = () =>
            resolve({
              data: paths.map((path) => ({
                path,
                signedUrl: `https://storage.test/${path}`,
              })),
              error: null,
            });
        }),
    );
    const rowsByTable: RowsByTable = {
      floors: [
        {
          id: "floor-1",
          name: "First floor",
          level_index: 0,
          active_asset_id: "asset-1",
          floor_assets: [
            {
              id: "asset-1",
              kind: "image",
              format: "png",
              storage_path: "floors/first.png",
              original_filename: "first.png",
              width: 1200,
              height: 800,
            },
          ],
        },
      ],
      node_types: [
        {
          id: "type-1",
          template_id: "template-1",
          walkthrough_id: null,
          name: "Observation",
          color: null,
          fill_color: null,
          text_color: null,
          glyph: null,
          icon_storage_path: "icons/type-1.svg",
          icon_mode: null,
          icon_offset_x: null,
          icon_offset_y: null,
          icon_scale: null,
        },
      ],
      templates: [
        {
          id: "template-1",
          name: "Inspection",
          description: null,
        },
      ],
    };
    const supabase = {
      from: vi.fn((table: string) => {
        const query = makeQuery(table, rowsByTable);
        queries.push(query);
        return query;
      }),
      storage: { from: vi.fn(() => ({ createSignedUrls })) },
    };
    createClientMock.mockResolvedValueOnce(supabase);

    const detailsPromise = getWalkthroughDetails("walkthrough-1", {
      detailLevel: "initial",
    });

    await vi.waitFor(() => expect(createSignedUrls).toHaveBeenCalledTimes(1));
    expect(queries.some((query) => query.table === "templates")).toBe(true);
    expect(createSignedUrls.mock.calls[0]?.[0]).toEqual(
      expect.arrayContaining(["floors/first.png", "icons/type-1.svg"]),
    );
    finishSigning();

    const details = await detailsPromise;
    expect(details?.floors[0]?.floor_assets[0]?.signedUrl).toBe(
      "https://storage.test/floors/first.png",
    );
    expect(details?.nodeTypes[0]?.iconSignedUrl).toBe(
      "https://storage.test/icons/type-1.svg",
    );
    expect(details?.templates).toHaveLength(1);
  });

  it("attaches a scoped persisted raster preview to its source PDF", async () => {
    const createSignedUrls = vi.fn(async (paths: string[]) => ({
      data: paths.map((path) => ({
        path,
        signedUrl: `https://storage.test/${path}`,
      })),
      error: null,
    }));
    const rowsByTable: RowsByTable = {
      floors: [
        {
          id: "floor-1",
          name: "First floor",
          level_index: 0,
          active_asset_id: "pdf-1",
          floor_assets: [
            {
              id: "pdf-1",
              kind: "source",
              format: "pdf",
              storage_path: "floors/plan.pdf",
              original_filename: "plan.pdf",
              width: null,
              height: null,
              source_asset_id: null,
            },
            {
              id: "preview-1",
              kind: "raster",
              format: "jpeg",
              storage_path: "floors/first-page.jpg",
              original_filename: "first-page.jpg",
              width: 1224,
              height: 1584,
              source_asset_id: "pdf-1",
            },
            {
              id: "pdf-raster-1",
              kind: "raster",
              format: "pdf",
              storage_path: "floors/imported-edit.pdf",
              original_filename: "imported-edit.pdf",
              width: null,
              height: null,
              source_asset_id: "pdf-1",
            },
            {
              id: "jpeg-raster-1",
              kind: "raster",
              format: "jpeg",
              storage_path: "floors/rendered-page-2.jpg",
              original_filename: "rendered-page-2.jpg",
              width: 800,
              height: 600,
              source_asset_id: "pdf-1",
            },
          ],
        },
      ],
    };
    const supabase = {
      from: vi.fn((table: string) => makeQuery(table, rowsByTable)),
      storage: { from: vi.fn(() => ({ createSignedUrls })) },
    };
    createClientMock.mockResolvedValueOnce(supabase);

    const details = await getWalkthroughDetails("walkthrough-1", {
      detailLevel: "initial",
    });

    const source = details?.floors[0]?.floor_assets.find(
      (asset) => asset.id === "pdf-1",
    );
    expect(source?.preview).toEqual({
      assetId: "preview-1",
      url: "/api/walkthroughs/walkthrough-1/first-page-preview",
      width: 1224,
      height: 1584,
    });
    expect(details?.floors[0]?.floor_assets.map((asset) => asset.id)).toEqual([
      "pdf-1",
      "pdf-raster-1",
      "jpeg-raster-1",
    ]);
    expect(
      createSignedUrls.mock.calls.flatMap(([paths]) => paths),
    ).not.toContain("floors/first-page.jpg");
    expect(
      supabase.from.mock.results
        .map((result) => result.value)
        .find((query) => query.table === "floors")?.select,
    ).toHaveBeenCalledWith(expect.stringContaining("source_asset_id"));
  });

  it("uses the walkthrough bootstrap only for the actual first displayed PDF source", async () => {
    const rowsByTable: RowsByTable = {
      floors: [
        floorRow("floor-image", 0, "image-1", [
          assetRow("image-1", "source", "jpeg", null),
        ]),
        floorRow("floor-pdf", 1, "pdf-2", [
          assetRow("pdf-2", "source", "pdf", null),
          assetRow("preview-2", "raster", "jpeg", "pdf-2", {
            original_filename: "first-page.jpg",
            width: 990,
            height: 1280,
          }),
        ]),
      ],
    };
    createClientMock.mockResolvedValueOnce(supabaseForRows(rowsByTable));

    const details = await getWalkthroughDetails("walkthrough-1", {
      detailLevel: "initial",
    });

    expect(details?.floors[1]?.floor_assets[0]?.preview?.url).toBe(
      "/api/floor-assets/pdf-2/preview",
    );
  });

  it("excludes soft-deleted source and preview rows from authenticated details", async () => {
    const rowsByTable: RowsByTable = {
      floors: [
        floorRow("floor-1", 0, "pdf-live", [
          assetRow("pdf-live", "source", "pdf", null),
          assetRow("preview-deleted", "raster", "jpeg", "pdf-live", {
            original_filename: "first-page.jpg",
            width: 990,
            height: 1280,
            deleted_at: "2026-07-15T00:00:00Z",
          }),
          assetRow("pdf-deleted", "source", "pdf", null, {
            deleted_at: "2026-07-15T00:00:00Z",
          }),
          assetRow("preview-live-for-deleted", "raster", "jpeg", "pdf-deleted", {
            original_filename: "first-page.jpg",
            width: 990,
            height: 1280,
          }),
        ]),
      ],
    };
    createClientMock.mockResolvedValueOnce(supabaseForRows(rowsByTable));

    const details = await getWalkthroughDetails("walkthrough-1", {
      detailLevel: "initial",
    });

    expect(details?.floors[0]?.floor_assets.map((asset) => asset.id)).toEqual([
      "pdf-live",
    ]);
    expect(details?.floors[0]?.floor_assets[0]?.preview).toBeNull();
  });
});

function floorRow(
  id: string,
  levelIndex: number,
  activeAssetId: string,
  floorAssets: unknown[],
) {
  return {
    id,
    name: id,
    level_index: levelIndex,
    active_asset_id: activeAssetId,
    floor_assets: floorAssets,
  };
}

function assetRow(
  id: string,
  kind: string,
  format: string,
  sourceAssetId: string | null,
  overrides: Record<string, unknown> = {},
) {
  return {
    id,
    kind,
    format,
    storage_path: `floors/${id}`,
    original_filename: `${id}.${format}`,
    width: null,
    height: null,
    source_asset_id: sourceAssetId,
    deleted_at: null,
    ...overrides,
  };
}

function supabaseForRows(rowsByTable: RowsByTable) {
  return {
    from: vi.fn((table: string) => makeQuery(table, rowsByTable)),
    storage: {
      from: vi.fn(() => ({
        createSignedUrls: vi.fn(async (paths: string[]) => ({
          data: paths.map((path) => ({ path, signedUrl: `signed:${path}` })),
          error: null,
        })),
      })),
    },
  };
}

type QueryForTest = ReturnType<typeof makeQuery>;
type RowsByTable = Record<string, unknown[]>;
type ErrorsByTable = Record<
  string,
  { message: string; code: string } | undefined
>;

function makeQuery(
  table: string,
  rowsByTable: RowsByTable = {},
  errorsByTable: ErrorsByTable = {},
) {
  const query = {
    table,
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    in: vi.fn(() => query),
    is: vi.fn(() => query),
    not: vi.fn(() => query),
    order: vi.fn(() => query),
    limit: vi.fn(() => query),
    range: vi.fn(async (start: number, end: number) => {
      const rows = rowsForTable(table, rowsByTable);
      return {
        data: rows.slice(start, end + 1),
        count: rows.length,
        error: errorsByTable[table] ?? null,
      };
    }),
    maybeSingle: vi.fn(async () => ({
      data:
        table === "walkthroughs"
          ? {
              id: "walkthrough-1",
              name: "Org walkthrough",
              address: null,
              status: "draft",
              updated_at: "2026-05-31T00:00:00.000Z",
              owner_id: "owner-1",
            }
          : null,
      error: null,
    })),
    then: (
      resolve: (value: {
        data: unknown[] | null;
        error: { message: string; code: string } | null;
      }) => unknown,
      reject?: (reason: unknown) => unknown,
    ) =>
      Promise.resolve({
        data: errorsByTable[table] ? null : rowsForTable(table, rowsByTable),
        error: errorsByTable[table] ?? null,
      }).then(resolve, reject),
  };
  return query;
}

function rowsForTable(table: string, rowsByTable: RowsByTable) {
  if (table in rowsByTable) return rowsByTable[table] ?? [];
  if (table === "notes") {
    return [
      {
        id: "note-1",
        node_id: "node-1",
        floor_id: null,
        walkthrough_id: "walkthrough-1",
        input_kind: "typed",
        text: "Org-member note",
        updated_at: "2026-05-31T00:00:00.000Z",
        created_during_recording_id: null,
      },
    ];
  }
  return [];
}

describe("floor plans with many revisions", () => {
  const previewRows = Array.from({ length: 1000 }, (_, index) =>
    assetRow("preview-" + index, "raster", "jpeg", "revision-" + index, {
      original_filename: "first-page.jpg",
      width: 100,
      height: 200,
    }),
  );
  const active = assetRow("revision-999", "source", "pdf", null);

  it.each([true, false])("loads the active PDF and preview when the PDF is embedded %s", async embedded => {
    const supabase = supabaseForRows({
      floors: [floorRow("floor-1", 0, active.id, embedded ? [active, ...previewRows.slice(0, 999)] : previewRows)],
      floor_assets: [...previewRows, active],
    });
    createClientMock.mockResolvedValueOnce(supabase);
    const details = await getWalkthroughDetails("walkthrough-1", { detailLevel: "initial" });
    const sources = details?.floors[0].floor_assets;
    expect(sources?.map(asset => asset.id)).toEqual([active.id]);
    expect(sources?.[0].preview?.assetId).toBe("preview-999");
    const pages = supabase.from.mock.results.map(r => r.value).filter(query => query.table === "floor_assets");
    expect(pages.map(q => q.range.mock.calls[0][0])).toEqual([0, 500, 1000]);
    for (const query of pages) {
      expect(query.eq).toHaveBeenCalledWith("walkthrough_id", "walkthrough-1");
      expect(query.eq).toHaveBeenCalledWith("floor_id", "floor-1");
      expect(query.is).toHaveBeenCalledWith("deleted_at", null);
      expect(query.order).toHaveBeenCalledWith("id");
    }
  });

  it("fails closed when the active plan is missing and the follow-up query fails", async () => {
    const supabase = supabaseForRows({});
    supabase.from.mockImplementation(table => makeQuery(table, {
      floors: [floorRow("floor-1", 0, active.id, previewRows.slice(0, 50))],
    }, { floor_assets: { message: "upstream timeout", code: "57014" } }));
    createClientMock.mockResolvedValueOnce(supabase);
    await expect(getWalkthroughDetails("walkthrough-1")).rejects.toThrow("Failed to load walkthrough floor plans.");
  });
});
