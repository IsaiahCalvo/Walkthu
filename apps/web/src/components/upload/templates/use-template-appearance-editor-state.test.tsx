// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";
import { useTemplateAppearanceEditorState } from "./use-template-appearance-editor-state";

function nodeType(overrides: Partial<NodeTypeRecord> = {}): NodeTypeRecord {
  return {
    id: "type-1",
    template_id: "template-1",
    walkthrough_id: null,
    name: "Concern",
    color: "#111111",
    fill_color: "#ffffff",
    text_color: null,
    glyph: "C",
    icon_storage_path: null,
    icon_mode: "inset",
    icon_offset_x: 0,
    icon_offset_y: 0,
    icon_scale: 1,
    iconSignedUrl: null,
    ...overrides,
  };
}

function template(nodeTypes: NodeTypeRecord[]): TemplateRecord {
  return {
    id: "template-1",
    name: "Punch",
    description: null,
    nodeTypes,
  };
}

function Harness({
  selectedType,
  canonical = selectedType,
  initialPatches = {},
}: {
  selectedType: NodeTypeRecord;
  canonical?: NodeTypeRecord;
  initialPatches?: Record<string, Partial<NodeTypeRecord>>;
}) {
  const [appearancePatches, setAppearancePatches] = useStateForHarness(initialPatches);
  const state = useTemplateAppearanceEditorState({
    selectedType,
    templates: [template([canonical])],
    selectedTemplateId: "template-1",
    appearancePatches,
    setAppearancePatches,
  });

  return (
    <div>
      <div data-testid="ring">{state.ringColor}</div>
      <div data-testid="fill">{state.fillColor}</div>
      <div data-testid="glyph">{state.glyph}</div>
      <div data-testid="open-section">{state.openSection ?? "none"}</div>
      <div data-testid="notice">{state.iconOnlyNotice ? "yes" : "no"}</div>
      <div data-testid="dirty">{state.isAppearanceDirty ? "yes" : "no"}</div>
      <div data-testid="patch-count">{Object.keys(appearancePatches).length}</div>
      <button type="button" onClick={() => state.setRingColor("#222222")}>
        Set ring
      </button>
      <button type="button" onClick={() => state.setIconModeAndSync("fullbleed")}>
        Fullbleed
      </button>
      <button type="button" onClick={() => state.toggleColorSection("ring")}>
        Toggle ring
      </button>
      <button type="button" onClick={state.cancelEdits}>
        Cancel
      </button>
      <button type="button" onClick={state.resetAppearance}>
        Reset
      </button>
    </div>
  );
}

function useStateForHarness<T>(initial: T) {
  return useState<T>(initial);
}

describe("useTemplateAppearanceEditorState", () => {
  it("never counts the fields' start values as an edit of the Category just opened", async () => {
    // Leaving in that moment saved the start values over the Category's own look (KAL-1076).
    const seen: boolean[] = [];
    function Watch() {
      const state = useTemplateAppearanceEditorState({
        selectedType: nodeType(),
        templates: [],
        selectedTemplateId: "template-1",
        appearancePatches: {},
        setAppearancePatches: () => {},
      });
      seen.push(state.isAppearanceDirty);
      return <div data-testid="ring">{state.ringColor}</div>;
    }
    render(<Watch />);
    await waitFor(() => expect(screen.getByTestId("ring").textContent).toBe("#111111"));
    expect(seen).not.toContain(true);
  });

  afterEach(() => {
    cleanup();
  });

  it("syncs from the selected node type and tracks dirty local edits", async () => {
    render(<Harness selectedType={nodeType({ color: "#123456", glyph: "D" })} />);

    await waitFor(() => {
      expect(screen.getByTestId("ring").textContent).toBe("#123456");
    });
    expect(screen.getByTestId("glyph").textContent).toBe("D");
    expect(screen.getByTestId("dirty").textContent).toBe("no");

    fireEvent.click(screen.getByRole("button", { name: "Set ring" }));

    expect(screen.getByTestId("ring").textContent).toBe("#222222");
    expect(screen.getByTestId("dirty").textContent).toBe("yes");

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));

    expect(screen.getByTestId("ring").textContent).toBe("#123456");
    expect(screen.getByTestId("dirty").textContent).toBe("no");
  });

  it("locks color controls when an icon is fullbleed", async () => {
    render(
      <Harness
        selectedType={nodeType({
          iconSignedUrl: "blob:icon",
          icon_mode: "inset",
        })}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("ring").textContent).toBe("#111111");
    });

    fireEvent.click(screen.getByRole("button", { name: "Fullbleed" }));
    fireEvent.click(screen.getByRole("button", { name: "Toggle ring" }));

    expect(screen.getByTestId("ring").textContent).toBe("");
    expect(screen.getByTestId("fill").textContent).toBe("");
    expect(screen.getByTestId("open-section").textContent).toBe("none");
    expect(screen.getByTestId("notice").textContent).toBe("yes");
  });

  it("cancels optimistic patches and restores the canonical record", async () => {
    const canonical = nodeType({ color: "#111111" });
    const patched = nodeType({ color: "#222222" });
    render(
      <Harness
        selectedType={patched}
        canonical={canonical}
        initialPatches={{ "type-1": { color: "#222222" } }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("ring").textContent).toBe("#222222");
    });
    expect(screen.getByTestId("patch-count").textContent).toBe("1");

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.getByTestId("ring").textContent).toBe("#111111");
    expect(screen.getByTestId("patch-count").textContent).toBe("0");
  });
});
