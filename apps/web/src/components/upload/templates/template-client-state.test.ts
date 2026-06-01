import { describe, expect, it, vi } from "vitest";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";
import {
  mergeSelectedTemplate,
  pruneConfirmedAppearancePatches,
  removeConfirmedPendingTypes,
} from "./template-client-state";

function nodeType(
  id: string,
  overrides: Partial<NodeTypeRecord> = {},
): NodeTypeRecord {
  return {
    id,
    template_id: "template-1",
    walkthrough_id: null,
    name: id,
    color: "#111111",
    fill_color: "#ffffff",
    text_color: null,
    glyph: id.slice(0, 1).toUpperCase(),
    icon_storage_path: null,
    icon_mode: "inset",
    icon_offset_x: 0,
    icon_offset_y: 0,
    icon_scale: 1,
    ...overrides,
  };
}

function template(
  id: string,
  nodeTypes: NodeTypeRecord[] = [nodeType("type-1")],
): TemplateRecord {
  return {
    id,
    name: id,
    description: null,
    nodeTypes,
  };
}

describe("template client state", () => {
  it("merges optimistic patches and pending node types into the selected template", () => {
    const pending = nodeType("temp-1", {
      template_id: "template-1",
      name: "Optimistic",
    });

    const selected = mergeSelectedTemplate({
      templates: [template("template-1")],
      selectedTemplateId: "template-1",
      pendingTypes: [nodeType("type-1"), pending],
      appearancePatches: {
        "type-1": { name: "Patched", color: "#222222" },
      },
    });

    expect(selected?.nodeTypes.map((item) => item.id)).toEqual([
      "type-1",
      "temp-1",
    ]);
    expect(selected?.nodeTypes[0]).toMatchObject({
      name: "Patched",
      color: "#222222",
    });
  });

  it("removes confirmed pending node types and preserves identity when unchanged", () => {
    const pending = [nodeType("type-1"), nodeType("temp-1")];

    expect(
      removeConfirmedPendingTypes(pending, [template("template-1")]).map(
        (item) => item.id,
      ),
    ).toEqual(["temp-1"]);

    const unmatched = [nodeType("temp-1")];
    expect(removeConfirmedPendingTypes(unmatched, [template("template-1")])).toBe(
      unmatched,
    );
  });

  it("removes confirmed patches, including empty-string/null color equivalence", () => {
    const patches: Record<string, Partial<NodeTypeRecord>> = {
      "type-1": {
        color: "#111111",
        fill_color: "",
        name: "Still pending",
      },
    };

    expect(
      pruneConfirmedAppearancePatches({
        appearancePatches: patches,
        templates: [
          template("template-1", [
            nodeType("type-1", { fill_color: null, name: "Canonical" }),
          ]),
        ],
      }),
    ).toEqual({
      "type-1": { name: "Still pending" },
    });
  });

  it("revokes blob icon previews once a canonical icon URL exists", () => {
    const revokeObjectUrl = vi.fn();

    expect(
      pruneConfirmedAppearancePatches({
        appearancePatches: {
          "type-1": { iconSignedUrl: "blob:preview" },
        },
        templates: [
          template("template-1", [
            nodeType("type-1", { iconSignedUrl: "https://example.com/icon.png" }),
          ]),
        ],
        revokeObjectUrl,
      }),
    ).toEqual({});
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:preview");
  });

  it("preserves unmatched patches and returns the previous patch object when unchanged", () => {
    const patches: Record<string, Partial<NodeTypeRecord>> = {
      missing: { name: "Queued" },
      "type-1": { color: "#222222" },
    };

    expect(
      pruneConfirmedAppearancePatches({
        appearancePatches: patches,
        templates: [template("template-1")],
      }),
    ).toBe(patches);
  });
});
