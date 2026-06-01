import { describe, expect, it } from "vitest";
import {
  buildTemplateAppearanceUpdate,
  editorStateFromNodeType,
  isTemplateAppearanceDirty,
  removeTemplateAppearanceFields,
  type TemplateAppearanceEditorState,
} from "./template-appearance-model";
import type { NodeTypeRecord } from "@/lib/walkthroughs";

function nodeType(overrides: Partial<NodeTypeRecord> = {}): NodeTypeRecord {
  return {
    id: "type-1",
    template_id: "template-1",
    walkthrough_id: null,
    name: "Door",
    color: "#111111",
    fill_color: "#ffffff",
    text_color: null,
    glyph: null,
    icon_storage_path: null,
    icon_mode: "inset",
    icon_offset_x: 0,
    icon_offset_y: 0,
    icon_scale: 1,
    ...overrides,
  };
}

describe("template appearance model", () => {
  it("derives editor state from canonical node type values", () => {
    expect(editorStateFromNodeType(nodeType())).toEqual({
      ringColor: "#111111",
      fillColor: "#ffffff",
      textColor: "",
      glyph: "D",
      iconMode: "inset",
      iconOffsetX: 0,
      iconOffsetY: 0,
      iconScale: 1,
    });

    expect(
      editorStateFromNodeType(
        nodeType({
          glyph: "  AB  ",
          icon_mode: "fullbleed",
          icon_offset_x: 0.2,
          icon_offset_y: -0.3,
          icon_scale: 1.4,
        }),
      ),
    ).toMatchObject({
      glyph: "AB",
      iconMode: "fullbleed",
      iconOffsetX: 0.2,
      iconOffsetY: -0.3,
      iconScale: 1.4,
    });
  });

  it("detects appearance edits and queued renames", () => {
    const record = nodeType();
    const state = editorStateFromNodeType(record);

    expect(
      isTemplateAppearanceDirty({ nodeType: record, state, patch: undefined }),
    ).toBe(false);
    expect(
      isTemplateAppearanceDirty({
        nodeType: record,
        state: { ...state, glyph: "X" },
      }),
    ).toBe(true);
    expect(
      isTemplateAppearanceDirty({
        nodeType: record,
        state,
        patch: { name: "Window" },
      }),
    ).toBe(true);
    expect(
      isTemplateAppearanceDirty({
        nodeType: record,
        state,
        patch: { name: "Door" },
      }),
    ).toBe(false);
  });

  it("builds save patch, event detail, and action payload", () => {
    const state: TemplateAppearanceEditorState = {
      ringColor: "#111111",
      fillColor: "#eeeeee",
      textColor: "  #222222  ",
      glyph: "  D  ",
      iconMode: "inset",
      iconOffsetX: 0.1,
      iconOffsetY: -0.2,
      iconScale: 1.3,
    };

    expect(
      buildTemplateAppearanceUpdate({
        nodeTypeId: "type-1",
        state,
        iconOnlyMode: false,
        queuedName: "Main Door",
      }),
    ).toEqual({
      patch: {
        color: "#111111",
        fill_color: "#eeeeee",
        text_color: "#222222",
        glyph: "D",
        icon_mode: "inset",
        icon_offset_x: 0.1,
        icon_offset_y: -0.2,
        icon_scale: 1.3,
      },
      eventDetail: {
        id: "type-1",
        color: "#111111",
        fill_color: "#eeeeee",
        text_color: "#222222",
        glyph: "D",
        icon_mode: "inset",
        icon_offset_x: 0.1,
        icon_offset_y: -0.2,
        icon_scale: 1.3,
      },
      actionPayload: {
        nodeTypeId: "type-1",
        color: "#111111",
        fillColor: "#eeeeee",
        textColor: "#222222",
        glyph: "D",
        iconMode: "inset",
        iconOffsetX: 0.1,
        iconOffsetY: -0.2,
        iconScale: 1.3,
        name: "Main Door",
      },
    });
  });

  it("clears colors and empty strings for icon-only save payloads", () => {
    const update = buildTemplateAppearanceUpdate({
      nodeTypeId: "type-1",
      state: {
        ringColor: "#111111",
        fillColor: "#eeeeee",
        textColor: "",
        glyph: "   ",
        iconMode: "fullbleed",
        iconOffsetX: 0,
        iconOffsetY: 0,
        iconScale: 1,
      },
      iconOnlyMode: true,
    });

    expect(update.patch).toMatchObject({
      color: "",
      fill_color: "",
      text_color: null,
      glyph: null,
      icon_mode: "fullbleed",
    });
    expect(update.actionPayload).not.toHaveProperty("name");
  });

  it("removes only appearance fields from failed-save patches", () => {
    expect(
      removeTemplateAppearanceFields({
        name: "Queued rename",
        color: "#111111",
        fill_color: "#ffffff",
        text_color: "#000000",
        glyph: "D",
        icon_mode: "inset",
        icon_offset_x: 0,
        icon_offset_y: 0,
        icon_scale: 1,
        icon_storage_path: "icons/type-1.png",
      }),
    ).toEqual({
      name: "Queued rename",
      icon_storage_path: "icons/type-1.png",
    });
  });
});
