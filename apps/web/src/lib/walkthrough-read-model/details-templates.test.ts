import { describe, expect, it, vi } from "vitest";
import {
  NODE_TYPE_SELECT,
  TEMPLATE_SELECT,
  buildTemplatesForNodeTypes,
  combineScopedNodeTypes,
  loadScopedNodeTypes,
  loadTemplatesForNodeTypes,
  templateIdsForNodeTypes,
} from "./details-templates";
import type { NodeTypeRecord } from "./types";

describe("walkthrough detail template loading", () => {
  it("combines global and walkthrough-scoped node types without broad rows", () => {
    const globalType = makeNodeType({ id: "global-1", walkthrough_id: null });
    const walkthroughType = makeNodeType({
      id: "walkthrough-1",
      walkthrough_id: "walk-1",
    });

    expect(
      combineScopedNodeTypes({
        globalNodeTypes: [globalType],
        walkthroughNodeTypes: [walkthroughType],
      }),
    ).toEqual([globalType, walkthroughType]);
  });

  it("dedupes template ids while preserving node-type encounter order", () => {
    expect(
      templateIdsForNodeTypes([
        makeNodeType({ id: "type-1", template_id: "template-1" }),
        makeNodeType({ id: "type-2", template_id: null }),
        makeNodeType({ id: "type-3", template_id: "template-1" }),
        makeNodeType({ id: "type-4", template_id: "template-2" }),
      ]),
    ).toEqual(["template-1", "template-2"]);
  });

  it("builds only templates referenced by scoped node types", () => {
    const nodeTypes = [
      makeNodeType({ id: "type-1", template_id: "template-1" }),
      makeNodeType({ id: "type-2", template_id: "template-1" }),
    ];

    expect(
      buildTemplatesForNodeTypes(
        [
          { id: "template-1", name: "Default", description: null },
          { id: "template-unused", name: "Unused", description: null },
        ],
        nodeTypes,
      ),
    ).toEqual([
      {
        id: "template-1",
        name: "Default",
        description: null,
        nodeTypes,
      },
    ]);
  });

  it("queries global and current-walkthrough node types separately", async () => {
    const globalQuery = makeQuery([makeNodeType({ id: "global-1" })]);
    const walkthroughQuery = makeQuery([
      makeNodeType({ id: "walkthrough-1", walkthrough_id: "walk-1" }),
    ]);
    const supabase = {
      from: vi
        .fn()
        .mockReturnValueOnce(globalQuery)
        .mockReturnValueOnce(walkthroughQuery),
    };

    await expect(
      loadScopedNodeTypes({
        supabase: supabase as never,
        walkthroughId: "walk-1",
      }),
    ).resolves.toMatchObject({
      nodeTypes: [
        expect.objectContaining({ id: "global-1" }),
        expect.objectContaining({ id: "walkthrough-1" }),
      ],
      errors: {
        nodeTypesGlobalErr: null,
        nodeTypesWalkthroughErr: null,
      },
    });

    expect(supabase.from).toHaveBeenNthCalledWith(1, "node_types");
    expect(supabase.from).toHaveBeenNthCalledWith(2, "node_types");
    expect(globalQuery.select).toHaveBeenCalledWith(NODE_TYPE_SELECT);
    expect(globalQuery.is).toHaveBeenCalledWith("walkthrough_id", null);
    expect(walkthroughQuery.eq).toHaveBeenCalledWith(
      "walkthrough_id",
      "walk-1",
    );
  });

  it("skips the template query when no scoped node type references a template", async () => {
    const supabase = { from: vi.fn() };

    await expect(
      loadTemplatesForNodeTypes({
        supabase: supabase as never,
        nodeTypes: [makeNodeType({ template_id: null })],
      }),
    ).resolves.toEqual({ templates: [], archivedTemplateIds: new Set(), templatesErr: null });

    expect(supabase.from).not.toHaveBeenCalled();
  });

  it("loads only template rows referenced by scoped node types", async () => {
    const templateQuery = makeQuery([
      { id: "template-1", name: "Default", description: null },
    ]);
    const supabase = { from: vi.fn(() => templateQuery) };

    await expect(
      loadTemplatesForNodeTypes({
        supabase: supabase as never,
        nodeTypes: [makeNodeType({ template_id: "template-1" })],
      }),
    ).resolves.toEqual({
      templates: [
        expect.objectContaining({
          id: "template-1",
          nodeTypes: [expect.objectContaining({ template_id: "template-1" })],
        }),
      ],
      archivedTemplateIds: new Set(),
      templatesErr: null,
    });

    expect(supabase.from).toHaveBeenCalledWith("templates");
    expect(templateQuery.select).toHaveBeenCalledWith(TEMPLATE_SELECT);
    expect(templateQuery.in).toHaveBeenCalledWith("id", ["template-1"]);
  });
});

function makeNodeType(
  overrides: Partial<NodeTypeRecord> = {},
): NodeTypeRecord {
  return {
    id: "type-1",
    template_id: "template-1",
    walkthrough_id: null,
    name: "Default",
    color: null,
    fill_color: null,
    text_color: null,
    glyph: null,
    icon_storage_path: null,
    icon_mode: null,
    icon_offset_x: null,
    icon_offset_y: null,
    icon_scale: null,
    ...overrides,
  };
}

function makeQuery<TData>(data: TData, error: unknown = null) {
  const query = {
    select: vi.fn(() => query),
    is: vi.fn(() => query),
    eq: vi.fn(() => query),
    in: vi.fn(() => query),
    order: vi.fn(() => query),
    then: (
      resolve: (value: { data: TData; error: unknown }) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve({ data, error }).then(resolve, reject),
  };
  return query;
}
